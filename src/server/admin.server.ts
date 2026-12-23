/**
 * Company admin queue (appeals / complaints / reports) + anonymous subscriber pulse.
 * Server-only. Tables have RLS with no policies: only the service role reaches them.
 */
import { COMPANY_MASTER_EMAIL } from "@/server/billing.server";

const REVIEW_HOLD_MS = 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 2 * 60 * 1000;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // New tables may not be in generated types yet.
  return supabaseAdmin as unknown as {
    from: (t: string) => any;
    auth: typeof supabaseAdmin.auth;
  };
}

export async function isCompanyAdmin(userId: string, email: string | undefined | null) {
  const { companyAdminRole } = await import("@/server/company-team.server");
  return (await companyAdminRole(userId, email)) !== null;
}

export type Submission = {
  id: string;
  user_id: string;
  type: "appeal" | "complaint" | "report";
  body: string;
  status: "pending" | "under_review" | "approved" | "declined";
  final_decision: "approved" | "declined" | null;
  decision_reason: string | null;
  decided_at: string | null;
  release_at: string | null;
  user_notified_at: string | null;
  created_at: string;
};

export async function createSubmission(userId: string, type: string, body: string) {
  const t = ["appeal", "complaint", "report"].includes(type) ? type : "appeal";
  const text = body.trim().slice(0, 4000);
  if (!text) return { ok: false as const, error: "Please write your message." };
  const db = await admin();
  const { count } = await db
    .from("admin_submissions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "pending");
  if ((count ?? 0) >= 5) {
    return { ok: false as const, error: "You already have 5 open messages. Please wait for a reply." };
  }
  const { error } = await db.from("admin_submissions").insert({ user_id: userId, type: t, body: text });
  if (error) return { ok: false as const, error: error.message };
  return { ok: true as const };
}

export async function listAllSubmissions(): Promise<Submission[]> {
  const db = await admin();
  const { data } = await db
    .from("admin_submissions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []) as Submission[];
}

/** Admin decision is stored but held as "under_review" for 24 hours. */
export async function decideSubmission(id: string, decision: "approved" | "declined", reason: string) {
  if (decision === "declined" && !reason.trim()) {
    return { ok: false as const, error: "A reason is required to decline." };
  }
  const db = await admin();
  const now = Date.now();
  const { data, error } = await db
    .from("admin_submissions")
    .update({
      status: "under_review",
      final_decision: decision,
      decision_reason: reason.trim().slice(0, 2000) || null,
      decided_at: new Date(now).toISOString(),
      release_at: new Date(now + REVIEW_HOLD_MS).toISOString(),
    })
    .eq("id", id)
    .in("status", ["pending", "under_review"])
    .is("user_notified_at", null)
    .select("id");
  if (error) return { ok: false as const, error: error.message };
  if (!data?.length) return { ok: false as const, error: "This item was already released." };
  return { ok: true as const };
}

/** User view: hides the final decision until release_at has passed. */
export async function listMySubmissions(userId: string) {
  await releaseDueDecisions();
  const db = await admin();
  const { data } = await db
    .from("admin_submissions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  return ((data ?? []) as Submission[]).map((s) => {
    const released = s.status === "approved" || s.status === "declined";
    return {
      id: s.id,
      type: s.type,
      body: s.body,
      status: released ? s.status : s.status === "under_review" ? "under_review" : "pending",
      reason: released ? s.decision_reason : null,
      created_at: s.created_at,
      released_at: released ? s.user_notified_at : null,
    };
  });
}

/**
 * Releases held decisions whose 24h window passed. The conditional update makes
 * each row flip exactly once, so the email is never sent twice.
 */
export async function releaseDueDecisions() {
  const db = await admin();
  const { data: due } = await db
    .from("admin_submissions")
    .select("id, final_decision")
    .eq("status", "under_review")
    .is("user_notified_at", null)
    .lte("release_at", new Date().toISOString())
    .limit(25);
  for (const row of (due ?? []) as { id: string; final_decision: string | null }[]) {
    if (row.final_decision !== "approved" && row.final_decision !== "declined") continue;
    const { data: claimed } = await db
      .from("admin_submissions")
      .update({ status: row.final_decision, user_notified_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("status", "under_review")
      .is("user_notified_at", null)
      .select("*");
    const s = (claimed?.[0] ?? null) as Submission | null;
    if (s) await emailDecision(s).catch((e) => console.error("emailDecision", e));
  }
}

function b64url(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Sends one decision email from the company's own connected Gmail profile. */
async function emailDecision(s: Submission) {
  const db = await admin();
  const { data: u } = await db.auth.admin.getUserById(s.user_id);
  const to = u?.user?.email;
  if (!to) return;
  const { data: prof } = await db
    .from("gmail_profiles")
    .select("id, account_email, email_key, connection_key_ciphertext, position, slot")
    .eq("email_key", COMPANY_MASTER_EMAIL)
    .limit(1)
    .maybeSingle();
  if (!prof) {
    console.warn("emailDecision: company Gmail is not connected; in-app notice only.");
    return;
  }
  const { decryptKey } = await import("@/server/gmailProfiles.server");
  const { accessTokenFor, gmailSend } = await import("@/server/google.server");
  const { token } = await accessTokenFor(decryptKey(prof));
  const label = s.type === "appeal" ? "appeal" : s.type;
  const subject =
    s.final_decision === "approved"
      ? `Your Elite Connectere ${label} was approved`
      : `Update on your Elite Connectere ${label}`;
  const text =
    s.final_decision === "approved"
      ? `Hello,\n\nGood news: after review, your ${label} has been approved.\n\n— Elite Connectere Team`
      : `Hello,\n\nAfter review, your ${label} was not approved.\n\nReason:\n${s.decision_reason ?? "Policy review."}\n\nIf you believe this is a mistake, reply to this email for further review.\n\n— Elite Connectere Team`;
  const raw = [
    `From: Elite Connectere <${COMPANY_MASTER_EMAIL}>`,
    `To: ${to}`,
    `Reply-To: ${COMPANY_MASTER_EMAIL}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    text,
  ].join("\r\n");
  // This is an ordinary notification send. Do not route it through the
  // retired internal quota-reservation RPC: it is not Google's authoritative
  // quota meter and must never suppress a notification when its table/RPC is
  // absent. Real Gmail API quota responses are handled by the normal send path.
  const res = await gmailSend(token, b64url(raw));
  if (!res.ok) console.error("emailDecision send failed", res.status, await res.text());
}

export async function heartbeat(userId: string, client: { userAgent?: string; platform?: string } = {}) {
  const db = await admin();
  const { error } = await db.from("user_presence").upsert(
    { user_id: userId, last_seen: new Date().toISOString(), user_agent: String(client.userAgent ?? "").slice(0, 1000) || null, platform: String(client.platform ?? "").slice(0, 120) || null },
    { onConflict: "user_id" },
  );
  if (error) {
    console.error("[Presence] Heartbeat write failed:", error);
    throw new Error(`Live presence could not be recorded: ${error.message}`);
  }
}

/**
 * Returns active paid subscribers with identity details for authorized Company admins.
 * Identity data is fetched server-side from Supabase Auth and is never exposed to regular users.
 */
export async function listActiveSubscribers() {
  const db = await admin();
  const now = new Date().toISOString();
  const { data: billingRows, count, error } = await db
    .from("user_billing")
    .select("user_id,plan,registered_at,plan_started_at,subscribed_until", { count: "exact" })
    .neq("plan", "free")
    .gt("subscribed_until", now)
    .order("subscribed_until", { ascending: true })
    .limit(5000);
  if (error) throw error;

  const rows = (billingRows ?? []) as {
    user_id: string; plan: string; registered_at: string | null;
    plan_started_at: string | null; subscribed_until: string | null;
  }[];
  const pending = new Map(rows.map((row) => [row.user_id, row]));
  const subscribers: {
    id: string; name: string; email: string; plan: string;
    status: "active"; registeredAt: string | null; startedAt: string | null; expiresAt: string | null;
  }[] = [];

  // Auth's admin list endpoint is paginated; keep all service-role access on the server.
  for (let page = 1; pending.size > 0 && page <= 100; page += 1) {
    const { data, error: authError } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (authError) throw authError;
    const users = data?.users ?? [];
    if (!users.length) break;
    for (const user of users) {
      const billing = pending.get(user.id);
      if (!billing) continue;
      const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
      const first = typeof metadata["first_name"] === "string" ? metadata["first_name"] : "";
      const last = typeof metadata["last_name"] === "string" ? metadata["last_name"] : "";
      const displayName = [
        metadata["full_name"], metadata["name"], metadata["display_name"],
        [first, last].filter(Boolean).join(" "),
      ].find((value) => typeof value === "string" && value.trim()) as string | undefined;
      const email: string = typeof user.email === "string" ? user.email : "";
      const rawPlan = billing.plan.toLowerCase();
      const plan = ({ plan1: "Starter", plan2: "Standard", plan3: "Premium" } as Record<string, string>)[rawPlan]
        ?? ({ starter: "Starter", standard: "Standard", premium: "Premium", promaxx: "Elite Studio ProMaxx", company: "Company" } as Record<string, string>)[rawPlan]
        ?? billing.plan;
      subscribers.push({
        id: user.id,
        name: displayName?.trim() || email.split("@")[0] || "Unnamed subscriber",
        email,
        plan,
        status: "active",
        registeredAt: billing.registered_at,
        startedAt: billing.plan_started_at ?? billing.registered_at,
        expiresAt: billing.subscribed_until,
      });
      pending.delete(user.id);
    }
    if (users.length < 1000) break;
  }

  subscribers.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  return { total: count ?? rows.length, subscribers };
}


export type AccountDirectoryFilter = "registered" | "paid" | "online" | "offline";

/** Full account directory: Auth is authoritative for registrations. */
export async function listAccountDirectory(filter: AccountDirectoryFilter) {
  const db = await admin();
  const now = Date.now();
  const billingRows: { user_id: string; plan: string; registered_at: string | null; plan_started_at: string | null; subscribed_until: string | null }[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db.from("user_billing").select("user_id,plan,registered_at,plan_started_at,subscribed_until").range(start, start + 999);
    if (error) throw error;
    const batch = (data ?? []) as typeof billingRows;
    billingRows.push(...batch);
    if (batch.length < 1000) break;
  }
  const billingByUser = new Map(billingRows.map((row) => [row.user_id, row]));
  // Presence is optional metadata. A missing/unavailable presence table must
  // never prevent the actual registered-account directory from loading.
  const presenceRows: { user_id: string; last_seen: string }[] = [];
  let presenceAvailable = true;
  try {
    for (let start = 0; ; start += 1000) {
      const { data, error } = await db.from("user_presence").select("user_id,last_seen").range(start, start + 999);
      if (error) {
        presenceAvailable = false;
        console.error("[admin account directory] Presence lookup unavailable:", error.message);
        break;
      }
      const batch = (data ?? []) as typeof presenceRows;
      presenceRows.push(...batch);
      if (batch.length < 1000) break;
    }
  } catch (error) {
    presenceAvailable = false;
    console.error("[admin account directory] Presence lookup failed:", error);
  }
  const presenceByUser = new Map(presenceRows.map((row) => [row.user_id, row.last_seen]));

  const accounts: {
    id: string; name: string; email: string; registeredAt: string | null; accountStatus: string;
    plan: string; subscriptionStatus: string; startedAt: string | null; expiresAt: string | null;
    lastSeen: string | null; presence: "online" | "offline";
  }[] = [];

  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users ?? [];
    for (const user of users) {
      const billing = billingByUser.get(user.id);
      const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
      const first = typeof metadata["first_name"] === "string" ? metadata["first_name"] : "";
      const last = typeof metadata["last_name"] === "string" ? metadata["last_name"] : "";
      const displayName = [metadata["full_name"], metadata["name"], metadata["display_name"], [first, last].filter(Boolean).join(" ")]
        .find((value) => typeof value === "string" && value.trim()) as string | undefined;
      const email = typeof user.email === "string" ? user.email : "";
      const lastSeen = presenceByUser.get(user.id) ?? null;
      const isOnline = presenceAvailable && Boolean(lastSeen && new Date(lastSeen).getTime() >= now - ONLINE_WINDOW_MS);
      const rawPlan = (billing?.plan ?? "free").toLowerCase();
      const paid = rawPlan !== "free" && Boolean(billing?.subscribed_until && new Date(billing.subscribed_until).getTime() > now);
      const plan = ({ plan1: "Starter", plan2: "Standard", plan3: "Premium" } as Record<string, string>)[rawPlan]
        ?? ({ starter: "Starter", standard: "Standard", premium: "Premium", promaxx: "Elite Studio ProMaxx", company: "Company", free: "Free" } as Record<string, string>)[rawPlan]
        ?? (billing?.plan ?? "Free");
      const bannedUntil = (user as unknown as { banned_until?: string | null }).banned_until;
      const accountStatus = bannedUntil && new Date(bannedUntil).getTime() > now ? "Suspended" : user.email_confirmed_at ? "Active" : "Email not confirmed";
      if (filter === "paid" && !paid) continue;
      if (filter === "online" && (!presenceAvailable || !isOnline)) continue;
      if (filter === "offline" && (!presenceAvailable || isOnline)) continue;
      accounts.push({
        id: user.id, name: displayName?.trim() || email.split("@")[0] || "Unnamed account", email,
        registeredAt: user.created_at ?? billing?.registered_at ?? null, accountStatus, plan,
        subscriptionStatus: paid ? "Active" : rawPlan === "free" ? "Free" : "Expired",
        startedAt: billing?.plan_started_at ?? billing?.registered_at ?? null, expiresAt: billing?.subscribed_until ?? null,
        lastSeen, presence: isOnline ? "online" : "offline",
      });
    }
    if (users.length < 1000) break;
  }
  accounts.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  return { total: accounts.length, accounts, checkedAt: new Date(now).toISOString(), presenceAvailable };
}

/**
 * Anonymous pulse for master admin:
 * - totalRegistered: everyone with a billing row (proxy for accounts using the app)
 * - total: paid / active subscribers
 * - online: presence within last 2 minutes
 * - dots: anonymous online/offline flags only (no names, emails, ids)
 */
export async function subscriberPulse() {
  const db = await admin();

  // Supabase Auth is authoritative for all registered accounts.
  const { data: authPage, error: authCountError } = await db.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (authCountError) throw authCountError;
  const registeredCount = Number((authPage as unknown as { total?: number } | null)?.total ?? 0);

  // Active paid subscribers
  const { data: subs, count: activeCount, error: subsError } = await db
    .from("user_billing")
    .select("user_id", { count: "exact" })
    .neq("plan", "free")
    .gt("subscribed_until", new Date().toISOString())
    .limit(5000);
  if (subsError) throw subsError;
  const subIds = ((subs ?? []) as { user_id: string }[]).map((r) => r.user_id);

  // Anyone online recently (registered base)
  const { data: allPres } = await db
    .from("user_presence")
    .select("user_id")
    .gte("last_seen", new Date(Date.now() - ONLINE_WINDOW_MS).toISOString())
    .limit(5000);
  const onlineSet = new Set(((allPres ?? []) as { user_id: string }[]).map((r) => r.user_id));

  const onlineAll = onlineSet.size;
  const registered = registeredCount;
  const offlineAll = Math.max(0, registered - onlineAll);
  const maxDots = 80;
  const dots: boolean[] = [
    ...Array(Math.min(onlineAll, maxDots)).fill(true),
    ...Array(Math.min(offlineAll, Math.max(0, maxDots - Math.min(onlineAll, maxDots)))).fill(false),
  ];
  return {
    totalRegistered: registered,
    total: activeCount ?? subIds.length,
    online: onlineAll,
    offline: offlineAll,
    onlineAll,
    dots,
  };
}


/** Admin-only live operational snapshot for one account. No private message content is returned. */
export async function accountOperationalTracker(userId: string) {
  const db = await admin();
  const [{ data: profiles, error: profileError }, { data: presence, error: presenceError }, { data: campaigns, error: campaignError }] = await Promise.all([
    db.from("gmail_profiles").select("id,account_email,slot,created_at,email_key").eq("user_id", userId).eq("connector_id", "google_mail").order("position", { ascending: true }),
    db.from("user_presence").select("last_seen,user_agent,platform").eq("user_id", userId).maybeSingle(),
    // This is a live operational snapshot, not a campaign history list.
    // Show only the most recently updated campaign so unrelated older campaigns
    // cannot be mixed into the current operation. Historical campaign records
    // and recipient ledgers remain untouched in the database.
    db.from("workspace_campaigns").select("id,subject,status,recipient_count,sent_count,last_mode,created_at,updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(1),
  ]);
  if (profileError) throw profileError;
  if (presenceError) throw presenceError;
  if (campaignError) throw campaignError;

  const profileRows = (profiles ?? []) as { id: string; account_email: string; slot: number; created_at: string; email_key: string }[];
  const profileKeys = [...new Set(profileRows.map((p) => p.email_key.toLowerCase()).filter(Boolean))];
  // Rolling Gmail usage is required for the tracker. Penalty metadata is
  // optional: some deployments do not have a gmail_account_penalties table.
  // Do not let an absent optional table take down the entire operational view.
  const usageResult = profileKeys.length
    ? await (db as any).rpc("get_gmail_identity_usage", { p_email_keys: profileKeys })
    : { data: [], error: null };
  if (usageResult.error) throw usageResult.error;

  let penaltyRows: any[] = [];
  if (profileKeys.length) {
    const { data, error } = await db
      .from("gmail_account_penalties")
      .select("email_key,flags_this_month,suspension_until,banned")
      .in("email_key", profileKeys);
    if (error) {
      const missingOptionalTable = error.code === "42P01" || error.code === "PGRST205";
      if (!missingOptionalTable) throw error;
      console.warn("[operational tracker] Optional gmail_account_penalties table is unavailable; showing Gmail usage without penalty metadata.");
    } else {
      penaltyRows = data ?? [];
    }
  }

  const usage = new Map(((usageResult.data ?? []) as any[]).map((row) => [String(row.email_key).toLowerCase(), row]));
  const penalties = new Map(penaltyRows.map((row) => [String(row.email_key).toLowerCase(), row]));
  const now = Date.now();
  const gmail = profileRows.map((profile) => {
    const key = profile.email_key.toLowerCase();
    const u = usage.get(key);
    const p = penalties.get(key);
    const exhaustedUntil = u?.exhausted_until ? new Date(u.exhausted_until) : null;
    const cooling = Boolean(exhaustedUntil && exhaustedUntil.getTime() > now);
    const suspended = Boolean(p?.banned || (p?.suspension_until && new Date(p.suspension_until).getTime() > now));
    return {
      id: profile.id,
      email: profile.account_email,
      slot: profile.slot,
      connectedAt: profile.created_at,
      sentRolling24h: Number(u?.sent_count ?? 0),
      dailyLimit: Number(u?.daily_limit ?? 0),
      status: suspended ? (p?.banned ? "Blocked by app penalty" : "Suspended") : cooling ? "Cooling down" : "Connected (token not live-tested)",
      // Never display an expired cooldown as though it is still in force.
      exhaustedUntil: cooling ? exhaustedUntil!.toISOString() : null,
      suspensionUntil: p?.suspension_until && new Date(p.suspension_until).getTime() > now ? p.suspension_until : null,
    };
  });

  const campaignRows = (campaigns ?? []) as any[];
  const recipientCounts = new Map<string, Record<string, number>>();
  for (const campaign of campaignRows) {
    const counts: Record<string, number> = {};
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db.from("workspace_campaign_recipients").select("status").eq("campaign_id", campaign.id).range(offset, offset + 499);
      if (error) throw error;
      const batch = (data ?? []) as { status: string }[];
      for (const row of batch) counts[row.status] = (counts[row.status] ?? 0) + 1;
      if (batch.length < 500) break;
    }
    recipientCounts.set(campaign.id, counts);
  }

  const trackedCampaigns = campaignRows.map((c) => {
    const counts = recipientCounts.get(c.id) ?? {};
    const total = Object.values(counts).reduce((a, n) => a + n, 0) || Number(c.recipient_count ?? 0);
    const sent = counts["sent"] ?? Number(c.sent_count ?? 0);
    const pending = counts["pending"] ?? 0;
    const sending = counts["sending"] ?? 0;
    const uncertain = counts["uncertain"] ?? 0;
    const status = String(c.status ?? "").toLowerCase();
    const isExecuting = sending > 0 || ["running", "active", "sending"].includes(status);
    const terminal = ["completed", "cancelled", "canceled", "failed"].includes(status);
    const isInProgress = !terminal && (isExecuting || pending > 0 || sending > 0 || uncertain > 0);
    return {
      id: c.id,
      subject: c.subject || "(No subject)",
      status: c.status,
      mode: c.last_mode,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      total,
      sent,
      pending,
      sending,
      failed: counts["failed"] ?? 0,
      skipped: counts["skipped"] ?? 0,
      uncertain,
      progressPercent: total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0,
      isExecuting,
      isInProgress,
    };
  });

  const userAgent = String(presence?.user_agent ?? "");
  const platform = String(presence?.platform ?? "");
  const lastSeen = presence?.last_seen ?? null;
  const presenceCurrent = Boolean(lastSeen && new Date(lastSeen).getTime() >= now - ONLINE_WINDOW_MS);
  const browser = presenceCurrent
    ? (/Edg\//i.test(userAgent) ? "Microsoft Edge" : /OPR\//i.test(userAgent) ? "Opera" : /CriOS|Chrome\//i.test(userAgent) ? "Google Chrome" : /FxiOS|Firefox\//i.test(userAgent) ? "Mozilla Firefox" : /Safari\//i.test(userAgent) ? "Safari" : "Unknown browser")
    : null;
  const device = presenceCurrent
    ? (/iPhone/i.test(userAgent) ? "iPhone" : /iPad/i.test(userAgent) ? "iPad" : /Android/i.test(userAgent) ? "Android device" : /Windows/i.test(userAgent) ? "Windows PC" : /Macintosh|MacIntel/i.test(userAgent) ? "Mac or iPad" : /Linux/i.test(userAgent) ? "Linux device" : platform || "Unknown device")
    : null;

  return {
    checkedAt: new Date(now).toISOString(),
    lastSeen,
    presenceCurrent,
    browser,
    device,
    gmail,
    campaigns: trackedCampaigns,
    campaignExecuting: trackedCampaigns.some((c) => c.isExecuting),
    campaignInProgress: trackedCampaigns.some((c) => c.isInProgress),
  };
}
