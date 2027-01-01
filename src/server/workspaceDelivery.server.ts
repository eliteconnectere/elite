// Pure server-side Elite Connectere delivery engine for the Railway Background Worker.
//
// - No createServerFn / requireSupabaseAuth: the worker is a trusted service
//   process using the service-role client, never a browser request.
// - Canonical ledger ONLY: public.workspace_campaigns and
//   public.workspace_campaign_recipients.
// - Every recipient settlement is guarded by id + claim_token, so a row that was
//   released, reclaimed or reconciled elsewhere can never be overwritten.
// - Pre-send failures release recipients back to 'pending'. A Gmail request that
//   started but whose outcome is unknown (network error / 5xx) is marked
//   'uncertain' with claim_token = null and quota is committed; it is NEVER
//   retried automatically.
// - Never logs tokens, secrets, email bodies or recipient lists.
import { createHash } from "node:crypto";
import { parseGoogleQuotaError, rawEmail, rawGroupEmail, readGmailProjectQuotaStatus, type GmailProjectQuotaStatus } from "@/lib/gmailMessage";
import type { BillingRow, Entitlements } from "@/server/billing.server";
import type { IdentityUsage, ProfileRow } from "@/server/gmailProfiles.server";

const GMAIL_CONNECTOR_ID = "google_mail";
export const MAX_GROUP_RECIPIENTS = 500;
const CLAIM_LEASE_SECONDS = 240;

export type CampaignStatus = "ready" | "scheduled" | "running" | "paused" | "completed" | "needs_review" | "failed" | "cancelled";

export type WorkerCampaign = {
  id: string;
  user_id: string;
  status: CampaignStatus;
  last_mode: "elite" | "group";
  subject: string;
  body: string;
  delay_seconds: number;
  group_visibility: "bcc" | "cc";
  permanent_send_protection: boolean;
  preferred_profile_id: string | null;
  started_at: string | null;
};

export type ClaimedRecipient = {
  id: string;
  campaign_id: string;
  recipient_email: string;
  normalized_email: string;
  claim_token: string;
  recipient_name: string | null;
  recipient_company: string | null;
  template_slot: string | null;
  message_subject: string | null;
  message_body: string | null;
};

export type SettleStatus = "pending" | "sent" | "skipped" | "uncertain" | "failed";

export type OwnerContext = {
  userId: string;
  masterEmail: string | undefined;
  billingRow: BillingRow;
  ent: Entitlements;
};

/** Minimal shape of the supabase-js client used here (kept loose for tests). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any;

export type DeliveryDeps = {
  db: Db;
  billing: {
    reserveSendAllowance: (userId: string, masterEmail: string | undefined, count: number, ent: Entitlements, row: BillingRow) => Promise<{ reserved: boolean; reservationId: string | null }>;
    commitSendAllowance: (reservationId: string, mode: "elite" | "group" | "standard") => Promise<unknown>;
    releaseSendAllowance: (reservationId: string) => Promise<unknown>;
    logSend: (userId: string, mode: "standard" | "elite" | "group", count?: number) => Promise<unknown>;
  };
  profiles: {
    listProfileRows: (userId: string, connectorId: string) => Promise<ProfileRow[]>;
    batchEnsureIdentityUsage: (keys: string[]) => Promise<Map<string, IdentityUsage>>;
    usageOf: (row: IdentityUsage) => { used: number; limit: number; exhausted: boolean; exhaustedUntil: string | null };
    decryptKey: (row: ProfileRow) => string;
    reserveSendCapacity: (emailKey: string, count: number) => Promise<{ reserved: boolean; reservationId: string }>;
    commitSendCapacity: (reservationId: string) => Promise<unknown>;
    releaseSendCapacity: (reservationId: string) => Promise<unknown>;
    markIdentityCooling: (emailKey: string, seconds?: number) => Promise<unknown>;
  };
  google: {
    accessTokenFor: (refreshToken: string) => Promise<{ token: string; scope: string }>;
    gmailSend: (accessToken: string, raw: string) => Promise<Response>;
    isReconnect: (error: unknown) => boolean;
  };
  scanCampaignContent: (subject: string, body: string) => { blocked: boolean; reasons: string[] };
};

/** Loads real dependencies lazily so the module stays importable in tests. */
export async function loadDeliveryDeps(): Promise<DeliveryDeps> {
  const [{ supabaseAdmin }, billing, profiles, google, safety] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/server/billing.server"),
    import("@/server/gmailProfiles.server"),
    import("@/server/google.server"),
    import("@/lib/contentSafety"),
  ]);
  return {
    db: supabaseAdmin,
    billing: {
      reserveSendAllowance: billing.reserveSendAllowance,
      commitSendAllowance: billing.commitSendAllowance,
      releaseSendAllowance: billing.releaseSendAllowance,
      logSend: billing.logSend,
    },
    profiles: {
      listProfileRows: profiles.listProfileRows,
      batchEnsureIdentityUsage: profiles.batchEnsureIdentityUsage,
      usageOf: profiles.usageOf,
      decryptKey: profiles.decryptKey,
      reserveSendCapacity: (key, count) => profiles.reserveSendCapacity(key, count),
      commitSendCapacity: profiles.commitSendCapacity,
      releaseSendCapacity: profiles.releaseSendCapacity,
      markIdentityCooling: profiles.markIdentityCooling,
    },
    google: {
      accessTokenFor: google.accessTokenFor,
      gmailSend: google.gmailSend,
      isReconnect: (error) => error instanceof google.GoogleReconnect,
    },
    scanCampaignContent: safety.scanCampaignContent,
  };
}

