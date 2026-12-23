// Server-only: penalty engine for Gmail accounts Google flags / suspends.
// A flagged account is disconnected automatically, cannot reconnect during its
// suspension, and returns with a reduced monthly capacity. Repeat flags in the
// same month escalate (30 days, then a permanent ban — Standard Mode only).
export type PenaltyRow = {
  email_key: string;
  flag_count_total: number;
  flags_this_month: number;
  month_start: string;
  last_flagged_at: string | null;
  suspension_until: string | null;
  suspension_days: number | null;
  monthly_cap: number | null;
  banned: boolean;
};

export type FlagOutcome = {
  flagsThisMonth: number;
  suspensionDays: number;
  suspensionUntil: string | null;
  banned: boolean;
  monthlyCap: number | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function getPenalty(emailKey: string): Promise<PenaltyRow | null> {
  const db = await admin();
  const { data } = await db
    .from("gmail_account_penalties" as never)
    .select("*")
    .eq("email_key", emailKey)
    .maybeSingle();
  return (data as PenaltyRow | null) ?? null;
}

/**
 * Connect gate. A suspended or banned Gmail address cannot be connected on
 * this app until the suspension ends. Standard Mode always stays available.
 */
export async function connectGate(
  emailKey: string,
): Promise<{ ok: boolean; banned: boolean; until: string | null; remainingMs: number; suspensionDays: number | null }> {
  const row = await getPenalty(emailKey);
  if (!row) return { ok: true, banned: false, until: null, remainingMs: 0, suspensionDays: null };
  if (row.banned) return { ok: false, banned: true, until: null, remainingMs: 0, suspensionDays: null };
  const until = row.suspension_until ? new Date(row.suspension_until).getTime() : 0;
  const remaining = until - Date.now();
  if (remaining > 0) {
    return { ok: false, banned: false, until: row.suspension_until, remainingMs: remaining, suspensionDays: row.suspension_days };
  }
  return { ok: true, banned: false, until: null, remainingMs: 0, suspensionDays: null };
}

export function suspensionMessage(remainingMs: number, suspensionDays: number | null): string {
  const days = Math.max(1, Math.ceil(remainingMs / 86_400_000));
  const total = suspensionDays ?? days;
  return `Account suspension — this Gmail is flagged by Google and cannot connect on this app for ${total} day(s). ${days} day(s) remaining. You can still send with Standard Mode.`;
}
