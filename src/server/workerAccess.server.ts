// Server-only Background Worker access helpers shared by server functions.
import type { Entitlements } from "@/server/billing.server";

export type WorkerAccess = { ent: Entitlements; allowed: boolean; enabled: boolean };

/** Throws unless the owner has an eligible paid-plan or Company entitlement. Never trusts a client flag. */
export function assertBackgroundWorkerAllowed(ent: Pick<Entitlements, "backgroundWorker">) {
  if (ent.backgroundWorker !== true) {
    throw new Error("Background Worker is included with every paid plan. Choose a paid plan to send while the app is closed.");
  }
}

export async function loadWorkerAccess(userId: string, email: string | undefined): Promise<WorkerAccess> {
  const [{ supabaseAdmin }, billing] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/server/billing.server"),
  ]);
  const ent = await billing.entitlementsFor(await billing.ensureBilling(userId), email);
  const { data, error } = await (supabaseAdmin as any)
    .from("workspace_worker_settings").select("enabled").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const allowed = ent.backgroundWorker === true;
  return { ent, allowed, enabled: allowed && data?.enabled === true };
}
