// Server-only subscription / trial / promotional state.
// Trial and promotion are anchored to persistent timestamps so they can never
// restart on refresh, logout or reinstall.

/** Elite Engine free trial, anchored to the server-side account creation time. */
const TRIAL_DAYS = 5;
export const PROMO_DAYS = 15;
const TRIAL_PROFILES_PER_DAY = 5;

export type BillingRow = {
  user_id: string;
  promo_started_at: string;
  registered_at: string;
  plan: string;
  subscribed_until: string | null;
  plan_started_at?: string | null;
};

export type PlanId = "starter" | "standard" | "premium" | "promaxx";

/** Map legacy plan ids from the database to the new ids. */
function normalizePlan(raw: string): PlanId | null {
  if (raw === "starter" || raw === "standard" || raw === "premium" || raw === "promaxx") return raw;
  if (raw === "plan1") return "starter";
  if (raw === "plan2") return "standard";
  if (raw === "plan3") return "premium";
  return null;
}

export const PLANS: Record<
  PlanId,
  { name: string; normal: number; promo: number; profiles: number; allowance: number | null; customization: boolean }
> = {
  starter: {
    name: "Starter",
    normal: 1700,
    promo: 1400,
    profiles: 10,
    allowance: 15_000,
    customization: false,
  },
  standard: {
    name: "Standard",
    normal: 3400,
    promo: 2800,
    profiles: 20,
    allowance: 45_000,
    customization: false,
  },
  premium: {
    name: "Premium",
    normal: 5100,
    promo: 4200,
    profiles: 35,
    allowance: 100_000,
    customization: false,
  },
  promaxx: {
    name: "Elite Studio ProMaxx",
    normal: 7000,
    promo: 6000,
    profiles: 50,
    allowance: 180_000,
    customization: true,
  },
};

export const PLAN_DAYS = 30;
export const COMPANY_MASTER_EMAIL = "eliteconnectere@gmail.com";

export type Entitlements = {
  premium: boolean;
  trialActive: boolean;
  trialEndsAt: string;
  promoActive: boolean;
  promoEndsAt: string;
  profilesPerDay: number;
  lockedDelays: number[];
  plan: PlanId | "free" | "company";
  planEndsAt: string | null;
  profileLimit: number;
  allowance: number | null;
  used: number;
  sent24h: number;
  customization: boolean;
  company: boolean;
  companyAdmin?: boolean;
  isAssistant?: boolean;
  assistantGmailCap?: number | null;
  /** Time-limited Bloodline promotional access */
  communityPromo?: boolean;
  /** Railway Background Worker: all paid plans and Company tier. */
  backgroundWorker: boolean;
  sharingBlocked: boolean;
  sharingBlockReason: string | null;
};

/**
 * The Background Worker is included with every paid plan and the Company tier.
 * Free accounts do not gain access from trials, review mode or community promos.
 */
