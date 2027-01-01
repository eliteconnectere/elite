// Elite Connectere Railway Background Worker.
//
// Runs continuously (`bun run worker` / `npm run worker`). The browser only
// starts, pauses, resumes, cancels and monitors campaigns; delivery happens here.
// Uses ONLY the canonical ledger tables workspace_campaigns and
// workspace_campaign_recipients. Never logs secrets, tokens, email bodies or
// recipient lists.
import { decryptConnectionKey } from "@/server/connectionKeyCrypto";
import { inspectGmailMailbox, verifyGmailSmtpLogin } from "@/worker/inboxCleanupMail";
import {
  campaignAllowsSending,
  claimRecipients,
  deliverGroup,
  deliverSingle,
  gmailQuotaGate,
  loadDeliveryDeps,
  loadOwnerContext,
  MAX_GROUP_RECIPIENTS,
  pauseCampaign,
  quarantineExpiredClaims,
  readCampaignStatus,
  refreshCounts,
  type DeliveryDeps,
  type DeliveryOutcome,
  type OwnerContext,
  type WorkerCampaign,
} from "@/server/workspaceDelivery.server";

const POLL_MS = 4_000;
const HEARTBEAT_MS = 15_000;
const OWNER_CACHE_MS = 60_000;
const MAX_CONCURRENT_CAMPAIGNS = 10;
const SHUTDOWN_GRACE_MS = 25_000;

const REQUIRED_ENV: Array<string | string[]> = [
  "SUPABASE_URL",
  ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GMAIL_TOKEN_SECRET",
];

export function missingEnv(env: Record<string, string | undefined> = process.env): string[] {
  const missing: string[] = [];
  for (const entry of REQUIRED_ENV) {
    const names = Array.isArray(entry) ? entry : [entry];
    if (!names.some((name) => Boolean(env[name]?.trim()))) missing.push(names.join(" or "));
  }
  return missing;
}