/** Owner entitlements are always resolved server-side from billing + auth. */
export async function loadOwnerContext(db: Db, userId: string): Promise<OwnerContext> {
  const billing = await import("@/server/billing.server");
  let masterEmail: string | undefined;
  try {
    const { data } = await db.auth.admin.getUserById(userId);
    masterEmail = typeof data?.user?.email === "string" ? data.user.email : undefined;
  } catch {
    masterEmail = undefined;
  }
  const billingRow = await billing.ensureBilling(userId);
  const ent = await billing.entitlementsFor(billingRow, masterEmail);
  return { userId, masterEmail, billingRow, ent };
}

export function campaignAllowsSending(status: string | null | undefined): boolean {
  return status === "running";
}

/** Re-read the live campaign status. Browser Pause/Cancel takes effect here. */
export async function readCampaignStatus(db: Db, campaignId: string): Promise<CampaignStatus | null> {
  const { data, error } = await db.from("workspace_campaigns").select("status").eq("id", campaignId).maybeSingle();
  if (error) throw error;
  return (data?.status ?? null) as CampaignStatus | null;
}

export async function claimRecipients(db: Db, campaignId: string, limit: number, leaseSeconds = CLAIM_LEASE_SECONDS): Promise<ClaimedRecipient[]> {
  const { data, error } = await db.rpc("claim_workspace_campaign_recipients", {
    p_campaign_id: campaignId,
    p_limit: Math.max(1, Math.min(MAX_GROUP_RECIPIENTS, Math.floor(limit))),
    p_lease_seconds: leaseSeconds,
  });
  if (error) throw error;
  return ((data ?? []) as ClaimedRecipient[]).filter((row) => row && row.claim_token);
}

export async function refreshCounts(db: Db, campaignId: string): Promise<{ status: CampaignStatus; sent_count: number; recipient_count: number } | null> {
  const { data, error } = await db.rpc("refresh_workspace_campaign_counts", { p_campaign_id: campaignId });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row ? { status: row.status, sent_count: row.sent_count, recipient_count: row.recipient_count } : null;
}

/**
 * Settle ONE claimed recipient. Always guarded by id + claim_token so a stale
 * worker can never overwrite a row it no longer owns.
 */
