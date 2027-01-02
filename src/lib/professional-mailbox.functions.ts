import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getProfileRow, listProfileRows } from "@/server/gmailProfiles.server";
import { decryptConnectionKey } from "@/server/connectionKeyCrypto";

const FOLDERS = ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"] as const;
type Folder = typeof FOLDERS[number];

/**
 * Resolves the mailbox to act on. When Rex prepares an action without naming
 * a profile (the common case — the AI does not know the profile UUID), the
 * owner's ONLY connected Gmail mailbox is used. With several connected
 * mailboxes and no profile named, execution refuses rather than guessing,
 * so mail can never be moved in the wrong account.
 */
async function resolveMailboxProfileId(userId: string, profileId: string): Promise<string> {
  const requested = String(profileId ?? "").trim();
  if (requested) return requested;
  const rows = await listProfileRows(userId, "google_mail");
  if (rows.length === 1) return rows[0]!.id;
  if (rows.length === 0) throw new Error("No Gmail account is connected yet. Connect one in Inbox Cleanup first — nothing was changed in Gmail.");
  throw new Error("You have more than one connected Gmail account, so Rex needs to know which mailbox to use. Open that mailbox, then ask Rex again — nothing was changed in Gmail.");
}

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
    const { fetchProfessionalMailbox } = await import("@/worker/inboxCleanupMail");
    const profileRows = data.profileId === "__all__"
      ? await listProfileRows(context.userId, "google_mail")
      : [await getProfileRow(context.userId, "google_mail", data.profileId)].filter(Boolean) as NonNullable<Awaited<ReturnType<typeof getProfileRow>>>[];
    if (profileRows.length === 0) throw new Error("No connected Gmail accounts were found.");
    const settled = await Promise.all(profileRows.map(async (profile) => {
      try {
        const { appPassword } = await mailboxContext(context.userId, profile.id);
        const result = await fetchProfessionalMailbox(profile.account_email, appPassword, data.folder, data.query, data.offset, 100);
        return {
          account: profile.account_email, profileId: profile.id, result,
          messages: result.messages.map((message) => ({
            id: message.gmailMessageId, threadId: message.gmailMessageId, profileId: profile.id, accountEmail: profile.account_email,
            from: message.from, subject: message.subject, date: message.date, snippet: message.snippet,
            unread: message.unread, isBounce: message.isBounce,
          })),
        };
      } catch (error) {
        return { account: profile.account_email, profileId: profile.id, error: error instanceof Error ? error.message : "Mailbox unavailable.", result: null, messages: [] };
      }
    }));
    const available = settled.filter((item) => item.result);
    if (available.length === 0) {
      const firstError = settled.find((item) => item.error)?.error;
      throw new Error(firstError || "No connected Gmail inbox has a saved mailbox password. Add a Google App Password in Inbox Cleanup for each account you want to read.");
    }
    const messages = available.flatMap((item) => item.messages).sort((a, b) => {
      const ta = Date.parse(a.date) || 0; const tb = Date.parse(b.date) || 0;
      return tb - ta;
    });
    const total = available.reduce((sum, item) => sum + (item.result?.total ?? 0), 0);
    const unread = available.reduce((sum, item) => sum + (item.result?.unread ?? 0), 0);
    return {
      account: data.profileId === "__all__" ? "All Inboxes" : available[0]?.account,
      total, unread, loaded: messages.length, searchActive: Boolean(data.query),
      hasMore: available.some((item) => item.result?.hasMore), nextOffset: data.offset + 100,
      skippedAccounts: settled.filter((item) => !item.result).map((item) => ({ email: item.account, reason: item.error })),
      messages,
    };
  });

/**
 * Rex step 1 of "find specific messages": search the mailbox by sender /
 * subject / keyword and return the exact matching Gmail IDs + previews.
 * READ-ONLY — this only finds messages. Nothing is moved or deleted here;
 * the caller (Rex approval card) must still get the owner's tapped
 * Approve on the exact IDs before executeApprovedRexMailboxAction runs.
 * Supports Gmail-style queries: from:..., subject:..., to:..., or plain text.
 */
