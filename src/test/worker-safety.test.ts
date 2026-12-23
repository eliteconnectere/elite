import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backgroundWorkerAllowed, type Entitlements } from "@/server/billing.server";
import { assertBackgroundWorkerAllowed } from "@/server/workerAccess.server";
import {
  campaignAllowsSending,
  deliverGroup,
  deliverSingle,
  settleRecipient,
  type ClaimedRecipient,
  type DeliveryDeps,
  type OwnerContext,
  type WorkerCampaign,
} from "@/server/workspaceDelivery.server";
import { missingEnv } from "@/worker/index";

// ---------------------------------------------------------------------------
// Fake Supabase client: records every query so tests can assert filters.
// ---------------------------------------------------------------------------
type Filter = [string, string, unknown];
type Query = { table: string; op: "select" | "insert" | "update" | "delete"; payload: unknown; filters: Filter[] };
type Result = { data?: unknown; error?: unknown };

function fakeDb(handler: (q: Query) => Result = () => ({ data: [], error: null })) {
  const queries: Query[] = [];
  const rpcs: Array<{ name: string; args: unknown }> = [];
  const from = (table: string) => {
    const q: Query = { table, op: "select", payload: null, filters: [] };
    const builder: Record<string, unknown> = {};
    const chain = (fn: (...args: unknown[]) => void) => (...args: unknown[]) => { fn(...args); return builder; };
    Object.assign(builder, {
      select: chain(() => undefined),
      insert: chain((p) => { q.op = "insert"; q.payload = p; }),
      update: chain((p) => { q.op = "update"; q.payload = p; }),
      delete: chain(() => { q.op = "delete"; }),
      eq: chain((c, v) => { q.filters.push(["eq", String(c), v]); }),
      in: chain((c, v) => { q.filters.push(["in", String(c), v]); }),
      lt: chain((c, v) => { q.filters.push(["lt", String(c), v]); }),
      not: chain((c, _o, v) => { q.filters.push(["not", String(c), v]); }),
      order: chain(() => undefined),
      limit: chain(() => undefined),
      maybeSingle: chain(() => undefined),
      single: chain(() => undefined),
      then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => {
        queries.push(q);
        return Promise.resolve(handler(q)).then(resolve, reject);
      },
    });
    return builder;
  };
  return {
    db: { from, rpc: async (name: string, args: unknown) => { rpcs.push({ name, args }); return { data: null, error: null }; } },
    queries,
    rpcs,
  };
}

const ent = (overrides: Partial<Entitlements> = {}): Entitlements => ({
  premium: true, trialActive: false, trialEndsAt: "", promoActive: false, promoEndsAt: "",
  profilesPerDay: 10, lockedDelays: [], plan: "promaxx", planEndsAt: null, profileLimit: 10,
  allowance: null, used: 0, sent24h: 0, customization: true, company: false, companyAdmin: false,
  communityPromo: false, backgroundWorker: true, sharingBlocked: false, sharingBlockReason: null,
  ...overrides,
});

const owner: OwnerContext = {
  userId: "user-1",
  masterEmail: "owner@example.com",
  billingRow: { user_id: "user-1", promo_started_at: null, registered_at: "2026-01-01T00:00:00Z", plan: "promaxx", subscribed_until: null, plan_started_at: null } as unknown as OwnerContext["billingRow"],
  ent: ent(),
};

const campaign: WorkerCampaign = {
  id: "camp-1", user_id: "user-1", status: "running", last_mode: "elite", subject: "Hi", body: "Hello there",
  delay_seconds: 5, group_visibility: "bcc", permanent_send_protection: true, preferred_profile_id: null, started_at: "2026-12-05T00:00:00Z",
};

const row = (n: number, token = "11111111-1111-4111-8111-111111111111"): ClaimedRecipient => ({
  id: `row-${n}`, campaign_id: "camp-1", recipient_email: `r${n}@example.com`, normalized_email: `r${n}@example.com`,
  claim_token: token, recipient_name: null, recipient_company: null, template_slot: "A", message_subject: null, message_body: null,
});