export async function settleRecipient(
  db: Db,
  row: Pick<ClaimedRecipient, "id" | "claim_token">,
  status: SettleStatus,
  details: { gmailProfileEmail?: string | null; gmailMessageId?: string | null; lastError?: string | null } = {},
): Promise<boolean> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status, claim_token: null, claim_expires_at: null, updated_at: now };
  if (status === "sent") {
    patch["sent_at"] = now;
    patch["gmail_profile_email"] = details.gmailProfileEmail ?? null;
    patch["gmail_message_id"] = details.gmailMessageId ?? null;
    patch["last_error"] = null;
  } else if (status === "pending") {
    // Released before any Gmail request began; attempts already counted.
    patch["last_error"] = details.lastError ?? null;
  } else {
    patch["last_error"] = details.lastError ?? null;
  }
  const { data, error } = await db
    .from("workspace_campaign_recipients")
    .update(patch)
    .eq("id", row.id)
    .eq("claim_token", row.claim_token)
    .select("id");
  if (error) throw error;
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

async function settleMany(db: Db, rows: ClaimedRecipient[], status: SettleStatus, details: Parameters<typeof settleRecipient>[3] = {}) {
  const CONCURRENCY = 20;
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    await Promise.all(rows.slice(i, i + CONCURRENCY).map((row) => settleRecipient(db, row, status, details)));
  }
}

export async function releaseToPending(db: Db, rows: ClaimedRecipient[], reason: string | null = null) {
  if (!rows.length) return;
  await settleMany(db, rows, "pending", { lastError: reason });
}

/** Pause a campaign server-side (only if it is still running). */
export async function pauseCampaign(db: Db, campaignId: string, reason: string) {
  const { error } = await db
    .from("workspace_campaigns")
    .update({ status: "paused", paused_at: new Date().toISOString(), last_error: reason.slice(0, 500), updated_at: new Date().toISOString() })
    .eq("id", campaignId)
    .eq("status", "running");
  if (error) throw error;
}

function messageFor(campaign: Pick<WorkerCampaign, "subject" | "body">, row: Pick<ClaimedRecipient, "message_subject" | "message_body">) {
  return {
    subject: String(row.message_subject ?? campaign.subject ?? "").slice(0, 500),
    body: String(row.message_body ?? campaign.body ?? "").slice(0, 20000),
  };
}

function bodyHashOf(body: string) {
  return createHash("sha256").update(body).digest("hex").slice(0, 64);
}

export type DeliveryOutcome =
  | { kind: "sent"; count: number }
  | { kind: "skipped"; count: number }
  | { kind: "uncertain"; count: number }
  | { kind: "failed"; count: number; message: string }
  /** Nothing was sent; recipients are back in 'pending'. */
  | { kind: "released"; count: number; reason: string; retryAfterMs: number; pause?: string };

export async function gmailQuotaGate(db: Db): Promise<GmailProjectQuotaStatus> {
  return readGmailProjectQuotaStatus(db);
}

function accessAllowed(ent: Entitlements) {
  return ent.premium || ent.trialActive || ent.communityPromo === true;
}

async function handleQuotaResponse(
  deps: DeliveryDeps,
  status: number,
  text: string,
  retryAfter: string | null,
  profile: ProfileRow,
): Promise<{ retryAfterMs: number; reason: string; pause?: string; profileOnly: boolean }> {
  let payload: unknown = {};
  try { payload = JSON.parse(text); } catch { /* not JSON */ }
  const quota = parseGoogleQuotaError(status, payload, retryAfter);
  if (quota.classification === "project_daily") {
    await deps.db.rpc("set_gmail_project_quota_state", { p_status: "daily_limit", p_reason: `Google Gmail API daily project quota reached (${quota.reason}).`, p_resume_at: null });
    return { retryAfterMs: 60 * 60_000, reason: "project_daily_quota", profileOnly: false };
  }
  if (quota.classification === "project_rate") {
    await deps.db.rpc("set_gmail_project_quota_state", { p_status: "project_rate_limit", p_reason: `Google Gmail API project rate limit reached (${quota.reason}).`, p_resume_at: new Date(Date.now() + quota.retryAfterMs).toISOString() });
    return { retryAfterMs: quota.retryAfterMs, reason: "project_rate_limited", profileOnly: false };
  }
  if (quota.classification === "user_rate" || quota.classification === "identity_daily") {
    const seconds = quota.classification === "identity_daily" ? 86_400 : Math.ceil(quota.retryAfterMs / 1000);
    try { await deps.profiles.markIdentityCooling(profile.email_key, seconds); } catch { /* best effort */ }
    return { retryAfterMs: 5_000, reason: quota.classification === "identity_daily" ? "profile_daily_limit" : "profile_rate_limited", profileOnly: true };
  }
  // A permission/policy 403 is not a quota signal. Stop and let the owner review.
  return {
    retryAfterMs: 60_000,
    reason: "gmail_permission_rejected",
    pause: `Google rejected the Gmail request (${quota.reason}). Review the connected profile, then resume.`,
    profileOnly: false,
  };
}