function log(level: "info" | "warn" | "error", message: string, fields: Record<string, unknown> = {}) {
  // Structured, secret-free logs only: ids, counts and states.
  const line = JSON.stringify({ at: new Date().toISOString(), level, message, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

const CAMPAIGN_COLUMNS =
  "id,user_id,status,last_mode,subject,body,delay_seconds,group_visibility,permanent_send_protection,preferred_profile_id,started_at";

type OwnerGate = { allowed: boolean; reason: string | null; owner: OwnerContext | null; checkedAt: number };

class Worker {
  private stopping = false;
  private inFlight = new Map<string, Promise<void>>();
  private nextRunAt = new Map<string, number>();
  private lastDelaySeconds = new Map<string, number>();
  private lastDeliveryStartedAt = new Map<string, number>();
  private seen = new Set<string>();
  private started = new Set<string>();
  private ownerGate = new Map<string, OwnerGate>();
  private lastHeartbeat = new Map<string, number>();
  private lastRecoverable = new Map<string, number>();
  private scheduledWaitingNotified = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextInboxCleanupAt = 0;

  constructor(private deps: DeliveryDeps) {}

  private get db() { return this.deps.db; }

  async event(userId: string, campaignId: string | null, eventType: string, message: string, _metadata: Record<string, unknown> = {}) {
    const liveStatus = eventType === "recoverable_error" ? "waiting"
      : eventType.includes("paused") ? "paused"
      : eventType.includes("cancelled") ? "stopped"
      : eventType.includes("completed") ? "completed"
      : eventType === "worker_disabled" || eventType === "scheduled_waiting_worker" ? "disabled"
      : eventType === "worker_enabled" || eventType === "worker_restarted" ? "online"
      : eventType === "campaign_started" || eventType === "scheduled_campaign_started" || eventType === "batch_completed" ? "sending"
      : eventType === "batch_claimed" || eventType === "campaign_detected" ? "preparing"
      : "online";
    try {
      const patch: Record<string, unknown> = {
        live_status: liveStatus,
        live_message: message.slice(0, 300),
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (campaignId) patch["active_campaign_id"] = campaignId;
      await this.db.from("workspace_worker_settings").update(patch).eq("user_id", userId);
      const allowedKeys = new Set(["sent", "total", "count", "uncertain", "outcome", "reason", "visibility", "scheduledAt", "recipientCount"]);
      const safeMetadata = Object.fromEntries(Object.entries(_metadata).filter(([key, value]) =>
        allowedKeys.has(key) && (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null)
      ));
      if (eventType !== "worker_heartbeat") {
        const { error: eventError } = await this.db.from("workspace_worker_events").insert({
          user_id: userId,
          campaign_id: campaignId,
          event_type: eventType,
          message: message.slice(0, 300),
          metadata: safeMetadata,
        });
        if (eventError) log("warn", "could not persist worker event", { eventType, code: eventError.code ?? null });
      }
    } catch {
      log("warn", "could not update live worker status", { eventType });
    }
  }

  private async recoverable(userId: string, campaignId: string | null, message: string, metadata: Record<string, unknown> = {}) {
    const key = `${campaignId ?? userId}:${message}`;
    const last = this.lastRecoverable.get(key) ?? 0;
    if (Date.now() - last < 5 * 60_000) return;
    this.lastRecoverable.set(key, Date.now());
    await this.event(userId, campaignId, "recoverable_error", message, metadata);
  }

  async boot() {
    const { data, error } = await this.db.from("workspace_worker_settings").select("user_id").eq("enabled", true).limit(1000);
    if (error) { log("warn", "could not read worker settings on boot", { code: error.code ?? null }); return; }
    for (const row of data ?? []) {
      await this.event(row.user_id, null, "worker_restarted", "Background Worker started and is watching for running campaigns.");
      this.lastHeartbeat.set(row.user_id, Date.now());
    }
    log("info", "worker booted", { enabledOwners: (data ?? []).length });
  }

  private async heartbeats() {
    const { data, error } = await this.db.from("workspace_worker_settings").select("user_id").eq("enabled", true).limit(1000);
    if (error) return;
    const now = Date.now();
    for (const row of data ?? []) {
      const last = this.lastHeartbeat.get(row.user_id) ?? 0;
      if (now - last < HEARTBEAT_MS) continue;
      this.lastHeartbeat.set(row.user_id, now);
      await this.db.from("workspace_worker_settings")
        .update({ last_seen_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() })
        .eq("user_id", row.user_id);
    }
  }

  /** Paid-plan entitlement + owner toggle, re-verified server-side every minute. */
  private async gate(userId: string, forceRefresh = false): Promise<OwnerGate> {
    const cached = this.ownerGate.get(userId);
    if (!forceRefresh && cached && Date.now() - cached.checkedAt < OWNER_CACHE_MS) return cached;
    let gate: OwnerGate;
    try {
      const { data: setting, error } = await this.db.from("workspace_worker_settings").select("enabled").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      const owner = await loadOwnerContext(this.db, userId);
      if (owner.ent.backgroundWorker !== true) {
        gate = { allowed: false, reason: "Background Worker is not included in the current plan.", owner, checkedAt: Date.now() };
      } else if (setting?.enabled !== true) {
        gate = { allowed: false, reason: "Background Worker is turned off.", owner, checkedAt: Date.now() };
      } else {
        gate = { allowed: true, reason: null, owner, checkedAt: Date.now() };
      }
    } catch {
      // Unverifiable entitlement never grants sending; try again shortly.
      gate = { allowed: false, reason: null, owner: null, checkedAt: Date.now() - OWNER_CACHE_MS + 10_000 };
    }
    this.ownerGate.set(userId, gate);
    return gate;
  }

  private async noticeStopped() {
    // Campaigns we were running that are no longer 'running': record why.
    const ids = [...this.seen].filter((id) => !this.inFlight.has(id));
    if (!ids.length) return;
    const { data, error } = await this.db.from("workspace_campaigns").select("id,user_id,status,sent_count,recipient_count").in("id", ids);
    if (error) return;
    for (const row of data ?? []) {
      if (row.status === "running") continue;
      this.seen.delete(row.id);
      this.started.delete(row.id);
      this.nextRunAt.delete(row.id);
      this.lastDelaySeconds.delete(row.id);
      this.lastDeliveryStartedAt.delete(row.id);
      const meta = { sent: row.sent_count, total: row.recipient_count };
      if (row.status === "completed") await this.event(row.user_id, row.id, "campaign_completed", "Campaign completed.", meta);
      else if (row.status === "cancelled") await this.event(row.user_id, row.id, "campaign_cancelled", "Campaign cancelled. No further emails will be sent.", meta);
      else await this.event(row.user_id, row.id, "campaign_paused", "Campaign paused. Unsent recipients are kept.", meta);
    }
  }

  /**
   * Promote due schedules by changing the SAME canonical campaign row from
   * scheduled to running. The conditional update is the cross-replica claim:
   * only one worker can win while status is still scheduled.
   */
  private async promoteDueScheduledCampaigns() {
    const now = new Date().toISOString();
    const { data: dueRows, error } = await this.db.from("workspace_campaigns")
      .select("id,user_id,subject,recipient_count,scheduled_at")
      .eq("status", "scheduled")
      .lte("scheduled_at", now)
      .is("started_at", null)
      .order("scheduled_at", { ascending: true })
      .limit(100);
    if (error) {
      log("warn", "could not poll due scheduled campaigns", { code: error.code ?? null });
      return;
    }
    for (const campaign of dueRows ?? []) {
      if (this.stopping) break;
      // A scheduled start must observe the owner's latest toggle immediately;
      // the normal one-minute entitlement cache must never start a due campaign
      // after the owner has turned Background Worker off.
      const gate = await this.gate(campaign.user_id, true);
      if (!gate.allowed || !gate.owner) {
        if (gate.reason && !this.scheduledWaitingNotified.has(campaign.id)) {
          this.scheduledWaitingNotified.add(campaign.id);
          await this.event(
            campaign.user_id,
            campaign.id,
            "scheduled_waiting_worker",
            "The scheduled time has arrived, but Background Worker is off or unavailable. No emails were sent; this campaign remains scheduled.",
            { scheduledAt: campaign.scheduled_at, recipientCount: Number(campaign.recipient_count ?? 0), reason: gate.reason },
          );
        }
        continue;
      }
      this.scheduledWaitingNotified.delete(campaign.id);
      const { data: claimed, error: claimError } = await this.db.rpc("claim_due_workspace_campaign", {
        p_campaign_id: campaign.id,
      });
      if (claimError) {
        log("warn", "could not claim due scheduled campaign", { campaignId: campaign.id, code: claimError.code ?? null });
        continue;
      }
      // The database function checks the live owner toggle in the same
      // transaction as the scheduled -> running transition. If the owner
      // turned the worker off after the entitlement check, this returns null.
      if (!claimed) continue;
      // The schedule promotion itself is the campaign-start notification.
      // Mark it as announced so the first delivery step does not send a duplicate.
      this.seen.add(campaign.id);
      this.started.add(campaign.id);
      await this.event(
        campaign.user_id,
        campaign.id,
        "scheduled_campaign_started",
        "The scheduled campaign has reached its start time. Background Worker is now starting delivery.",
        { scheduledAt: campaign.scheduled_at, recipientCount: Number(campaign.recipient_count ?? 0) },
      );
      log("info", "scheduled campaign promoted to running", { campaignId: campaign.id });
    }
  }

  /** Read-only mailbox monitoring. No messages are sent, moved, deleted or marked read. */
  private async runInboxCleanupChecks() {
    const { data: rows, error } = await (this.db as any).from("inbox_cleanup_profiles")
      .select("user_id,gmail_profile_id,app_password_ciphertext,active_days,start_hour,end_hour,timezone,daily_start,daily_increase,daily_maximum,checks_today,checks_date,created_at")
      .eq("enabled", true).not("app_password_ciphertext", "is", null).limit(300);
    if (error) { log("warn", "could not load Inbox Cleanup profiles", { code: error.code ?? null }); return; }
    for (const row of rows ?? []) {
      if (this.stopping) break;
      const workerGate = await this.gate(row.user_id);
      if (!workerGate.allowed) continue;
      try {
        const zone = typeof row.timezone === "string" ? row.timezone : "UTC";
        const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", hour: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
        const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
        const day = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[part("weekday")];
        const hour = Number(part("hour"));
        const dateKey = part("year") + "-" + part("month") + "-" + part("day");
        const activeDays = Array.isArray(row.active_days) ? row.active_days.map(Number) : [1,2,3,4,5];
        if (!activeDays.includes(day) || hour < Number(row.start_hour ?? 9) || hour >= Number(row.end_hour ?? 17)) continue;
        const daysElapsed = Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 86_400_000));
        const dailyLimit = Math.min(Number(row.daily_maximum ?? 25), Number(row.daily_start ?? 3) + daysElapsed * Number(row.daily_increase ?? 2));
        const checksToday = row.checks_date === dateKey ? Number(row.checks_today ?? 0) : 0;
        if (checksToday >= dailyLimit) continue;
        const { data: profile, error: profileError } = await this.db.from("gmail_profiles").select("account_email").eq("id", row.gmail_profile_id).eq("user_id", row.user_id).maybeSingle();
        if (profileError || !profile?.account_email) throw new Error("Gmail profile lookup failed.");
        const password = decryptConnectionKey(row.app_password_ciphertext);
        await verifyGmailSmtpLogin(profile.account_email, password);
        const mailbox = await inspectGmailMailbox(profile.account_email, password);
        const nextCount = checksToday + 1;
        const { error: saveError } = await this.db.from("inbox_cleanup_profiles").update({ connection_status: "connected", last_checked_at: new Date().toISOString(), last_error: null, checks_today: nextCount, checks_date: dateKey, updated_at: new Date().toISOString() }).eq("user_id", row.user_id).eq("gmail_profile_id", row.gmail_profile_id);
        if (saveError) throw saveError;
        const folders = mailbox.folders.map((folder) => ({ folder: folder.folder, messages: folder.messages, unseen: folder.unseen }));
        await this.db.from("workspace_worker_events").insert({ user_id: row.user_id, campaign_id: null, event_type: "inbox_cleanup_check", message: "Inbox Cleanup completed a read-only Gmail mailbox check. No messages were changed.", metadata: { folders, checkNumber: nextCount, dailyLimit } });
      } catch (error) {
        const safeMessage = error instanceof Error && /timed out/i.test(error.message) ? "Mailbox server connection timed out." : "Gmail IMAP or SMTP authentication failed. Check the App Password and Gmail security settings.";
        await this.db.from("inbox_cleanup_profiles").update({ connection_status: "error", last_checked_at: new Date().toISOString(), last_error: safeMessage, updated_at: new Date().toISOString() }).eq("user_id", row.user_id).eq("gmail_profile_id", row.gmail_profile_id);
        await this.db.from("workspace_worker_events").insert({ user_id: row.user_id, campaign_id: null, event_type: "inbox_cleanup_error", message: safeMessage, metadata: {} });
        log("warn", "Inbox Cleanup mailbox check failed", { profileId: row.gmail_profile_id });
      }
    }
  }

  async tick() {
    if (this.stopping) return;
    try {
      await this.noticeStopped();
      await this.heartbeats();
      if (Date.now() >= this.nextInboxCleanupAt) {
        this.nextInboxCleanupAt = Date.now() + 5 * 60_000;
        await this.runInboxCleanupChecks();
      }
      await this.promoteDueScheduledCampaigns();
      const { data, error } = await this.db.from("workspace_campaigns").select(CAMPAIGN_COLUMNS)
        .eq("status", "running").not("started_at", "is", null).order("updated_at", { ascending: true }).limit(100);
      if (error) { log("warn", "could not poll running campaigns", { code: error.code ?? null }); return; }
      const now = Date.now();
      for (const campaign of (data ?? []) as WorkerCampaign[]) {
        if (this.stopping) break;
        if (this.inFlight.size >= MAX_CONCURRENT_CAMPAIGNS) break;
        const configuredDelay = Math.max(3, Math.min(8, Number(campaign.delay_seconds) || 3));
        const previousDelay = this.lastDelaySeconds.get(campaign.id);
        if (previousDelay !== undefined && previousDelay !== configuredDelay) {
          // Recalculate only a normal pacing deadline. Never shorten a separate
          // quota/rate-limit recovery wait just because the user changed pace.
          const lastStartedAt = this.lastDeliveryStartedAt.get(campaign.id);
          const scheduledAt = this.nextRunAt.get(campaign.id);
          if (lastStartedAt !== undefined && scheduledAt !== undefined) {
            const previousPaceDeadline = lastStartedAt + previousDelay * 1000;
            if (Math.abs(scheduledAt - previousPaceDeadline) < 1000) {
              this.nextRunAt.set(campaign.id, Math.max(now, lastStartedAt + configuredDelay * 1000));
            }
          }
        }
        this.lastDelaySeconds.set(campaign.id, configuredDelay);
        if (this.inFlight.has(campaign.id)) continue;
        if ((this.nextRunAt.get(campaign.id) ?? 0) > now) continue;
        const run = this.step(campaign)
          .catch(async (err: unknown) => {
            log("error", "campaign step failed", { campaignId: campaign.id, error: err instanceof Error ? err.name : "unknown" });
            this.nextRunAt.set(campaign.id, Date.now() + 30_000);
            await this.recoverable(campaign.user_id, campaign.id, "A temporary worker error occurred. The worker will retry safely; no recipient was sent twice.");
          })
          .finally(() => { this.inFlight.delete(campaign.id); this.scheduleLoop(this.nextPollDelay()); });
        this.inFlight.set(campaign.id, run);
      }
    } catch (err) {
      log("error", "tick failed", { error: err instanceof Error ? err.name : "unknown" });
    }
  }

  /** One unit of work for one campaign: one Elite recipient or one group message. */
  private async step(campaign: WorkerCampaign) {
    const db = this.db;
    if (!this.seen.has(campaign.id)) {
      this.seen.add(campaign.id);
      await this.event(campaign.user_id, campaign.id, "campaign_detected", `Running ${campaign.last_mode === "group" ? "Multi-Recipient" : "Elite Engine"} campaign detected.`);
    }

    const gate = await this.gate(campaign.user_id);
    if (!gate.allowed || !gate.owner) {
      if (gate.reason) {
        await pauseCampaign(db, campaign.id, gate.reason);
        log("info", "campaign paused by gate", { campaignId: campaign.id });
      } else {
        this.nextRunAt.set(campaign.id, Date.now() + 10_000);
      }
      return;
    }

    const quota = await gmailQuotaGate(db);
    if (quota.status !== "active") {
      const resumeAt = quota.resumeAt ? new Date(quota.resumeAt).getTime() : Date.now() + 5 * 60_000;
      this.nextRunAt.set(campaign.id, Math.max(Date.now() + 15_000, resumeAt));
      await this.recoverable(campaign.user_id, campaign.id, quota.status === "daily_limit"
        ? "Waiting for Google's daily Gmail API quota to reset. Unsent recipients are safe."
        : "Waiting for Google's Gmail API rate limit to cool down.");
      return;
    }

    const expired = await quarantineExpiredClaims(db, campaign.id);
    if (expired > 0) await this.event(campaign.user_id, campaign.id, "recoverable_error", "Some deliveries lost their lease and were held for review. They will not be resent automatically.", { uncertain: expired });

    // Re-check right before claiming: browser Pause/Cancel stops new sends here.
    if (this.stopping || !campaignAllowsSending(await readCampaignStatus(db, campaign.id))) return;

    const isGroup = campaign.last_mode === "group";
    const claimed = await claimRecipients(db, campaign.id, isGroup ? MAX_GROUP_RECIPIENTS : 1);
    if (!claimed.length) {
      await refreshCounts(db, campaign.id);
      this.nextRunAt.set(campaign.id, Date.now() + POLL_MS);
      return;
    }
    if (!this.started.has(campaign.id)) {
      this.started.add(campaign.id);
      await this.event(campaign.user_id, campaign.id, "campaign_started", "Background Worker started sending this campaign.");
    }
    if (isGroup) await this.event(campaign.user_id, campaign.id, "batch_claimed", `Claimed ${claimed.length} recipients for one Multi-Recipient message.`, { count: claimed.length, visibility: campaign.group_visibility });

    // Last check after claiming and before Gmail: if paused meanwhile, release.
    if (this.stopping || !campaignAllowsSending(await readCampaignStatus(db, campaign.id))) {
      const { releaseToPending } = await import("@/server/workspaceDelivery.server");
      await releaseToPending(db, claimed);
      await refreshCounts(db, campaign.id);
      return;
    }

    // Match the browser engine's wall-clock cadence: the next send is due
    // delaySeconds after THIS Gmail request starts, not after its response and
    // all subsequent database bookkeeping have completed.
    const deliveryStartedAt = Date.now();
    this.lastDeliveryStartedAt.set(campaign.id, deliveryStartedAt);
    const initialDelay = Math.max(3, Math.min(8, Number(campaign.delay_seconds) || 3));
    this.nextRunAt.set(campaign.id, deliveryStartedAt + initialDelay * 1000);
    this.scheduleLoop(this.nextPollDelay());

    let outcome: DeliveryOutcome;
    if (isGroup) {
      outcome = await deliverGroup(this.deps, gate.owner, campaign, claimed);
    } else {
      const [row, ...extra] = claimed;
      if (extra.length) {
        const { releaseToPending } = await import("@/server/workspaceDelivery.server");
        await releaseToPending(db, extra);
      }
      outcome = await deliverSingle(this.deps, gate.owner, campaign, row!);
    }
    const counts = await refreshCounts(db, campaign.id);

    if (isGroup) {
      await this.event(campaign.user_id, campaign.id, "batch_completed", describeOutcome(outcome), { outcome: outcome.kind, count: outcome.count });
    }
    if (outcome.kind === "released") {
      if (outcome.pause) {
        await pauseCampaign(db, campaign.id, outcome.pause);
      } else {
        await this.recoverable(campaign.user_id, campaign.id, describeOutcome(outcome), { reason: outcome.reason });
      }
      this.nextRunAt.set(campaign.id, Date.now() + outcome.retryAfterMs);
      return;
    }
    if (outcome.kind === "uncertain") {
      await this.event(campaign.user_id, campaign.id, "recoverable_error", "Gmail did not confirm a delivery. Affected recipients are held for review and will not be resent automatically.", { uncertain: outcome.count });
    }
    if (counts?.status && counts.status !== "running") return; // noticeStopped records the final event
    // Read pacing again after delivery: the browser may have changed the
    // interval while this send was in flight. The next wait uses the latest
    // persisted campaign value, not the stale row captured at tick start.
    const { data: latestPace } = await db.from("workspace_campaigns")
      .select("delay_seconds,status").eq("id", campaign.id).maybeSingle();
    const liveDelay = Math.max(3, Math.min(8, Number(latestPace?.delay_seconds) || 3));
    this.lastDelaySeconds.set(campaign.id, liveDelay);
    const delayMs = liveDelay * 1000;
    // Same rule as the browser: start-to-start wall-clock interval. Gmail API
    // latency counts toward the selected delay instead of being added to it.
    this.nextRunAt.set(campaign.id, deliveryStartedAt + delayMs);
    this.scheduleLoop(this.nextPollDelay());
  }

  private nextPollDelay() {
    const now = Date.now();
    const dueAt = [...this.nextRunAt.values()].reduce((earliest, value) => Math.min(earliest, value), Infinity);
    if (!Number.isFinite(dueAt)) return POLL_MS;
    const untilDue = dueAt - now;
    // If a delivery is still in flight after its next-start deadline, briefly
    // recheck until it settles; the in-flight guard prevents overlapping sends.
    if (this.inFlight.size > 0 && untilDue <= 0) return 100;
    return Math.max(25, Math.min(POLL_MS, untilDue));
  }

  private scheduleLoop(waitMs: number) {
    if (this.stopping) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      this.timer = null;
      await this.tick();
      this.scheduleLoop(this.nextPollDelay());
    }, Math.max(25, waitMs));
  }

  start() {
    this.scheduleLoop(0);
  }

  async stop(signal: string) {
    if (this.stopping) return;
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
    log("info", "worker stopping", { signal, inFlight: this.inFlight.size });
    const all = Promise.allSettled([...this.inFlight.values()]);
    await Promise.race([all, new Promise((resolve) => setTimeout(resolve, SHUTDOWN_GRACE_MS))]);
    log("info", "worker stopped");
  }
}