export function backgroundWorkerAllowed(ent: { plan: Entitlements["plan"]; company: boolean; companyAdmin?: boolean | undefined }): boolean {
  return ent.plan === "starter" || ent.plan === "standard" || ent.plan === "premium" ||
    ent.plan === "promaxx" || ent.company === true || ent.companyAdmin === true;
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function ensureBilling(userId: string, registeredAt?: string): Promise<BillingRow> {
  const db = await admin();
  const { data } = await db
    .from("user_billing")
    .select("user_id, promo_started_at, registered_at, plan, subscribed_until, plan_started_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (data) return data as BillingRow;

  const now = new Date().toISOString();
  const fresh = {
    user_id: userId,
    promo_started_at: now,
    registered_at: registeredAt ?? now,
    plan: "free",
    subscribed_until: null,
  };
  const { error } = await db.from("user_billing").insert(fresh);
  if (error) {
    const { data: again } = await db
      .from("user_billing")
      .select("user_id, promo_started_at, registered_at, plan, subscribed_until, plan_started_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (again) return again as BillingRow;
    throw error;
  }
  return fresh as BillingRow;
}

function plus(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

/**
 * Successful recipient deliveries / handoffs are represented one row per
 * recipient in send_events. This preserves the existing schema and makes
 * both the rolling tracker and the plan/company allowance count emails,
 * not Gmail API requests or group messages.
 *
 * recipientCount defaults to one, preserving all existing Standard and
 * Elite Engine call sites. Group delivery passes the number of recipients
 * confirmed delivered in that Gmail message.
 */
async function countSends(userId: string, sinceIso: string): Promise<number> {
  const db = await admin();
  const { count, error } = await db
    .from("send_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("sent_at", sinceIso);
  if (error) throw error;
  return count ?? 0;
}

export async function logSend(
  userId: string,
  mode: "standard" | "elite" | "group",
  recipientCount = 1,
) {
  const count = Math.floor(Number(recipientCount));
  if (!Number.isSafeInteger(count) || count < 1 || count > 500) {
    throw new Error("Recipient count must be between 1 and 500 for one Gmail message.");
  }
  const db = await admin();
  // One atomic insert per confirmed Gmail message; a group can contain at most
  // 500 recipients across To, CC and BCC under the Gmail API limit.
  const rows = Array.from({ length: count }, () => ({ user_id: userId, mode }));
  const { error } = await db.from("send_events").insert(rows);
  if (error) throw error;
}

/** Reserve shared plan allowance before a Gmail request; all modes use this same ledger. */
export async function reserveSendAllowance(
  userId: string,
  masterEmail: string | undefined,
  recipientCount: number,
  entitlement: Entitlements,
  billingRow: BillingRow,
) {
  const count = Math.floor(Number(recipientCount));
  if (!Number.isSafeInteger(count) || count < 1 || count > 500) throw new Error("Invalid account allowance reservation count.");
  if (entitlement.allowance == null) return { reserved: true, reservationId: null as string | null };
  const { teamUserIdsFor } = await import("@/server/team.server");
  const team = await teamUserIdsFor(userId, masterEmail);
  const ownerUserId = team?.ownerUserId ?? userId;
  const userIds = team?.userIds?.length ? team.userIds : [userId];
  const periodStart = billingRow.plan_started_at ??
    (billingRow.subscribed_until ? new Date(new Date(billingRow.subscribed_until).getTime() - PLAN_DAYS * 86_400_000).toISOString() : billingRow.registered_at);
  const reservationId = crypto.randomUUID();
  const db = await admin() as any;
  const { data, error } = await db.rpc("reserve_workspace_send_allowance", {
    p_reservation_id: reservationId, p_owner_user_id: ownerUserId, p_actor_user_id: userId,
    p_user_ids: userIds, p_period_start: periodStart, p_allowance: entitlement.allowance,
    p_recipient_count: count, p_lease_seconds: 300,
  });
  if (error) throw error;
  return { reserved: data === true, reservationId: data === true ? reservationId : null };
}

export async function commitSendAllowance(reservationId: string, mode: "elite" | "group" | "standard") {
  const db = await admin() as any;
  const { data, error } = await db.rpc("commit_workspace_send_allowance", { p_reservation_id: reservationId, p_mode: mode });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function releaseSendAllowance(reservationId: string) {
  const db = await admin();
  const { error } = await db.rpc("release_workspace_send_allowance", { p_reservation_id: reservationId });
  if (error) throw error;
}

/** The single source of truth for what the Master account may do right now. */
export async function entitlementsFor(
  row: BillingRow,
  masterEmail: string | undefined,
): Promise<Entitlements> {
  const now = Date.now();
  const { companyAdminRole } = await import("@/server/company-team.server");
  const companyRole = await companyAdminRole(row.user_id, masterEmail);
  const company = (masterEmail ?? "").trim().toLowerCase() === COMPANY_MASTER_EMAIL;
  const companyAdmin = companyRole !== null;
  const trialEndsAt = plus(row.registered_at, TRIAL_DAYS);
  const promoEndsAt = plus(row.registered_at, PROMO_DAYS);
  const normalized = normalizePlan(row.plan);
  const paid =
    Boolean(row.subscribed_until && new Date(row.subscribed_until).getTime() > now) &&
    normalized !== null;
  const trialActive = new Date(trialEndsAt).getTime() > now;
  const since24 = new Date(now - 86_400_000).toISOString();
  const sent24h = await countSends(row.user_id, since24);

  let plan: Entitlements["plan"] = "free";
  let profileLimit = TRIAL_PROFILES_PER_DAY;
  let allowance: number | null = null;
  let used = 0;
  let customization = false;
  let isAssistant = false;
  let assistantGmailCap: number | null = null;
  let inheritedPlanEndsAt: string | null = null;

  if (company || companyAdmin) {
    // Company Team Seat admins inherit the full Company workspace tier.
    // The separate companyAdmin role remains the authority boundary for
    // Team Seats management; only the master owner can invite or revoke.
    plan = "company";
    profileLimit = PLANS.promaxx.profiles;
    allowance = null;
    customization = true;
  } else if (paid && normalized) {
    const p = PLANS[normalized];
    plan = normalized;
    profileLimit = p.profiles;
    allowance = p.allowance;
    customization = p.customization;
    const start = row.plan_started_at ?? plus(row.subscribed_until!, -PLAN_DAYS);
    // A hotspot is one shared subscription: count the owner's and every active
    // member's standard sends and campaign deliveries against the same allowance.
    const { teamUserIdsFor } = await import("@/server/team.server");
    const team = await teamUserIdsFor(row.user_id, masterEmail);
    const userIds = team?.ownerUserId === row.user_id ? team.userIds : [row.user_id];
    // Every confirmed Gmail API delivery is logged to send_events with mode
    // 'elite', regardless of the optional duplicate-protection history row.
    // Standard-mode mail-app handoffs are also recorded there. Using the
    // delivery-history table here double-counted protected Elite sends and
    // missed Elite sends when duplicate protection was switched off.
    const db = await admin();
    const usage = await db.from("send_events").select("id", { count: "exact", head: true })
      .in("user_id", userIds).gte("sent_at", start);
    if (usage.error) throw usage.error;
    used = usage.count ?? 0;
  }

  if (!company && !companyAdmin) {
    try {
      const { teamOwnerBillingForMember } = await import("@/server/team.server");
      const team = await teamOwnerBillingForMember(row.user_id, masterEmail);
      if (team?.inherited) {
        const rank: Record<string, number> = {
          free: 0, starter: 1, standard: 2, premium: 3, promaxx: 4, company: 5,
        };
        const inheritedPlan = team.inherited.plan;
        if ((rank[inheritedPlan] ?? 0) >= (rank[plan] ?? 0)) {
          isAssistant = true;
          assistantGmailCap = team.inherited.profileLimit ?? null;
          plan = inheritedPlan;
          profileLimit = team.inherited.profileLimit;
          allowance = team.inherited.allowance;
          customization = team.inherited.customization;
          inheritedPlanEndsAt = team.inherited.planEndsAt ?? null;
          used = team.ownerEnt.used;
        }
      }
    } catch (e) {
      console.error("team entitlement lookup", e);
    }
  }

  const { GOOGLE_REVIEW_MODE } = await import("@/lib/reviewMode");
  if (GOOGLE_REVIEW_MODE && !company && plan === "free") {
    plan = "premium";
    profileLimit = PLANS.premium.profiles;
    allowance = null;
    customization = true;
  }

  const companyTier = company || companyAdmin;
  const premium = companyTier || plan !== "free" || GOOGLE_REVIEW_MODE;
  const planDaysLeft = inheritedPlanEndsAt
    ? new Date(inheritedPlanEndsAt).getTime() - now
    : paid && row.subscribed_until
      ? new Date(row.subscribed_until).getTime() - now
      : Number.POSITIVE_INFINITY;
  const usageWarning = allowance != null && used >= allowance * 0.7;
  const expiryWarning = planDaysLeft <= 5 * 86_400_000;
  const sharingBlocked = !companyTier && plan !== "free" && (usageWarning || expiryWarning);
  const sharingBlockReason = usageWarning
    ? "Hotspot sharing is paused because the shared sending allowance has reached 70%."
    : expiryWarning
      ? "Hotspot sharing is paused because the subscription expires within 5 days or has expired."
      : null;

  // 3s/4s locked only for plain free accounts. Bloodline promo unlocks them.
  const lockedDelays: number[] = premium ? [] : [3, 4];

  // 15-day public launch promotion. Free accounts temporarily receive the
  // full non-admin feature set and campaign sending, with a hard cap of 25
  // connected Gmail profiles. The promo is anchored to registered_at.
  const promoActive = !company && !companyAdmin && !paid &&
    new Date(promoEndsAt).getTime() > now;
  const launchAccess = promoActive;
  return {
    premium: companyTier || paid || launchAccess || GOOGLE_REVIEW_MODE,
    trialActive: trialActive && !launchAccess,
    trialEndsAt,
    promoActive,
    promoEndsAt,
    profilesPerDay: launchAccess ? Number.MAX_SAFE_INTEGER :
      (premium || launchAccess ? profileLimit : TRIAL_PROFILES_PER_DAY),
    lockedDelays: launchAccess ? [] : lockedDelays,
    plan,
    planEndsAt: inheritedPlanEndsAt ?? (paid ? row.subscribed_until : null),
    profileLimit: launchAccess ? 25 : profileLimit,
    allowance: launchAccess ? null : allowance,
    used,
    sent24h,
    customization: launchAccess ? false : customization,
    company,
    companyAdmin,
    isAssistant,
    assistantGmailCap: launchAccess ? 25 : assistantGmailCap,
    communityPromo: launchAccess,
    backgroundWorker: backgroundWorkerAllowed({ plan, company, companyAdmin }),
    sharingBlocked: launchAccess ? false : sharingBlocked,
    sharingBlockReason: launchAccess ? null : sharingBlockReason,
  };
}