export const searchProfessionalMessagesForRex = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; query: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const query = String(input?.query ?? "").trim().slice(0, 180);
    if (!profileId || !FOLDERS.includes(folder as Folder) || !query) throw new Error("Choose a connected Gmail account, a folder, and what to search for (sender, subject or keyword).");
    return { profileId, folder: folder as Folder, query };
  })
  .handler(async ({ data, context }) => {
    const effectiveProfileId = await resolveMailboxProfileId(context.userId, data.profileId);
    const { profile, appPassword } = await mailboxContext(context.userId, effectiveProfileId);
    const { fetchProfessionalMailbox } = await import("@/worker/inboxCleanupMail");
    // Page through matches (100 per page, up to 500) so a sender with
    // hundreds of messages is found completely, not just the newest screen.
    const all: { id: string; from: string; subject: string; date: string; isBounce: boolean }[] = [];
    let offset = 0;
    let total = 0;
    for (let page = 0; page < 5; page += 1) {
      const result = await fetchProfessionalMailbox(profile.account_email, appPassword, data.folder, data.query, offset, 100);
      total = result.total;
      for (const message of result.messages) {
        if (/^(\d{1,64}|u\d{1,20})$/.test(message.gmailMessageId)) {
          all.push({ id: message.gmailMessageId, from: message.from, subject: message.subject, date: message.date, isBounce: message.isBounce });
        }
      }
      if (!result.hasMore || all.length >= 500) break;
      offset = result.nextOffset;
    }
    return {
      profileId: effectiveProfileId,
      account: profile.account_email,
      folder: data.folder,
      query: data.query,
      total,
      found: all.length,
      truncated: total > all.length,
      messages: all.slice(0, 500),
    };
  });

/**
 * Gmail-style sidebar counts: total + unread for EVERY folder, asked from
 * Gmail directly (STATUS) instead of counting loaded previews. With
 * profileId "__all__" the counts sum every connected account, exactly like
 * the combined view. Fast enough to refresh every minute.
 */
export const getProfessionalFolderCounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    if (!profileId) throw new Error("Choose a connected Gmail account first.");
    return { profileId };
  })
  .handler(async ({ data, context }) => {
    const { fetchProfessionalFolderCounts } = await import("@/worker/inboxCleanupMail");
    const profileRows = data.profileId === "__all__"
      ? await listProfileRows(context.userId, "google_mail")
      : [await getProfileRow(context.userId, "google_mail", data.profileId)].filter(Boolean) as NonNullable<Awaited<ReturnType<typeof getProfileRow>>>[];
    const counts: Record<string, { total: number; unread: number }> = {};
    for (const folder of FOLDERS) counts[folder] = { total: 0, unread: 0 };
    const settled = await Promise.all(profileRows.map(async (profile) => {
      try {
        const { appPassword } = await mailboxContext(context.userId, profile.id);
        return await fetchProfessionalFolderCounts(profile.account_email, appPassword, [...FOLDERS]);
      } catch {
        return null; // one unavailable account must not blank the others
      }
    }));
    for (const result of settled) {
      if (!result) continue;
      for (const folder of FOLDERS) {
        const part = result[folder];
        if (part) { counts[folder]!.total += part.total; counts[folder]!.unread += part.unread; }
      }
    }
    return { profileId: data.profileId, counts };
  });

/**
 * Arrival watcher feed: newest Inbox IDs for EVERY connected account
 * (namespaced by profile), fetched without previews/bodies so the
 * workspace can check every minute cheaply. The client compares against
 * its persisted known-ID set and alerts only for genuinely new mail.
 */
export const checkProfessionalInboxArrivals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((_input: Record<string, never>) => ({}))
  .handler(async ({ context }) => {
    const { fetchInboxHeadIds } = await import("@/worker/inboxCleanupMail");
    const profileRows = await listProfileRows(context.userId, "google_mail");
    const settled = await Promise.all(profileRows.map(async (profile) => {
      try {
        const { appPassword } = await mailboxContext(context.userId, profile.id);
        const ids = await fetchInboxHeadIds(profile.account_email, appPassword, 30);
        return { profileId: profile.id, account: profile.account_email, ids: ids.map((id) => `${profile.id}:${id}`) };
      } catch {
        return { profileId: profile.id, account: profile.account_email, ids: [] as string[] };
      }
    }));
    return { accounts: settled };
  });

export const getProfessionalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; messageId: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const gmailMessageId = String(input?.messageId ?? "");
    if (!profileId || !FOLDERS.includes(folder as Folder) || !/^(\d{1,64}|u\d{1,20})$/.test(gmailMessageId)) throw new Error("Choose a valid message first.");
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

/**
 * Rex read-only access to the owner's real Gmail messages. Returns a small
 * newest-first set of message bodies for summarising genuine replies and
 * identifying delivery failures. It never moves or deletes mail.
 */
