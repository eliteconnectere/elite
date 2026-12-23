// Pure Gmail MIME + Google quota helpers shared by the browser-triggered
// server functions and the Railway background worker. No secrets, no I/O.

/** Required for Google Workspace API / Email Sender Guidelines compliance. */
const UNSUBSCRIBE_FOOTER_HTML = `
<br><br>
<hr style="border: none; border-top: 1px solid #eaeaea; margin: 20px 0;">
<div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #eeeeee; text-align: center; font-size: 12px; color: #777777; font-family: sans-serif;">
  You received this email because your address is subscribed to communications via Elite Connectere.<br>
  If you no longer wish to receive these emails, you can <a href="https://d-mailer.vercel.app/unsubscribe" style="color: #0066cc; text-decoration: underline;">unsubscribe here</a>.
</div>
`.trim();

function withUnsubscribeFooter(body: string): string {
  const src = String(body ?? "");
  if (/d-mailer\.vercel\.app\/unsubscribe/i.test(src) && /unsubscribe/i.test(src)) {
    return src;
  }
  return `${src}${src.endsWith("\n") || src.endsWith(">") ? "" : "\n"}${UNSUBSCRIBE_FOOTER_HTML}`;
}

function b64(s: string) {
  return btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
}
function header(v: string) {
  return /^[\x00-\x7F]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`;
}
export function rawEmail(to: string, subject: string, body: string) {
  const fullBody = withUnsubscribeFooter(body);
  const looksHtml = /<[a-z][\s\S]*>/i.test(body);
  const amp = String.fromCharCode(38) + "amp;";
  const lt = String.fromCharCode(38) + "lt;";
  const gt = String.fromCharCode(38) + "gt;";
  const htmlBody = looksHtml
    ? fullBody
    : fullBody
        .split(UNSUBSCRIBE_FOOTER_HTML)[0]!
        .replace(/&/g, amp)
        .replace(/</g, lt)
        .replace(/>/g, gt)
        .replace(/\n/g, "<br>\n") + UNSUBSCRIBE_FOOTER_HTML;

  const email = [
    `To: ${to}`,
    `Subject: ${header(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "",
    htmlBody,
  ].join("\r\n");
  return b64(email).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export type GmailQuotaErrorClass = "project_daily" | "project_rate" | "user_rate" | "identity_daily" | "other";

export function parseGoogleQuotaError(status: number, payload: unknown, retryAfterHeader: string | null): {
  classification: GmailQuotaErrorClass;
  reason: string;
  message: string;
  retryAfterMs: number;
} {
  const root = payload && typeof payload === "object" ? payload as Record<string, any> : {};
  const err = root["error"] && typeof root["error"] === "object" ? root["error"] as Record<string, any> : root;
  const errors = Array.isArray(err["errors"]) ? err["errors"] : [];
  const details = Array.isArray(err["details"]) ? err["details"] : [];
  const reasons = [
    ...errors.map((item: any) => String(item?.reason ?? "")),
    ...details.map((item: any) => String(item?.reason ?? item?.metadata?.reason ?? "")),
  ].map((value) => value.toLowerCase()).filter(Boolean);
  const detailText = [
    ...errors.map((item: any) => String(item?.message ?? "")),
    ...details.map((item: any) => JSON.stringify(item)),
  ].join(" ").toLowerCase();
  const message = String(err["message"] ?? root["message"] ?? "Google Gmail API rejected the request.");
  const reason = reasons[0] ?? (status === 429 ? "http_429" : `http_${status}`);

  let retryAfterMs = 0;
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    const dateMs = Date.parse(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds >= 0) retryAfterMs = seconds * 1000;
    else if (Number.isFinite(dateMs)) retryAfterMs = Math.max(0, dateMs - Date.now());
  }
  const retryText = [
    err["retryAfter"], err["retry_after"], err["retryDelay"],
    ...details.map((item: any) => item?.retryDelay),
    ...errors.map((item: any) => item?.retryAfter),
  ].find((value) => value != null);
  if (!retryAfterMs && retryText != null) {
    const match = String(retryText).match(/(\d+(?:\.\d+)?)\s*s/i);
    if (match) retryAfterMs = Number(match[1]) * 1000;
  }
  retryAfterMs = Math.min(24 * 60 * 60 * 1000, Math.max(1000, retryAfterMs || 60_000));

  if (reasons.includes("dailylimitexceeded") || /daily limit exceeded.*project|project.*daily quota/i.test(message)) {
    return { classification: "project_daily", reason, message, retryAfterMs };
  }
  if (reasons.includes("ratelimitexceeded") || reasons.includes("servinglimitexceeded")) {
    return { classification: "project_rate", reason, message, retryAfterMs: Math.min(retryAfterMs, 15 * 60_000) };
  }
  if (reasons.includes("userratelimitexceeded") || status === 429) {
    return { classification: "user_rate", reason, message, retryAfterMs };
  }
  if (reasons.includes("quotaexceeded") || /mail sending limit|daily.*quota.*user/i.test(message)) {
    return { classification: "identity_daily", reason, message, retryAfterMs: 24 * 60 * 60_000 };
  }
  if (detailText.includes("project") && /daily|day/i.test(detailText) && /quota/i.test(detailText)) {
    return { classification: "project_daily", reason, message, retryAfterMs };
  }
  return { classification: "other", reason, message, retryAfterMs };
}

export function rawGroupEmail(recipients: string[], visibility: "bcc" | "cc", subject: string, body: string, senderEmail: string) {
  const sender = senderEmail.trim().toLowerCase();
  const safe = [...new Set(recipients.map((value) => value.trim().toLowerCase()))];
  // In BCC mode the sender is the visible To address. If that same mailbox is
  // also in the uploaded audience, it already receives the message via To and
  // must not be repeated in BCC. In CC mode, preserve the exact selected audience.
  const bccAudience = safe.filter((email) => email !== sender);
  const headerLine = visibility === "bcc"
    ? [`To: ${senderEmail}`, ...(bccAudience.length ? [`Bcc: ${bccAudience.join(", ")}`] : [])]
    : [`To: ${safe[0] ?? senderEmail}`, ...(safe.length > 1 ? [`Cc: ${safe.slice(1).join(", ")}`] : [])];
  const fullBody = withUnsubscribeFooter(body);
  const looksHtml = /<[a-z][\s\S]*>/i.test(body);
  const amp = String.fromCharCode(38) + "amp;";
  const lt = String.fromCharCode(38) + "lt;";
  const gt = String.fromCharCode(38) + "gt;";
  const htmlBody = looksHtml ? fullBody : fullBody.split(UNSUBSCRIBE_FOOTER_HTML)[0]!
    .replace(/&/g, amp).replace(/</g, lt).replace(/>/g, gt).replace(/\n/g, "<br>\n") + UNSUBSCRIBE_FOOTER_HTML;
  const message = [...headerLine, `Subject: ${header(subject)}`, "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"', "", htmlBody].join("\r\n");
  return b64(message).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}


export type GmailProjectQuotaStatus = {
  status: "active" | "daily_limit" | "project_rate_limit";
  reason: string | null;
  resumeAt: string | null;
  updatedAt: string | null;
};

export async function readGmailProjectQuotaStatus(db: any): Promise<GmailProjectQuotaStatus> {
  // The shared quota row only records a pause that Google itself returned
  // (403/429 classified at send time). A missing row, missing table or a
  // transient read failure is NOT evidence of a Google quota rejection, so it
  // must never invent an artificial "API protection" block. Real Gmail
  // 401/403/429 responses are still handled on every send.
  const active: GmailProjectQuotaStatus = { status: "active", reason: null, resumeAt: null, updatedAt: null };
  let data: { status?: string; reason?: string | null; resume_at?: string | null; updated_at?: string | null } | null = null;
  try {
    const result = await db
      .from("gmail_project_quota_state")
      .select("status, reason, resume_at, updated_at")
      .eq("project_key", "gmail_api")
      .maybeSingle();
    if (result?.error) {
      console.warn("gmail_project_quota_state unavailable; continuing with live Gmail protections", { code: result.error.code ?? null });
      return active;
    }
    data = result?.data ?? null;
  } catch {
    console.warn("gmail_project_quota_state read failed; continuing with live Gmail protections");
    return active;
  }
  if (!data) return active;

  const isExpired = Boolean(data.resume_at && new Date(data.resume_at).getTime() <= Date.now());
  if (isExpired) return { ...active, updatedAt: data.updated_at ?? null };

  const isPaused = data.status === "daily_limit" || data.status === "project_rate_limit";
  return {
    status: isPaused ? data.status as GmailProjectQuotaStatus["status"] : "active",
    reason: isPaused ? (data.reason ?? null) : null,
    resumeAt: isPaused ? (data.resume_at ?? null) : null,
    updatedAt: data.updated_at ?? null,
  };
}