type ProfileChoice = { profile: ProfileRow; capacityReservationId: string; token: string };

/** Picks the preferred eligible profile first, reserves capacity and acquires a token. */
async function chooseProfile(
  deps: DeliveryDeps,
  owner: OwnerContext,
  preferredProfileId: string | null,
  count: number,
  minAvailable: number,
): Promise<ProfileChoice | { none: "no_profiles" | "no_capacity" }> {
  const rows = await deps.profiles.listProfileRows(owner.userId, GMAIL_CONNECTOR_ID);
  if (!rows.length) return { none: "no_profiles" };
  // Inbox Cleanup exclusions are enforced here in the worker, not just in the UI.
  // If the lock table cannot be read, fail closed rather than sending from a locked profile.
  const { data: cleanupLocks, error: cleanupLockError } = await (deps.db as any)
    .from("inbox_cleanup_profiles").select("gmail_profile_id")
    .eq("user_id", owner.userId).eq("enabled", true);
  if (cleanupLockError && !["42P01", "PGRST205"].includes(String(cleanupLockError.code))) throw cleanupLockError;
  const lockedIds = new Set<string>((cleanupLocks ?? []).map((item: { gmail_profile_id: string }) => item.gmail_profile_id));
  const unlockedRows = rows.filter((row) => !lockedIds.has(row.id));
  if (!unlockedRows.length) return { none: "no_capacity" };
  const usage = await deps.profiles.batchEnsureIdentityUsage(unlockedRows.map((row) => row.email_key));
  const eligible = unlockedRows.filter((row) => {
    const record = usage.get(row.email_key.trim().toLowerCase());
    if (!record) return false;
    const u = deps.profiles.usageOf(record);
    return !u.exhausted && u.limit - u.used >= minAvailable;
  });
  const preferred = eligible.find((row) => row.id === preferredProfileId);
  const ordered = preferred ? [preferred, ...eligible.filter((row) => row.id !== preferred.id)] : eligible;
  for (const candidate of ordered) {
    const reservation = await deps.profiles.reserveSendCapacity(candidate.email_key, count);
    if (!reservation.reserved) continue;
    try {
      const { token } = await deps.google.accessTokenFor(deps.profiles.decryptKey(candidate));
      return { profile: candidate, capacityReservationId: reservation.reservationId, token };
    } catch (error) {
      await deps.profiles.releaseSendCapacity(reservation.reservationId);
      // Reconnect-required or decrypt failures affect only this profile: rotate.
      if (!deps.google.isReconnect(error)) console.warn("[worker] token acquisition failed for one profile; rotating");
    }
  }
  return { none: "no_capacity" };
}