export const readProfessionalMessagesForRex = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId?: string; folder?: string; query?: string; limit?: number }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const query = String(input?.query ?? "").trim().slice(0, 180);
    const limit = Number.isSafeInteger(input?.limit) ? Math.max(1, Math.min(12, Number(input.limit))) : 8;
    if (folder !== "Inbox" && folder !== "Sent" && folder !== "Drafts" && folder !== "Spam" && folder !== "All Mail" && folder !== "Trash") {
      throw new Error("Choose a valid Gmail folder.");
    }
    return { profileId, folder: folder as Folder, query, limit };
  })
  .handler(async ({ data, context }) => {
    const profileId = await resolveMailboxProfileId(context.userId, data.profileId);
    const { profile, appPassword } = await mailboxContext(context.userId, profileId);
    const { fetchProfessionalMailbox, fetchProfessionalMessage } = await import("@/worker/inboxCleanupMail");
    const page = await fetchProfessionalMailbox(profile.account_email, appPassword, data.folder, data.query, 0, 100);
    const candidates = page.messages.slice(0, data.limit);
    const messages = [];
    for (const item of candidates) {
      const full = await fetchProfessionalMessage(profile.account_email, appPassword, data.folder, item.gmailMessageId);
      messages.push({
        id: full.gmailMessageId,
        from: full.from,
        replyTo: full.replyTo,
        to: full.to,
        subject: full.subject,
        date: full.date,
        body: String(full.body ?? "").slice(0, 9000),
        snippet: full.snippet,
        isBounce: Boolean(full.isBounce),
      });
    }
    return {
      account: profile.account_email,
      folder: data.folder,
      query: data.query,
      total: page.total,
      unread: page.unread,
      returned: messages.length,
      hasMore: page.total > messages.length,
      messages,
    };
  });

