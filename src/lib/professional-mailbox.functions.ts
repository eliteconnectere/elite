import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getProfileRow } from "@/server/gmailProfiles.server";
import { decryptConnectionKey } from "@/server/connectionKeyCrypto";

const FOLDERS = ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"] as const;
type Folder = typeof FOLDERS[number];

async function mailboxContext(userId: string, profileId: string) {
  const profile = await getProfileRow(userId, "google_mail", profileId);
  if (!profile) throw new Error("That Gmail account is not connected to your account.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: credential, error } = await (supabaseAdmin as any).from("inbox_cleanup_profiles")
    .select("app_password_ciphertext")
    .eq("user_id", userId)
    .eq("gmail_profile_id", profileId)
    .maybeSingle();
  if (error) throw error;
  if (!credential?.app_password_ciphertext) {
    throw new Error("This Gmail account has no verified mailbox password saved yet. Set its Google App Password in Inbox Cleanup's account-connection panel; Professional will reuse the same secure credential without enabling or changing Inbox Cleanup.");
  }
  return { profile, appPassword: decryptConnectionKey(String(credential.app_password_ciphertext)) };
}

export const listProfessionalMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; query?: string; offset?: number }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    if (!profileId || !FOLDERS.includes(folder as Folder)) throw new Error("Choose a connected Gmail account and valid folder.");
    const offset = Number.isSafeInteger(input?.offset) && Number(input.offset) >= 0 ? Number(input.offset) : 0;
    return { profileId, folder: folder as Folder, query: String(input?.query ?? "").trim().slice(0, 180), offset };
  })
  .handler(async ({ data, context }) => {
    const { profile, appPassword } = await mailboxContext(context.userId, data.profileId);
    const { fetchProfessionalMailbox } = await import("@/worker/inboxCleanupMail");
    const result = await fetchProfessionalMailbox(profile.account_email, appPassword, data.folder, data.query, data.offset, 100);
    return {
      account: profile.account_email,
      total: result.total,
      unread: result.unread,
      loaded: result.loaded,
      searchActive: result.searchActive,
      hasMore: result.hasMore,
      nextOffset: result.nextOffset,
      messages: result.messages.map((message) => ({
        id: message.gmailMessageId, threadId: message.gmailMessageId, from: message.from,
        subject: message.subject, date: message.date, snippet: message.snippet,
        unread: message.unread,
      })),
    };
  });

export const getProfessionalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; messageId: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const gmailMessageId = String(input?.messageId ?? "");
    if (!profileId || !FOLDERS.includes(folder as Folder) || !/^\\d{1,30}$/.test(gmailMessageId)) throw new Error("Choose a valid message first.");
    return { profileId, folder: folder as Folder, gmailMessageId };
  })
  .handler(async ({ data, context }) => {
    const { profile, appPassword } = await mailboxContext(context.userId, data.profileId);
    const { fetchProfessionalMessage } = await import("@/worker/inboxCleanupMail");
    const message = await fetchProfessionalMessage(profile.account_email, appPassword, data.folder, data.gmailMessageId);
    return {
      id: message.gmailMessageId, threadId: message.gmailMessageId,
      from: message.from, replyTo: message.replyTo, to: message.to, subject: message.subject,
      date: message.date, messageIdHeader: message.messageId,
      references: message.references, body: message.body, snippet: message.snippet,
      isBounce: message.isBounce,
    };
  });

export const replyProfessionalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; messageId: string; body: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const gmailMessageId = String(input?.messageId ?? "");
    const body = String(input?.body ?? "").trim();
    if (!profileId || !FOLDERS.includes(folder as Folder) || !/^\\d{1,30}$/.test(gmailMessageId) || !body || body.length > 100000) {
      throw new Error("Enter a reply before sending.");
    }
    return { profileId, folder: folder as Folder, gmailMessageId, body };
  })
  .handler(async ({ data, context }) => {
    const { profile, appPassword } = await mailboxContext(context.userId, data.profileId);
    const { fetchProfessionalMessage, sendProfessionalSmtpReply } = await import("@/worker/inboxCleanupMail");
    const original = await fetchProfessionalMessage(profile.account_email, appPassword, data.folder, data.gmailMessageId);
    const to = original.replyTo || original.from;
    if (!to) throw new Error("The original message has no sender address to reply to.");
    const subject = /^re:/i.test(original.subject) ? original.subject : "Re: " + original.subject;
    const references = [original.references, original.messageId].filter(Boolean).join(" ");
    await sendProfessionalSmtpReply(profile.account_email, appPassword, to, subject, data.body, original.messageId, references);
    return { ok: true as const };
  });


export const updateProfessionalMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; messageIds?: string[]; action: "read" | "unread" | "trash" | "restore" | "delete" | "emptyTrash" | "markAllRead" }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const action = input?.action;
    const messageIds = Array.isArray(input?.messageIds) ? input.messageIds.slice(0, 100).map(String) : [];
    if (!profileId || !FOLDERS.includes(folder as Folder) || !["read", "unread", "trash", "restore", "delete", "emptyTrash", "markAllRead"].includes(action)) throw new Error("Choose a valid mailbox action.");
    if (action !== "emptyTrash" && action !== "markAllRead" && (!messageIds.length || messageIds.some((id) => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))) throw new Error("Select at least one valid message.");
    return { profileId, folder: folder as Folder, messageIds, action };
  })
  .handler(async ({ data, context }) => {
    const { profile, appPassword } = await mailboxContext(context.userId, data.profileId);
    const { updateProfessionalMailboxMessages } = await import("@/worker/inboxCleanupMail");
    return updateProfessionalMailboxMessages(profile.account_email, appPassword, data.folder, data.messageIds, data.action);
  });