function deps(db: unknown, send: () => Promise<Response>) {
  const spies = {
    commitCapacity: vi.fn(async () => undefined),
    releaseCapacity: vi.fn(async () => undefined),
    commitAllowance: vi.fn(async () => undefined),
    releaseAllowance: vi.fn(async () => undefined),
    logSend: vi.fn(async () => undefined),
    gmailSend: vi.fn(send),
  };
  const d: DeliveryDeps = {
    db,
    billing: {
      reserveSendAllowance: async () => ({ reserved: true, reservationId: "allow-1" }),
      commitSendAllowance: spies.commitAllowance,
      releaseSendAllowance: spies.releaseAllowance,
      logSend: spies.logSend,
    },
    profiles: {
      listProfileRows: async () => [{ id: "p1", account_email: "sender@example.com", email_key: "sender@example.com", connection_key_ciphertext: "x", position: 0, slot: 1 }],
      batchEnsureIdentityUsage: async () => new Map([["sender@example.com", { email_key: "sender@example.com", daily_limit: 500, sent_count: 0, sent_date: "", exhausted_until: null, window_started_at: "" }]]),
      usageOf: () => ({ used: 0, limit: 500, exhausted: false, exhaustedUntil: null }),
      decryptKey: () => "refresh-token",
      reserveSendCapacity: async () => ({ reserved: true, reservationId: "cap-1" }),
      commitSendCapacity: spies.commitCapacity,
      releaseSendCapacity: spies.releaseCapacity,
      markIdentityCooling: async () => undefined,
    },
    google: {
      accessTokenFor: async () => ({ token: "access", scope: "" }),
      gmailSend: spies.gmailSend,
      isReconnect: () => false,
    },
    scanCampaignContent: () => ({ blocked: false, reasons: [] }),
  };
  return { d, spies };
}

/** History lookups find nothing; history insert succeeds; ledger updates match one row. */
const happyHandler = (q: Query): Result => {
  if (q.table === "campaign_delivery_history" && q.op === "select") return { data: [], error: null };
  if (q.table === "campaign_delivery_history" && q.op === "insert") return { data: { id: "hist-1" }, error: null };
  if (q.table === "workspace_campaign_recipients" && q.op === "update") return { data: [{ id: "x" }], error: null };
  return { data: null, error: null };
};

const recipientUpdates = (queries: Query[]) => queries.filter((q) => q.table === "workspace_campaign_recipients" && q.op === "update");

afterEach(() => { vi.restoreAllMocks(); });

describe("Paid-plan Background Worker enforcement", () => {
  it("grants the Background Worker to every paid plan and Company tier", () => {
    expect(backgroundWorkerAllowed({ plan: "free", company: false, companyAdmin: false })).toBe(false);
    for (const plan of ["starter", "standard", "premium", "promaxx"] as const) {
      expect(backgroundWorkerAllowed({ plan, company: false, companyAdmin: false })).toBe(true);
    }
    expect(backgroundWorkerAllowed({ plan: "company", company: true })).toBe(true);
    expect(backgroundWorkerAllowed({ plan: "company", company: false, companyAdmin: true })).toBe(true);
  });

  it("does not grant it to free accounts through Company or paid-plan access", () => {
    expect(backgroundWorkerAllowed({ plan: "free", company: false, companyAdmin: false })).toBe(false);
  });

  it("rejects enabling without the server-side entitlement", () => {
    expect(() => assertBackgroundWorkerAllowed({ backgroundWorker: false })).toThrow(/every paid plan/i);
    expect(() => assertBackgroundWorkerAllowed({ backgroundWorker: true })).not.toThrow();
  });
});