export const replyProfessionalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; folder: string; messageId: string; body: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const gmailMessageId = String(input?.messageId ?? "");
    const body = String(input?.body ?? "").trim();
    if (!profileId || !FOLDERS.includes(folder as Folder) || !/^(\d{1,64}|u\d{1,20})$/.test(gmailMessageId) || !body || body.length > 100000) {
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
  .inputValidator((input: { profileId: string; folder: string; messageIds?: string[]; action: "read" | "unread" | "trash" | "restore" | "delete" | "emptyTrash" | "markAllRead" | "trashAll" | "deleteAll" }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const action = input?.action;
    const messageIds = Array.isArray(input?.messageIds) ? input.messageIds.slice(0, 100).map(String) : [];
    if (!profileId || !FOLDERS.includes(folder as Folder) || !["read", "unread", "trash", "restore", "delete", "emptyTrash", "markAllRead", "trashAll", "deleteAll"].includes(action)) throw new Error("Choose a valid mailbox action.");
    if (action !== "emptyTrash" && action !== "markAllRead" && action !== "trashAll" && action !== "deleteAll" && (!messageIds.length || messageIds.some((id) => !/^(\d{1,64}|u\d{1,20})$/.test(id)))) throw new Error("Select at least one valid message.");
    return { profileId, folder: folder as Folder, messageIds, action };
  })
  .handler(async ({ data, context }) => {
    const { profile, appPassword } = await mailboxContext(context.userId, data.profileId);
    const { updateProfessionalMailboxMessages } = await import("@/worker/inboxCleanupMail");
    return updateProfessionalMailboxMessages(profile.account_email, appPassword, data.folder, data.messageIds, data.action);
  });

/**
 * Rex mailbox execution — ONLY after the owner's tapped approval.
 * The approval receipt (rex_action_approvals) binds the exact action,
 * folder, profile and message IDs; this handler re-verifies that binding
 * against the consumed plan before touching Gmail, so nothing can be
 * moved/deleted accidentally or by replaying an old approval.
 * Scope format: { mailboxAction, folder, profileId, messageIds: "id,id,..." }
 */
export const executeApprovedRexMailboxAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { approvalId: string; profileId: string; folder: string; action: string; messageIds?: string[] }) => {
    const approvalId = String(input?.approvalId ?? "").trim();
    const profileId = String(input?.profileId ?? "").trim();
    const folder = String(input?.folder ?? "Inbox");
    const action = String(input?.action ?? "");
    const messageIds = Array.isArray(input?.messageIds) ? input.messageIds.slice(0, 500).map(String) : [];
    // profileId may be empty when Rex did not name a mailbox; the handler
    // resolves it to the owner's only connected mailbox (or refuses when
    // several are connected). An explicit profileId must be a real UUID.
    if (!/^[0-9a-f-]{36}$/i.test(approvalId) || (profileId !== "" && !/^[0-9a-f-]{36}$/i.test(profileId)) || !FOLDERS.includes(folder as Folder) || !["read", "unread", "trash", "restore", "delete", "emptyTrash", "markAllRead", "trashAll", "deleteAll"].includes(action)) {
      throw new Error("Choose a valid mailbox action.");
    }
    if (action !== "emptyTrash" && action !== "markAllRead" && action !== "trashAll" && action !== "deleteAll" && (!messageIds.length || messageIds.some((id) => !/^(\d{1,64}|u\d{1,20})$/.test(id)))) {
      throw new Error("Select at least one valid message.");
    }
    return { approvalId, profileId, folder: folder as Folder, action: action as "read" | "unread" | "trash" | "restore" | "delete" | "emptyTrash" | "markAllRead" | "trashAll" | "deleteAll", messageIds };
  })
  .handler(async ({ data, context }) => {
    const { consumeRexOperationApproval } = await import("@/lib/rex.operator.functions");
    const authorized = (await consumeRexOperationApproval({ data: { approvalId: data.approvalId } })) as any;
    const plan: any[] = Array.isArray(authorized?.plan) ? authorized.plan : [];
    const step = plan.find((s: any) => s?.action === "mailbox_action");
    if (!step || plan.length !== 1) throw new Error("The approved mailbox plan did not match. Nothing was changed in Gmail.");
    const scope = step.scope ?? {};
    // Resolve the effective mailbox BEFORE comparing scopes: when the
    // approved plan named no profile, the scope profile is "" and must be
    // compared against the resolved mailbox, never against a raw "".
    const effectiveProfileId = await resolveMailboxProfileId(context.userId, String(scope.profileId ?? data.profileId ?? ""));
    const approvedIds = String(scope.messageIds ?? "").split(",").map((v: string) => v.trim()).filter(Boolean).sort();
    const requestedIds = [...data.messageIds].sort();
    const wholeFolder = data.action === "emptyTrash" || data.action === "markAllRead" || data.action === "trashAll" || data.action === "deleteAll";
    const matches =
      String(scope.mailboxAction ?? "") === data.action &&
      String(scope.folder ?? "") === data.folder &&
      (String(scope.profileId ?? "") === "" || String(scope.profileId ?? "") === effectiveProfileId) &&
      (data.profileId === "" || data.profileId === effectiveProfileId) &&
      (wholeFolder || approvedIds.join(",") === requestedIds.join(","));
    if (!matches) throw new Error("The approved mailbox action did not match the preview. Nothing was changed in Gmail.");
    const { profile, appPassword } = await mailboxContext(context.userId, effectiveProfileId);
    const { updateProfessionalMailboxMessages } = await import("@/worker/inboxCleanupMail");
    // Whole-folder moves (trashAll/deleteAll/emptyTrash) can hold 11,000+
    // messages — far more than one 90s IMAP run can finish. Loop fresh
    // passes (each pass re-searches the folder server-side) until the
    // folder reports empty, progress stalls, or 40 passes (~200k msgs max)
    // are done. Every pass is inside this one approved receipt, so the
    // owner still approves once for the whole operation.
    if (data.action === "trashAll" || data.action === "deleteAll" || data.action === "emptyTrash") {
      let updated = 0;
      let remaining = -1;
      let folderTotal = 0;
      let passes = 0;
      let lastRemaining = Number.POSITIVE_INFINITY;
      while (passes < 40) {
        const pass = await updateProfessionalMailboxMessages(profile.account_email, appPassword, data.folder, [], data.action);
        passes += 1;
        updated += pass.updated ?? 0;
        remaining = pass.remaining ?? 0;
        folderTotal = pass.folderTotal ?? (updated + remaining);
        if (remaining === 0) break;
        if ((pass.updated ?? 0) === 0 || remaining >= lastRemaining) break; // stalled — report honestly, never loop forever
        lastRemaining = remaining;
      }
      return {
        updated,
        remaining: remaining < 0 ? 0 : remaining,
        folderTotal,
        verified: remaining === 0,
        complete: remaining === 0,
        action: data.action,
        folder: data.folder,
      };
    }
    const results: any[] = [];
    const chunks = data.action === "markAllRead"
      ? [data.messageIds]
      : Array.from({ length: Math.ceil(data.messageIds.length / 100) }, (_, i) => data.messageIds.slice(i * 100, (i + 1) * 100));
    for (const chunk of chunks) {
      results.push(await updateProfessionalMailboxMessages(profile.account_email, appPassword, data.folder, chunk, data.action));
    }
    return {
      updated: results.reduce((sum, r) => sum + (r?.updated ?? 0), 0),
      remaining: results.reduce((sum, r) => sum + (r?.remaining ?? 0), 0),
      verified: results.every((r) => r?.verified),
      action: data.action,
      folder: data.folder,
    };
  });
