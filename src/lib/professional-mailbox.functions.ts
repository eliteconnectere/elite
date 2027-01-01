import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { decryptKey, getProfileRow } from "@/server/gmailProfiles.server";
import { accessTokenFor } from "@/server/google.server";

type GmailHeader = { name: string; value: string };
type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[] };
type GmailMessage = {
  id: string; threadId: string; snippet?: string;
  labelIds?: string[]; internalDate?: string;
  payload?: { headers?: GmailHeader[]; mimeType?: string; body?: { data?: string }; parts?: GmailPart[] };
};

const LABELS: Record<string, string> = {
  Inbox: "INBOX", Sent: "SENT", Drafts: "DRAFT", Spam: "SPAM",
  "All Mail": "ALL", Trash: "TRASH",
};

function header(message: GmailMessage, name: string): string {
  return message.payload?.headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function decodeBody(data?: string): string {
  if (!data) return "";
  const normal = data.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normal + "=".repeat((4 - normal.length % 4) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)));
}

function textBody(part?: GmailPart): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return decodeBody(part.body.data);
  for (const child of part.parts ?? []) {
    const value = textBody(child);
    if (value) return value;
  }
  return "";
}

async function gmailRequest(token: string, path: string, init?: RequestInit) {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/" + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: { message?: string; status?: string } };
    if (response.status === 403) throw new Error("Gmail mailbox access is not authorised. Reconnect this Gmail account and approve mailbox read access.");
    if (response.status === 401) throw new Error("Google access expired. Reconnect this Gmail account.");
    throw new Error(payload.error?.message ?? "Gmail mailbox request failed (" + response.status + ").");
  }
  return response.json() as Promise<any>;
}

async function mailboxContext(userId: string, profileId: string) {
  const profile = await getProfileRow(userId, "google_mail", profileId);
  if (!profile) throw new Error("That Gmail account is not connected to your account.");
  const auth = await accessTokenFor(decryptKey(profile));
  const scopes = auth.scope.split(/\s+/);
  const hasRead = scopes.some((scope) => scope === "https://www.googleapis.com/auth/gmail.readonly" || scope === "https://mail.google.com/" || scope === "https://www.googleapis.com/auth/gmail.modify");
  const hasSend = scopes.some((scope) => scope === "https://www.googleapis.com/auth/gmail.send" || scope === "https://mail.google.com/" || scope === "https://www.googleapis.com/auth/gmail.modify");
  if (!hasRead) throw new Error("Mailbox reading is not authorised for this Gmail connection yet. Reconnect the account and approve Gmail read access.");
  return { profile, token: auth.token, hasSend };
}

export const listProfessionalMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; query?: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    if (!profileId || !LABELS[folder]) throw new Error("Choose a connected Gmail account and valid folder.");
    return { profileId, folder, query: String(input?.query ?? "").trim().slice(0, 180) };
  })
  .handler(async ({ data, context }) => {
    const { token, profile } = await mailboxContext(context.userId, data.profileId);
    const params = new URLSearchParams({ maxResults: "30" });
    if (LABELS[data.folder] !== "ALL") params.set("labelIds", LABELS[data.folder]);
    if (data.query) params.set("q", data.query);
    const listed = await gmailRequest(token, "messages?" + params.toString()) as { messages?: Array<{ id: string; threadId: string }>; resultSizeEstimate?: number };
    const messages = await Promise.all((listed.messages ?? []).map(async (item) => {
      const message = await gmailRequest(token, "messages/" + encodeURIComponent(item.id) + "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID") as GmailMessage;
      const from = header(message, "From");
      const subject = header(message, "Subject") || "(no subject)";
      const isBounce = /mailer-daemon|postmaster|delivery status/i.test(from + " " + subject);
      return {
        id: message.id, threadId: message.threadId, from, subject,
        date: header(message, "Date"), snippet: message.snippet ?? "",
        unread: (message.labelIds ?? []).includes("UNREAD"),
        isBounce,
      };
    }));
    return { account: profile.account_email, messages, totalEstimate: listed.resultSizeEstimate ?? messages.length };
  });

export const getProfessionalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; messageId: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const messageId = String(input?.messageId ?? "").trim();
    if (!profileId || !messageId) throw new Error("Choose a message first.");
    return { profileId, messageId };
  })
  .handler(async ({ data, context }) => {
    const { token } = await mailboxContext(context.userId, data.profileId);
    const message = await gmailRequest(token, "messages/" + encodeURIComponent(data.messageId) + "?format=full") as GmailMessage;
    return {
      id: message.id, threadId: message.threadId,
      from: header(message, "From"), to: header(message, "To"),
      subject: header(message, "Subject") || "(no subject)",
      date: header(message, "Date"), messageIdHeader: header(message, "Message-ID"),
      references: header(message, "References"), body: textBody(message.payload),
      snippet: message.snippet ?? "",
      isBounce: /mailer-daemon|postmaster|delivery status/i.test(header(message, "From") + " " + header(message, "Subject")),
    };
  });

export const replyProfessionalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; messageId: string; body: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const messageId = String(input?.messageId ?? "").trim();
    const body = String(input?.body ?? "").trim();
    if (!profileId || !messageId || !body || body.length > 100000) throw new Error("Enter a reply before sending.");
    return { profileId, messageId, body };
  })
  .handler(async ({ data, context }) => {
    const { token, profile, hasSend } = await mailboxContext(context.userId, data.profileId);
    if (!hasSend) throw new Error("This Gmail connection does not have send permission. Reconnect and approve Gmail send access.");
    const original = await gmailRequest(token, "messages/" + encodeURIComponent(data.messageId) + "?format=full") as GmailMessage;
    const to = header(original, "Reply-To") || header(original, "From");
    if (!to) throw new Error("The original message has no reply address.");
    const originalSubject = header(original, "Subject");
    const subject = /^re:/i.test(originalSubject) ? originalSubject : "Re: " + originalSubject;
    const messageId = header(original, "Message-ID");
    const references = [header(original, "References"), messageId].filter(Boolean).join(" ");
    const clean = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
    const mime = [
      "From: " + clean(profile.account_email),
      "To: " + clean(to),
      "Subject: " + clean(subject),
      ...(messageId ? ["In-Reply-To: " + clean(messageId)] : []),
      ...(references ? ["References: " + clean(references)] : []),
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: 8bit",
      "",
      data.body.replace(/\r?\n/g, "\r\n"),
    ].join("\r\n");
    const raw = Buffer.from(mime, "utf8").toString("base64url");
    const sent = await gmailRequest(token, "messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw, threadId: original.threadId }),
    }) as { id?: string; threadId?: string };
    return { ok: true as const, id: sent.id ?? null, threadId: sent.threadId ?? original.threadId };
  });