describe("id + claim_token settlement", () => {
  it("guards every settlement with both the row id and its claim token", async () => {
    const { db, queries } = fakeDb(() => ({ data: [{ id: "row-1" }], error: null }));
    const ok = await settleRecipient(db, { id: "row-1", claim_token: "tok-1" }, "sent", { gmailProfileEmail: "s@example.com", gmailMessageId: "m1" });
    expect(ok).toBe(true);
    const update = queries[0]!;
    expect(update.filters).toContainEqual(["eq", "id", "row-1"]);
    expect(update.filters).toContainEqual(["eq", "claim_token", "tok-1"]);
    expect((update.payload as Record<string, unknown>)["claim_token"]).toBeNull();
  });

  it("reports a stale claim (no matching row) instead of overwriting", async () => {
    const { db } = fakeDb(() => ({ data: [], error: null }));
    expect(await settleRecipient(db, { id: "row-1", claim_token: "stale" }, "sent")).toBe(false);
  });

  it("settles each group recipient individually with id + claim_token", async () => {
    const { db, queries } = fakeDb(happyHandler);
    const { d } = deps(db, async () => new Response(JSON.stringify({ id: "gm-1" }), { status: 200 }));
    const outcome = await deliverGroup(d, owner, { ...campaign, last_mode: "group" }, [row(1), row(2), row(3)]);
    expect(outcome).toEqual({ kind: "sent", count: 3 });
    const sentUpdates = recipientUpdates(queries).filter((q) => (q.payload as Record<string, unknown>)["status"] === "sent");
    expect(sentUpdates).toHaveLength(3);
    for (const q of sentUpdates) {
      expect(q.filters.some(([op, col]) => op === "eq" && col === "id")).toBe(true);
      expect(q.filters.some(([op, col]) => op === "eq" && col === "claim_token")).toBe(true);
    }
  });
});

describe("uncertain deliveries are never auto-retried", () => {
  it("marks a lost Gmail response uncertain, clears the claim and commits quota", async () => {
    const { db, queries } = fakeDb(happyHandler);
    const { d, spies } = deps(db, async () => { throw new Error("socket hang up"); });
    const outcome = await deliverSingle(d, owner, campaign, row(1));
    expect(outcome).toEqual({ kind: "uncertain", count: 1 });
    const last = recipientUpdates(queries).at(-1)!;
    expect((last.payload as Record<string, unknown>)["status"]).toBe("uncertain");
    expect((last.payload as Record<string, unknown>)["claim_token"]).toBeNull();
    expect(spies.commitCapacity).toHaveBeenCalled();
    expect(spies.commitAllowance).toHaveBeenCalled();
    expect(spies.releaseCapacity).not.toHaveBeenCalled();
    // The history claim is kept so the same message can never be sent again.
    expect(queries.some((q) => q.table === "campaign_delivery_history" && q.op === "delete")).toBe(false);
  });

  it("treats a Gmail 5xx as uncertain", async () => {
    const { db, queries } = fakeDb(happyHandler);
    const { d } = deps(db, async () => new Response("oops", { status: 503 }));
    expect(await deliverSingle(d, owner, campaign, row(1))).toEqual({ kind: "uncertain", count: 1 });
    expect((recipientUpdates(queries).at(-1)!.payload as Record<string, unknown>)["status"]).toBe("uncertain");
  });

  it("only ever claims pending rows of a running campaign in SQL", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261205000000_railway_background_worker.sql"), "utf8");
    const claimFn = sql.slice(sql.indexOf("CREATE FUNCTION public.claim_workspace_campaign_recipients"), sql.indexOf("CREATE FUNCTION public.refresh_workspace_campaign_counts"));
    expect(claimFn).toContain("v_token uuid := gen_random_uuid();");
    expect(claimFn).toContain("FOR UPDATE OF r SKIP LOCKED");
    expect(claimFn).toContain("r.status = 'pending'");
    expect(claimFn).toContain("c.status = 'running'");
    expect(claimFn).not.toMatch(/r\.status\s*(=|IN)[^\n]*'(sending|uncertain)'/i);
    expect(claimFn).not.toMatch(/claim_expires_at\s*</i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.claim_workspace_campaign_recipients\(uuid, integer, integer\) FROM PUBLIC, anon, authenticated;/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.refresh_workspace_campaign_counts\(uuid\) TO service_role;/);
  });

  it("completes only with no pending, sending or uncertain rows and preserves paused/cancelled", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261205000000_railway_background_worker.sql"), "utf8");
    const refresh = sql.slice(sql.indexOf("CREATE FUNCTION public.refresh_workspace_campaign_counts"));
    expect(refresh).toContain("WHEN c.status IN ('paused','cancelled') THEN c.status");
    expect(refresh).toMatch(/v_pending = 0 AND v_sending = 0 AND v_uncertain = 0 THEN 'completed'/);
    expect(refresh).toContain("count(*) FILTER (WHERE status = 'sent')");
  });
});