function describeOutcome(outcome: DeliveryOutcome): string {
  switch (outcome.kind) {
    case "sent": return `Gmail confirmed delivery to ${outcome.count} recipient${outcome.count === 1 ? "" : "s"}.`;
    case "skipped": return `Skipped ${outcome.count} duplicate recipient${outcome.count === 1 ? "" : "s"} (already delivered).`;
    case "uncertain": return `Gmail did not confirm ${outcome.count} deliver${outcome.count === 1 ? "y" : "ies"}; held for review.`;
    case "failed": return `Gmail rejected ${outcome.count} recipient${outcome.count === 1 ? "" : "s"}.`;
    case "released": {
      const map: Record<string, string> = {
        no_profile_capacity: "All connected Gmail profiles are at their limit. Waiting for capacity.",
        profile_rate_limited: "A Gmail profile was rate-limited; rotating to another profile.",
        profile_daily_limit: "A Gmail profile reached its daily limit; rotating to another profile.",
        project_rate_limited: "Google rate-limited the Gmail API; waiting before retrying.",
        project_daily_quota: "Google's daily Gmail API quota was reached; waiting for reset.",
        reconnect: "A Gmail profile needs to be reconnected; trying other profiles.",
        duplicate_check_unavailable: "Duplicate protection could not be verified; nothing was sent. Retrying shortly.",
        duplicate_claim_failed: "Duplicate protection could not be recorded; nothing was sent. Retrying shortly.",
      };
      return outcome.pause ?? map[outcome.reason] ?? "Nothing was sent; retrying shortly.";
    }
  }
}

async function main() {
  const missing = missingEnv();
  if (missing.length) {
    // Names only; values are never printed.
    log("error", "missing required environment variables", { missing });
    process.exit(1);
  }
  const deps = await loadDeliveryDeps();
  const worker = new Worker(deps);
  let exiting = false;
  const shutdown = (signal: string) => {
    if (exiting) return;
    exiting = true;
    void worker.stop(signal).then(() => process.exit(0));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => log("error", "unhandled rejection", { error: reason instanceof Error ? reason.name : "unknown" }));
  await worker.boot();
  worker.start();
}

const isEntry = (() => {
  try { return Boolean(process.argv[1] && /worker[\\/]index\.(t|j)s$/.test(process.argv[1])); } catch { return false; }
})();
if (isEntry) void main();
