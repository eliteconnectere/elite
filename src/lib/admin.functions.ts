import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function emailOf(claims: unknown) {
  return (claims as { email?: string } | undefined)?.email;
}

async function assertAdmin(userId: string, claims: unknown) {
  const { isCompanyAdmin } = await import("@/server/admin.server");
  if (!(await isCompanyAdmin(userId, emailOf(claims)))) throw new Error("Forbidden");
}

export const adminListSubmissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId, context.claims);
    const { listAllSubmissions, releaseDueDecisions } = await import("@/server/admin.server");
    await releaseDueDecisions();
    const rows = await listAllSubmissions();
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      status: r.status,
      final_decision: r.final_decision,
      decision_reason: r.decision_reason,
      release_at: r.release_at,
      created_at: r.created_at,
      body: r.body,
    }));
  });

export const adminDecide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; decision: "approved" | "declined"; reason?: string }) => {
    if (typeof d?.id !== "string" || !["approved", "declined"].includes(d.decision)) {
      throw new Error("Invalid input");
    }
    return { id: d.id, decision: d.decision, reason: String(d.reason ?? "").slice(0, 2000) };
  })
  .handler(async ({ context, data }) => {
    await assertAdmin(context.userId, context.claims);
    const { decideSubmission } = await import("@/server/admin.server");
    return decideSubmission(data.id, data.decision, data.reason);
  });

export const adminPulse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId, context.claims);
    const { subscriberPulse } = await import("@/server/admin.server");
    return subscriberPulse();
  });

export const adminListAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { filter: "registered" | "paid" | "online" | "offline" }) => {
    if (!["registered", "paid", "online", "offline"].includes(d?.filter)) throw new Error("Invalid account filter");
    return { filter: d.filter };
  })
  .handler(async ({ context, data }) => {
    await assertAdmin(context.userId, context.claims);
    const { listAccountDirectory } = await import("@/server/admin.server");
    try {
      return await listAccountDirectory(data.filter);
    } catch (error) {
      console.error("[admin account directory] Failed to load account details:", error);
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not load account details: ${detail}`);
    }
  });

export const adminListActiveSubscribers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId, context.claims);
    const { listActiveSubscribers } = await import("@/server/admin.server");
    return listActiveSubscribers();
  });

export const adminApiProtection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isCompanyOwner } = await import("@/server/company-team.server");
    if (!(await isCompanyOwner(emailOf(context.claims)))) throw new Error("Only the Company owner can view API protection.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: pause, error: pauseError } = await db.from("gmail_project_quota_state")
      .select("status,reason,resume_at,updated_at").eq("project_key", "gmail_api").maybeSingle();
    if (pauseError) throw new Error("Google Gmail API status is temporarily unavailable.");
    return {
      pause: pause ?? { status: "active", reason: null, resume_at: null, updated_at: null },
      reservationGate: "disabled" as const,
    };
  });

export const submitToAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { type: string; body: string }) => ({
    type: String(d?.type ?? "appeal"),
    body: String(d?.body ?? "").slice(0, 4000),
  }))
  .handler(async ({ context, data }) => {
    const { createSubmission } = await import("@/server/admin.server");
    return createSubmission(context.userId, data.type, data.body);
  });

export const mySubmissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listMySubmissions } = await import("@/server/admin.server");
    return listMySubmissions(context.userId);
  });

export const presencePing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userAgent?: string; platform?: string }) => ({
    userAgent: String(d?.userAgent ?? "").slice(0, 1000),
    platform: String(d?.platform ?? "").slice(0, 120),
  }))
  .handler(async ({ context, data }) => {
    const { heartbeat, isCompanyAdmin } = await import("@/server/admin.server");
    const { isCompanyOwner } = await import("@/server/company-team.server");
    await heartbeat(context.userId, data);
    return {
      admin: await isCompanyAdmin(context.userId, emailOf(context.claims)),
      owner: await isCompanyOwner(emailOf(context.claims)),
    };
  });

export const adminAccountOperationalTracker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => {
    const userId = String(d?.userId ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("Invalid account.");
    return { userId };
  })
  .handler(async ({ context, data }) => {
    await assertAdmin(context.userId, context.claims);
    const { accountOperationalTracker } = await import("@/server/admin.server");
    return accountOperationalTracker(data.userId);
  });