/** Elite (single recipient) delivery for one claimed row. */
export async function deliverSingle(
  deps: DeliveryDeps,
  owner: OwnerContext,
  campaign: WorkerCampaign,
  row: ClaimedRecipient,
): Promise<DeliveryOutcome> {
  const db = deps.db;
  const { subject, body } = messageFor(campaign, row);
  const recipient = row.normalized_email || row.recipient_email.trim().toLowerCase();

  if (!body.trim()) {
    await settleRecipient(db, row, "failed", { lastError: "No message body was saved for this recipient." });
    return { kind: "failed", count: 1, message: "missing_body" };
  }
  const risk = deps.scanCampaignContent(subject, body);
  if (risk.blocked) {
    await settleRecipient(db, row, "pending", { lastError: "Stopped by content safety before sending." });
    return { kind: "released", count: 1, reason: "content_blocked", retryAfterMs: 60_000, pause: `Rex stopped this campaign before sending: ${risk.reasons.join("; ")}` };
  }
  if (!accessAllowed(owner.ent)) {
    await settleRecipient(db, row, "pending");
    return { kind: "released", count: 1, reason: "access_expired", retryAfterMs: 60_000, pause: "Your sending access has expired." };
  }

  // Duplicate protection: one shared history row per exact recipient/subject/body.
  const bodyHash = bodyHashOf(body);
  let historyId: string | null = null;
  if (campaign.permanent_send_protection) {
    const { data: prior, error: priorError } = await db.from("campaign_delivery_history").select("id")
      .eq("user_id", owner.userId).eq("recipient_email", recipient).eq("subject", subject).eq("body_hash", bodyHash).limit(1);
    if (priorError) {
      await settleRecipient(db, row, "pending");
      return { kind: "released", count: 1, reason: "duplicate_check_unavailable", retryAfterMs: 15_000 };
    }
    if (prior?.length) {
      await settleRecipient(db, row, "skipped", { lastError: "Skipped: this exact message was already delivered to this recipient." });
      return { kind: "skipped", count: 1 };
    }
    const { data: claim, error: claimError } = await db.from("campaign_delivery_history")
      .insert({ user_id: owner.userId, recipient_email: recipient, subject, body_hash: bodyHash }).select("id").single();
    if (claimError?.code === "23505") {
      await settleRecipient(db, row, "skipped", { lastError: "Skipped: this exact message was already delivered to this recipient." });
      return { kind: "skipped", count: 1 };
    }
    if (claimError || !claim) {
      await settleRecipient(db, row, "pending");
      return { kind: "released", count: 1, reason: "duplicate_claim_failed", retryAfterMs: 15_000 };
    }
    historyId = claim.id as string;
  }

  let allowanceReservationId: string | null = null;
  let capacityReservationId: string | null = null;
  const releaseAll = async (lastError: string | null = null) => {
    if (capacityReservationId) { try { await deps.profiles.releaseSendCapacity(capacityReservationId); } catch { /* lease expires */ } capacityReservationId = null; }
    if (allowanceReservationId) { try { await deps.billing.releaseSendAllowance(allowanceReservationId); } catch { /* lease expires */ } allowanceReservationId = null; }
    if (historyId) { await db.from("campaign_delivery_history").delete().eq("id", historyId); historyId = null; }
    await settleRecipient(db, row, "pending", { lastError });
  };
  const commitAll = async () => {
    if (capacityReservationId) { try { await deps.profiles.commitSendCapacity(capacityReservationId); } catch { console.error("[worker] capacity commit failed"); } capacityReservationId = null; }
    if (allowanceReservationId) { try { await deps.billing.commitSendAllowance(allowanceReservationId, "elite"); } catch { console.error("[worker] allowance commit failed"); } allowanceReservationId = null; }
    else { try { await deps.billing.logSend(owner.userId, "elite"); } catch { console.error("[worker] send log failed"); } }
  };

  try {
    const allowance = await deps.billing.reserveSendAllowance(owner.userId, owner.masterEmail, 1, owner.ent, owner.billingRow);
    if (!allowance.reserved) {
      await releaseAll();
      return { kind: "released", count: 1, reason: "allowance_exhausted", retryAfterMs: 60_000, pause: "Your plan's sending allowance is used up." };
    }
    allowanceReservationId = allowance.reservationId;

    const choice = await chooseProfile(deps, owner, campaign.preferred_profile_id, 1, 1);
    if ("none" in choice) {
      await releaseAll();
      return choice.none === "no_profiles"
        ? { kind: "released", count: 1, reason: "no_profiles", retryAfterMs: 60_000, pause: "No Gmail profile is connected." }
        : { kind: "released", count: 1, reason: "no_profile_capacity", retryAfterMs: 5 * 60_000 };
    }
    capacityReservationId = choice.capacityReservationId;

    let res: Response;
    try {
      res = await deps.google.gmailSend(choice.token, rawEmail(recipient, subject, body));
    } catch {
      // The request may have reached Gmail. Never retry; hold for reconciliation.
      await commitAll();
      await settleRecipient(db, row, "uncertain", { lastError: "Gmail's response was lost; delivery needs reconciliation and will not be retried automatically." });
      return { kind: "uncertain", count: 1 };
    }

    if (res.status >= 500) {
      await commitAll();
      await settleRecipient(db, row, "uncertain", { lastError: `Gmail returned HTTP ${res.status}; acceptance could not be ruled out.` });
      return { kind: "uncertain", count: 1 };
    }
    if (res.status === 401) {
      await releaseAll("Google access expired for a Gmail profile.");
      return { kind: "released", count: 1, reason: "reconnect", retryAfterMs: 30_000 };
    }
    if (res.status === 403 || res.status === 429) {
      const text = await res.text();
      const q = await handleQuotaResponse(deps, res.status, text, res.headers.get("Retry-After"), choice.profile);
      await releaseAll();
      return { kind: "released", count: 1, reason: q.reason, retryAfterMs: q.retryAfterMs, ...(q.pause ? { pause: q.pause } : {}) };
    }
    if (!res.ok) {
      // A definitive 4xx means Gmail did not accept the message: it is safe to
      // mark this single recipient failed (no duplicate risk) and move on.
      if (capacityReservationId) { await deps.profiles.releaseSendCapacity(capacityReservationId); capacityReservationId = null; }
      if (allowanceReservationId) { await deps.billing.releaseSendAllowance(allowanceReservationId); allowanceReservationId = null; }
      if (historyId) { await db.from("campaign_delivery_history").delete().eq("id", historyId); historyId = null; }
      await settleRecipient(db, row, "failed", { lastError: `Gmail rejected this recipient (HTTP ${res.status}).` });
      return { kind: "failed", count: 1, message: `http_${res.status}` };
    }

    let gmailMessageId: string | null = null;
    try { const payload = await res.json(); gmailMessageId = typeof payload?.id === "string" ? payload.id : null; } catch { /* no body */ }
    await commitAll();
    if (historyId) await db.from("campaign_delivery_history").update({ gmail_profile_email: choice.profile.account_email }).eq("id", historyId);
    const settled = await settleRecipient(db, row, "sent", { gmailProfileEmail: choice.profile.account_email, gmailMessageId }).catch(() => false);
    if (!settled) {
      // Confirmed externally but ledger write failed: never make it retryable.
      await settleRecipient(db, row, "uncertain", { lastError: "Gmail confirmed delivery but the ledger update failed; needs reconciliation." }).catch(() => undefined);
    }
    return { kind: "sent", count: 1 };
  } catch (error) {
    // Unexpected failure before a Gmail request started: release safely.
    try { await releaseAll("Temporary worker error before sending."); } catch { /* lease expiry protects the row */ }
    throw error;
  }
}

