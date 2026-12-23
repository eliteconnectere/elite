// Server-only storage for connected Gmail sending profiles and the protected
// per-Gmail-identity sending history. Identity usage is keyed by the Gmail
// address itself so clearing or erasing app data can never reset a limit.
import { decryptConnectionKey, encryptConnectionKey } from "./connectionKeyCrypto";

const MAX_PROFILES = 75;

export type IdentityUsage = {
  email_key: string;
  daily_limit: number;
  sent_count: number;
  sent_date: string;
  exhausted_until: string | null;
  window_started_at: string;
};

export type ProfileRow = {
  id: string;
  account_email: string;
  email_key: string;
  connection_key_ciphertext: string;
  position: number;
  slot: number;
  gateway_identity?: string | null;
};

const PROFILE_COLUMNS =
  "id, account_email, email_key, connection_key_ciphertext, position, slot, gateway_identity";
const USAGE_COLUMNS =
  "email_key, daily_limit, sent_count, sent_date, exhausted_until, window_started_at";

export type ProfileView = {
  id: string;
  email: string;
  slot: number;
  used: number;
  limit: number;
  exhausted: boolean;
  exhaustedUntil: string | null;
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Randomised daily cap between 360 and 420, per Gmail identity. */
function randomDailyLimit(): number {
  return 360 + Math.floor(Math.random() * 61);
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Reads (creating if absent) the protected sending record for a Gmail address. */
async function ensureIdentityUsage(emailKey: string): Promise<IdentityUsage> {
  const usage = await batchEnsureIdentityUsage([emailKey]);
  const row = usage.get(normaliseEmail(emailKey));
  if (!row) throw new Error("Gmail identity usage could not be initialized.");
  return row;
}

/**
 * Fetches usage rows in one batch and safely creates only missing identities.
 * ignoreDuplicates prevents a concurrent first-time connection from resetting
 * an existing identity's quota counters.
 */
export async function batchEnsureIdentityUsage(emailKeys: string[]): Promise<Map<string, IdentityUsage>> {
  const normalisedKeys = [...new Set(emailKeys.map(normaliseEmail).filter(Boolean))];
  const map = new Map<string, IdentityUsage>();
  if (normalisedKeys.length === 0) return map;

  const db = await admin();
  const { data: existing, error } = await db
    .from("gmail_identity_usage")
    .select("email_key")
    .in("email_key", normalisedKeys);
  if (error) throw error;

  const presentKeys = new Set((existing ?? []).map((row: { email_key: string }) => row.email_key));
  const missingKeys = normalisedKeys.filter((key) => !presentKeys.has(key));
  if (missingKeys.length > 0) {
    const now = new Date().toISOString();
    const toInsert = missingKeys.map((email_key) => ({
      email_key,
      daily_limit: randomDailyLimit(),
      sent_count: 0,
      sent_date: today(),
      exhausted_until: null,
      window_started_at: now,
    }));

    const { error: insertError } = await db
      .from("gmail_identity_usage")
      .upsert(toInsert, { onConflict: "email_key", ignoreDuplicates: true });
    if (insertError) throw insertError;

    // Re-read only keys that were missing. This returns the winner's row if
    // another request created the same identity concurrently.
    const { data: insertedOrExisting, error: refreshError } = await db
      .from("gmail_identity_usage")
      .select(USAGE_COLUMNS)
      .in("email_key", missingKeys);
    if (refreshError) throw refreshError;
    for (const row of insertedOrExisting ?? []) map.set(row.email_key, row as IdentityUsage);
  }

  const { data: rollingRows, error: rollingError } = await (db as any).rpc("get_gmail_identity_usage", {
    p_email_keys: normalisedKeys,
  });
  if (rollingError) throw rollingError;
  for (const row of (rollingRows ?? []) as IdentityUsage[]) map.set(row.email_key, row);
  if (map.size !== normalisedKeys.length) {
    throw new Error("One or more Gmail identity usage rows could not be initialized.");
  }
  return map;
}

export function usageOf(row: IdentityUsage) {
  const now = Date.now();
  const cooling = Boolean(row.exhausted_until && new Date(row.exhausted_until).getTime() > now);
  // sent_count is supplied by the database as the number of successful sends in the last rolling 24 hours.
  const used = Math.max(0, Number(row.sent_count) || 0);
  return {
    used,
    limit: row.daily_limit,
    exhausted: cooling || used >= row.daily_limit,
    exhaustedUntil: cooling ? row.exhausted_until : null,
  };
}

export async function listProfileRows(userId: string, connectorId: string): Promise<ProfileRow[]> {
  const db = await admin();
  const { data, error } = await db
    .from("gmail_profiles")
    .select(PROFILE_COLUMNS)
    .eq("user_id", userId)
    .eq("connector_id", connectorId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as ProfileRow[];
}

export async function listProfileViews(
  userId: string,
  connectorId: string,
): Promise<ProfileView[]> {
  const rows = await listProfileRows(userId, connectorId);
  if (rows.length === 0) return [];

  const usageMap = await batchEnsureIdentityUsage(rows.map((row) => row.email_key));
  return rows.map((row) => {
    const record = usageMap.get(normaliseEmail(row.email_key));
    if (!record) throw new Error("Gmail identity usage is missing for a connected profile.");
    const usage = usageOf(record);
    return {
      id: row.id,
      email: row.account_email,
      slot: row.slot,
      used: usage.used,
      limit: usage.limit,
      exhausted: usage.exhausted,
      exhaustedUntil: usage.exhaustedUntil,
    };
  });
}

export async function getProfileRow(
  userId: string,
  connectorId: string,
  profileId: string,
): Promise<ProfileRow | null> {
  const db = await admin();
  const { data, error } = await db
    .from("gmail_profiles")
    .select(PROFILE_COLUMNS)
    .eq("user_id", userId)
    .eq("connector_id", connectorId)
    .eq("id", profileId)
    .maybeSingle();
  if (error) throw error;
  return (data as ProfileRow | null) ?? null;
}

export function decryptKey(row: ProfileRow): string {
  return decryptConnectionKey(row.connection_key_ciphertext);
}

/**
 * The lowest sending slot this account is not already using. Each slot gets its
 * own independent Google authorization, so linking a second campaign Gmail can
 * never reconnect, replace or inherit the first one.
 */
export async function nextFreeSlot(userId: string, connectorId: string): Promise<number | null> {
  const used = new Set((await listProfileRows(userId, connectorId)).map((p) => p.slot));
  for (let i = 0; i < MAX_PROFILES; i += 1) if (!used.has(i)) return i;
  return null;
}

/**
 * Adds a connected Gmail address, or refreshes the stored access for an address
 * that is already connected. Never removes or replaces another profile.
 */
export async function addProfile(
  userId: string,
  connectorId: string,
  accountEmail: string,
  connectionAPIKey: string,
  slot: number,
  gatewayIdentity: string | null = null,
): Promise<{ added: boolean; limitReached: boolean; id: string | null }> {
  const db = await admin();
  const emailKey = normaliseEmail(accountEmail);
  const existing = await listProfileRows(userId, connectorId);
  const match = existing.find((p) => p.email_key === emailKey);

  await ensureIdentityUsage(emailKey);

  if (match) {
    // Same Gmail address reconnected: refresh its own access only.
    const { error } = await db
      .from("gmail_profiles")
      .update({ connection_key_ciphertext: encryptConnectionKey(connectionAPIKey) })
      .eq("id", match.id);
    if (error) throw error;
    return { added: false, limitReached: false, id: match.id };
  }

  if (existing.length >= MAX_PROFILES) return { added: false, limitReached: true, id: null };

  const position = existing.reduce((max, p) => Math.max(max, p.position), -1) + 1;
  const { data, error } = await db
    .from("gmail_profiles")
    .insert({
      user_id: userId,
      connector_id: connectorId,
      account_email: accountEmail,
      email_key: emailKey,
      connection_key_ciphertext: encryptConnectionKey(connectionAPIKey),
      position,
      slot,
      gateway_identity: gatewayIdentity,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { added: true, limitReached: false, id: (data as { id: string }).id };
}

export async function deleteProfile(userId: string, connectorId: string, profileId: string) {
  const db = await admin();
  // The protected gmail_identity_usage row is intentionally left untouched.
  const { error } = await db
    .from("gmail_profiles")
    .delete()
    .eq("user_id", userId)
    .eq("connector_id", connectorId)
    .eq("id", profileId);
  if (error) throw error;
}

/** Atomically reserve recipient capacity shared by Elite and group senders. */
export async function reserveSendCapacity(emailKey: string, recipientCount: number, reservationId = crypto.randomUUID()) {
  const count = Math.floor(Number(recipientCount));
  if (!Number.isSafeInteger(count) || count < 1 || count > 500) throw new Error("Invalid Gmail recipient reservation count.");
  const db = await admin() as any;
  await ensureIdentityUsage(emailKey);
  const { data, error } = await db.rpc("reserve_gmail_identity_send_capacity", {
    p_reservation_id: reservationId, p_email_key: normaliseEmail(emailKey),
    p_recipient_count: count, p_lease_seconds: 300,
  });
  if (error) throw error;
  return { reserved: data === true, reservationId };
}

export async function commitSendCapacity(reservationId: string) {
  const db = await admin() as any;
  const { data, error } = await db.rpc("commit_gmail_identity_send_reservation", { p_reservation_id: reservationId });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  if (!result) throw new Error("Gmail send reservation could not be committed.");
  return { used: Number(result.used), limit: Number(result.daily_limit), exhausted: Boolean(result.exhausted) };
}

export async function releaseSendCapacity(reservationId: string) {
  const db = await admin() as any;
  const { error } = await db.rpc("release_gmail_identity_send_reservation", { p_reservation_id: reservationId });
  if (error) throw error;
}

/** Persist Google's own quota suspension so the engine will not retry this identity early. */
export async function markIdentityCooling(emailKey: string, cooldownSeconds = 86_400) {
  const db = await admin() as any;
  const { data, error } = await db.rpc("mark_gmail_identity_exhausted", {
    p_email_key: normaliseEmail(emailKey),
    p_cooldown_seconds: Math.min(86_400, Math.max(60, Math.floor(cooldownSeconds))),
  });
  if (error) throw error;
  return data as string;
}
