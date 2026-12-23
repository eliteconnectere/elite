import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type BackgroundWorkerStatus = {
  /** Paid-plan / Company entitlement, resolved on the server. */
  allowed: boolean;
  /** Owner toggle; always false when not allowed. */
  enabled: boolean;
  plan: string;
  /** Live heartbeat written to one settings row; not an append-only activity log. */
  lastSeenAt: string | null;
  liveStatus: string;
  liveMessage: string | null;
  runningCampaigns: number;
  activeCampaign: { id: string; status: string; subject: string | null; recipientCount: number; sentCount: number; delaySeconds: number; updatedAt: string | null } | null;
  scheduledCampaigns: Array<{ id: string; subject: string | null; scheduledAt: string; recipientCount: number; sentCount: number; delaySeconds: number }>;
};

function emailOf(context: { claims?: unknown }) {
  return (context.claims as { email?: string } | undefined)?.email;
}

export const getBackgroundWorkerStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => ({}))
  .handler(async ({ context }): Promise<BackgroundWorkerStatus> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadWorkerAccess } = await import("@/server/workerAccess.server");
    const db = supabaseAdmin as any;
    const access = await loadWorkerAccess(context.userId, emailOf(context));
    const [{ data: settings, error: settingsError }, { count, error: runningError }, { data: activeRows, error: activeError }, { data: scheduledRows, error: scheduledError }] = await Promise.all([
      db.from("workspace_worker_settings").select("last_seen_at,live_status,live_message")
        .eq("user_id", context.userId).maybeSingle(),
      db.from("workspace_campaigns").select("id", { count: "exact", head: true })
        .eq("user_id", context.userId).eq("status", "running").not("started_at", "is", null),
      db.from("workspace_campaigns").select("id,status,subject,recipient_count,sent_count,delay_seconds,updated_at")
        .eq("user_id", context.userId).in("status", ["running", "paused"]).not("started_at", "is", null)
        .order("updated_at", { ascending: false }).limit(1),
      db.from("workspace_campaigns").select("id,subject,scheduled_at,recipient_count,sent_count,delay_seconds")
        .eq("user_id", context.userId).eq("status", "scheduled").not("scheduled_at", "is", null)
        .order("scheduled_at", { ascending: true }).limit(100),
    ]);
    if (settingsError) throw settingsError;
    if (runningError) throw runningError;
    if (activeError) throw activeError;
    if (scheduledError) throw scheduledError;
    const active = activeRows?.[0] ?? null;
    return {
      allowed: access.allowed,
      enabled: access.enabled,
      plan: access.ent.plan,
      lastSeenAt: settings?.last_seen_at ?? null,
      liveStatus: String(settings?.live_status ?? (access.enabled ? "starting" : "disabled")),
      liveMessage: settings?.live_message ?? null,
      runningCampaigns: count ?? 0,
      activeCampaign: active ? {
        id: String(active.id), status: String(active.status), subject: active.subject ?? null,
        recipientCount: Number(active.recipient_count ?? 0), sentCount: Number(active.sent_count ?? 0),
        delaySeconds: Math.max(3, Math.min(8, Number(active.delay_seconds ?? 3))), updatedAt: active.updated_at ?? null,
      } : null,
      scheduledCampaigns: (scheduledRows ?? []).map((row: any) => ({
        id: String(row.id), subject: row.subject ?? null, scheduledAt: String(row.scheduled_at),
        recipientCount: Number(row.recipient_count ?? 0), sentCount: Number(row.sent_count ?? 0),
        delaySeconds: Math.max(3, Math.min(8, Number(row.delay_seconds ?? 3))),
      })),
    };
  });

/** Durable worker event inbox for the signed-in owner. */
export const getBackgroundWorkerEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { limit?: number } = {}) => ({
    limit: Math.max(1, Math.min(100, Math.floor(Number(input?.limit ?? 50) || 50))),
  }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: events, error } = await (supabaseAdmin as any).from("workspace_worker_events")
      .select("id,campaign_id,event_type,message,metadata,created_at")
      .eq("user_id", context.userId).neq("event_type", "worker_heartbeat").order("created_at", { ascending: false }).limit(data.limit);
    if (error) throw new Error("Background Worker notifications could not be loaded.");
    return { events: events ?? [] };
  });

export const setBackgroundWorkerEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { enabled: boolean }) => {
    if (typeof input?.enabled !== "boolean") throw new Error("enabled must be true or false.");
    return { enabled: input.enabled };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadWorkerAccess, assertBackgroundWorkerAllowed } = await import("@/server/workerAccess.server");
    const db = supabaseAdmin as any;
    const access = await loadWorkerAccess(context.userId, emailOf(context));
    if (data.enabled) assertBackgroundWorkerAllowed(access.ent);
    const now = new Date().toISOString();
    const { error } = await db.from("workspace_worker_settings")
      .upsert({
        user_id: context.userId, enabled: data.enabled, updated_at: now,
        live_status: data.enabled ? "starting" : "disabled",
        live_message: data.enabled ? "Background Worker is starting and waiting for a campaign." : "Background Worker is turned off.",
        last_seen_at: now,
      }, { onConflict: "user_id" });
    if (error) throw error;
    let paused = 0;
    if (!data.enabled) {
      // Safely stop worker-driven delivery: running worker campaigns become
      // paused. The worker re-checks status before every send and claim.
      const { data: rows, error: pauseError } = await db.from("workspace_campaigns")
        .update({ status: "paused", paused_at: now, last_error: "Background Worker was turned off.", updated_at: now })
        .eq("user_id", context.userId).eq("status", "running").not("started_at", "is", null).select("id");
      if (pauseError) throw pauseError;
      paused = (rows ?? []).length;
    }
    const liveMessage = data.enabled
      ? "Background Worker is online and waiting for a campaign."
      : paused ? `Background Worker is off. ${paused} running campaign${paused === 1 ? " was" : "s were"} paused safely.` : "Background Worker is turned off.";
    await db.from("workspace_worker_settings").update({
      live_status: data.enabled ? "online" : "disabled",
      live_message: liveMessage,
      last_seen_at: now,
      updated_at: now,
    }).eq("user_id", context.userId);
    await db.from("workspace_worker_events").insert({
      user_id: context.userId,
      campaign_id: null,
      event_type: data.enabled ? "worker_enabled" : "worker_disabled",
      message: data.enabled
        ? "Background Worker was turned on and is waiting for scheduled or running campaigns."
        : liveMessage,
      metadata: { pausedCampaigns: paused },
      created_at: now,
    });
    return { ok: true as const, enabled: data.enabled, paused };
  });