/**
 * Multi-Recipient delivery: one Gmail message to up to 500 recipients that share
 * identical content. Rows with different content are released for a later batch.
 */
export async function deliverGroup(
  deps: DeliveryDeps,
  owner: OwnerContext,
  campaign: WorkerCampaign,
  claimed: ClaimedRecipient[],
): Promise<DeliveryOutcome> {
  const db = deps.db;
  if (!claimed.length) return { kind: "skipped", count: 0 };
  const first = claimed[0]!;
  const content = messageFor(campaign, first);
  const sameContent = claimed.filter((row) => {
    const m = messageFor(campaign, row);
    return m.subject === content.subject && m.body === content.body;
  });
  const differentContent = claimed.filter((row) => !sameContent.includes(row));
  await releaseToPending(db, differentContent);

  let batch = sameContent;
  if (!content.body.trim()) {
    await settleMany(db, batch, "failed", { lastError: "No message body was saved for this recipient." });
    return { kind: "failed", count: batch.length, message: "missing_body" };
  }
  const risk = deps.scanCampaignContent(content.subject, content.body);
  if (risk.blocked) {
    await releaseToPending(db, batch, "Stopped by content safety before sending.");
    return { kind: "released", count: batch.length, reason: "content_blocked", retryAfterMs: 60_000, pause: `Rex stopped this campaign before sending: ${risk.reasons.join("; ")}` };
  }
  if (!accessAllowed(owner.ent)) {
    await releaseToPending(db, batch);
    return { kind: "released", count: batch.length, reason: "access_expired", retryAfterMs: 60_000, pause: "Your sending access has expired." };
  }

  const bodyHash = bodyHashOf(content.body);
  let skipped = 0;
  if (campaign.permanent_send_protection) {
    const emails = batch.map((row) => row.normalized_email);
    const { data: priorRows, error: priorError } = await db.from("campaign_delivery_history").select("recipient_email")
      .eq("user_id", owner.userId).eq("subject", content.subject).eq("body_hash", bodyHash).in("recipient_email", emails);
    if (priorError) {
      await releaseToPending(db, batch);
      return { kind: "released", count: batch.length, reason: "duplicate_check_unavailable", retryAfterMs: 15_000 };
    }
    const prior = new Set<string>((priorRows ?? []).map((r: { recipient_email: string }) => String(r.recipient_email).trim().toLowerCase()));
    const dupes = batch.filter((row) => prior.has(row.normalized_email));
    if (dupes.length) {
      await settleMany(db, dupes, "skipped", { lastError: "Skipped: this exact message was already delivered to this recipient." });
      skipped = dupes.length;
      batch = batch.filter((row) => !prior.has(row.normalized_email));
    }
  }
  if (!batch.length) return { kind: "skipped", count: skipped };

  let allowanceReservationId: string | null = null;
  let capacityReservationId: string | null = null;
  const releaseReservations = async () => {
    if (capacityReservationId) { try { await deps.profiles.releaseSendCapacity(capacityReservationId); } catch { /* lease */ } capacityReservationId = null; }
    if (allowanceReservationId) { try { await deps.billing.releaseSendAllowance(allowanceReservationId); } catch { /* lease */ } allowanceReservationId = null; }
  };
  const commitReservations = async (count: number) => {
    if (capacityReservationId) { try { await deps.profiles.commitSendCapacity(capacityReservationId); } catch { console.error("[worker] group capacity commit failed"); } capacityReservationId = null; }
    if (allowanceReservationId) { try { await deps.billing.commitSendAllowance(allowanceReservationId, "group"); } catch { console.error("[worker] group allowance commit failed"); } allowanceReservationId = null; }
    else { try { await deps.billing.logSend(owner.userId, "group", count); } catch { console.error("[worker] group send log failed"); } }
  };

  try {
    // BCC uses the sender as To, so keep at most 499 audience addresses unless
    // the sender is itself in the audience (Gmail counts To+Cc+Bcc together).
    const cap = campaign.group_visibility === "bcc" ? MAX_GROUP_RECIPIENTS - 1 : MAX_GROUP_RECIPIENTS;
    const overflow = batch.slice(cap);
    if (overflow.length) { await releaseToPending(db, overflow); batch = batch.slice(0, cap); }

    const allowance = await deps.billing.reserveSendAllowance(owner.userId, owner.masterEmail, batch.length, owner.ent, owner.billingRow);
    if (!allowance.reserved) {
      await releaseToPending(db, batch);
      return { kind: "released", count: batch.length, reason: "allowance_exhausted", retryAfterMs: 60_000, pause: "Your plan's sending allowance is used up." };
    }
    allowanceReservationId = allowance.reservationId;

    const choice = await chooseProfile(deps, owner, campaign.preferred_profile_id, batch.length, batch.length);
    if ("none" in choice) {
      await releaseReservations();
      await releaseToPending(db, batch);
      return choice.none === "no_profiles"
        ? { kind: "released", count: batch.length, reason: "no_profiles", retryAfterMs: 60_000, pause: "No Gmail profile is connected." }
        : { kind: "released", count: batch.length, reason: "no_profile_capacity", retryAfterMs: 5 * 60_000 };
    }
    capacityReservationId = choice.capacityReservationId;

    const raw = rawGroupEmail(batch.map((row) => row.normalized_email), campaign.group_visibility, content.subject, content.body, choice.profile.account_email);
    let res: Response;
    try {
      res = await deps.google.gmailSend(choice.token, raw);
    } catch {
      await commitReservations(batch.length);
      await settleMany(db, batch, "uncertain", { lastError: "Gmail's response was lost; delivery needs reconciliation and will not be retried automatically." });
      return { kind: "uncertain", count: batch.length };
    }
    if (res.status >= 500) {
      await commitReservations(batch.length);
      await settleMany(db, batch, "uncertain", { lastError: `Gmail returned HTTP ${res.status}; acceptance could not be ruled out.` });
      return { kind: "uncertain", count: batch.length };
    }
    if (!res.ok) {
      const text = await res.text();
      await releaseReservations();
      if (res.status === 403 || res.status === 429) {
        const q = await handleQuotaResponse(deps, res.status, text, res.headers.get("Retry-After"), choice.profile);
        await releaseToPending(db, batch);
        return { kind: "released", count: batch.length, reason: q.reason, retryAfterMs: q.retryAfterMs, ...(q.pause ? { pause: q.pause } : {}) };
      }
      await releaseToPending(db, batch, `Gmail rejected the group message (HTTP ${res.status}).`);
      return { kind: "released", count: batch.length, reason: `http_${res.status}`, retryAfterMs: 60_000,
        pause: res.status === 401 ? "Google access expired for a Gmail profile. Reconnect it, then resume." : `Gmail rejected the group message (HTTP ${res.status}). Review the campaign, then resume.` };
    }

    let gmailMessageId: string | null = null;
    try { const payload = await res.json(); gmailMessageId = typeof payload?.id === "string" ? payload.id : null; } catch { /* no body */ }
    await commitReservations(batch.length);
    for (const row of batch) {
      const ok = await settleRecipient(db, row, "sent", { gmailProfileEmail: choice.profile.account_email, gmailMessageId }).catch(() => false);
      if (!ok) await settleRecipient(db, row, "uncertain", { lastError: "Gmail confirmed delivery but the ledger update failed; needs reconciliation." }).catch(() => undefined);
    }
    if (campaign.permanent_send_protection) {
      const now = new Date().toISOString();
      const historyRows = batch.map((row) => ({ user_id: owner.userId, recipient_email: row.normalized_email, subject: content.subject, body_hash: bodyHash, gmail_profile_email: choice.profile.account_email, sent_at: now }));
      const { error: historyError } = await db.from("campaign_delivery_history").insert(historyRows);
      if (historyError && historyError.code !== "23505") console.error("[worker] group history copy failed", { code: historyError.code ?? null });
    }
    return { kind: "sent", count: batch.length };
  } catch (error) {
    try {
      await releaseReservations();
      await releaseToPending(db, batch, "Temporary worker error before sending.");
    } catch { /* lease expiry protects the rows */ }
    throw error;
  }
}

/**
 * 'sending' rows whose lease expired are never re-sent. They are moved to
 * 'uncertain' so the campaign can settle and the owner can reconcile them.
 */
export async function quarantineExpiredClaims(db: Db, campaignId: string, graceSeconds = 60): Promise<number> {
  const cutoff = new Date(Date.now() - graceSeconds * 1000).toISOString();
  const { data, error } = await db
    .from("workspace_campaign_recipients")
    .update({ status: "uncertain", claim_token: null, claim_expires_at: null, last_error: "The delivery lease expired before an outcome was recorded; held for reconciliation.", updated_at: new Date().toISOString() })
    .eq("campaign_id", campaignId)
    .eq("status", "sending")
    .lt("claim_expires_at", cutoff)
    .select("id");
  if (error) throw error;
  return Array.isArray(data) ? data.length : 0;
}