describe("scheduled campaigns stay on the canonical workspace ledger", () => {
  it("adds a scheduled state and due-time index to workspace_campaigns", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261206070000_schedule_workspace_campaigns_on_shared_ledger.sql"), "utf8");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS scheduled_at timestamptz");
    expect(sql).toContain("'scheduled'");
    expect(sql).toContain("workspace_campaigns_scheduled_due_idx");
    expect(sql).not.toMatch(/CREATE TABLE[^;]*(scheduled|schedule)/i);
  });

  it("atomically claims only due campaigns while the owner's worker toggle is enabled", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261206080000_atomic_claim_due_workspace_campaign.sql"), "utf8");
    expect(sql).toContain("campaign.status = 'scheduled'");
    expect(sql).toContain("campaign.scheduled_at <= now()");
    expect(sql).toContain("campaign.started_at IS NULL");
    expect(sql).toContain("worker_settings.enabled = true");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.claim_due_workspace_campaign(uuid) FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.claim_due_workspace_campaign(uuid) TO service_role;");
  });
});

describe("pause / cancel stop new claims and sends", () => {
  it("only a running campaign may send", () => {
    expect(campaignAllowsSending("running")).toBe(true);
    for (const status of ["scheduled", "paused", "cancelled", "completed", "ready", "needs_review", "failed", null, undefined]) {
      expect(campaignAllowsSending(status)).toBe(false);
    }
  });
});

describe("duplicate protection", () => {
  it("skips a recipient that already received this exact message without calling Gmail", async () => {
    const { db, queries } = fakeDb((q) => q.table === "campaign_delivery_history" && q.op === "select"
      ? { data: [{ id: "old" }], error: null }
      : { data: [{ id: "x" }], error: null });
    const { d, spies } = deps(db, async () => new Response("{}", { status: 200 }));
    expect(await deliverSingle(d, owner, campaign, row(1))).toEqual({ kind: "skipped", count: 1 });
    expect(spies.gmailSend).not.toHaveBeenCalled();
    expect((recipientUpdates(queries)[0]!.payload as Record<string, unknown>)["status"]).toBe("skipped");
  });

  it("skips when the unique history claim races (23505)", async () => {
    const { db } = fakeDb((q) => {
      if (q.table === "campaign_delivery_history" && q.op === "select") return { data: [], error: null };
      if (q.table === "campaign_delivery_history" && q.op === "insert") return { data: null, error: { code: "23505" } };
      return { data: [{ id: "x" }], error: null };
    });
    const { d, spies } = deps(db, async () => new Response("{}", { status: 200 }));
    expect(await deliverSingle(d, owner, campaign, row(1))).toEqual({ kind: "skipped", count: 1 });
    expect(spies.gmailSend).not.toHaveBeenCalled();
  });

  it("releases to pending (not failed) when Google rate-limits before acceptance", async () => {
    const { db, queries } = fakeDb(happyHandler);
    const { d, spies } = deps(db, async () => new Response(JSON.stringify({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }), { status: 429 }));
    const outcome = await deliverSingle(d, owner, campaign, row(1));
    expect(outcome.kind).toBe("released");
    expect((recipientUpdates(queries).at(-1)!.payload as Record<string, unknown>)["status"]).toBe("pending");
    expect(spies.releaseCapacity).toHaveBeenCalled();
    expect(queries.some((q) => q.table === "campaign_delivery_history" && q.op === "delete")).toBe(true);
  });
});

describe("worker boot validation", () => {
  it("lists missing variable names only", () => {
    expect(missingEnv({})).toEqual([
      "SUPABASE_URL", "SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GMAIL_TOKEN_SECRET",
    ]);
    expect(missingEnv({ SUPABASE_URL: "u", SUPABASE_SERVICE_ROLE_KEY: "k", GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GMAIL_TOKEN_SECRET: "t" })).toEqual([]);
  });
});
