/** Versioned local snapshot of the shared campaign workspace. */
import type { Generated, Recipient } from "@/features/data";

const WORKSPACE_KEY = "ec.workspace.v2";
const ONBOARDING_KEY = "ec.onboarding.v2";
export const TERMS_VERSION = "2026-11-07";
export const AUTO_RESUME_DEFAULT = true;
const AUTO_RESUME_PREFERENCE_KEY = "ec-engine-auto-resume";

export function readAutoResumePreference(uid: string): boolean {
  if (typeof window === "undefined") return AUTO_RESUME_DEFAULT;
  try {
    return window.localStorage.getItem(`${AUTO_RESUME_PREFERENCE_KEY}:${uid}`) !== "0";
  } catch {
    return AUTO_RESUME_DEFAULT;
  }
}

export function writeAutoResumePreference(uid: string, enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${AUTO_RESUME_PREFERENCE_KEY}:${uid}`, enabled ? "1" : "0");
  } catch {
    // Keep the in-memory setting active if storage is unavailable.
  }
}

export function canAutoResumeWorkspaceCampaign(input: {
  preferenceReady: boolean;
  enabled: boolean;
  status: string;
  pendingRecipients: number;
}): boolean {
  return input.preferenceReady
    && input.enabled
    && (input.status === "ready" || input.status === "running" || input.status === "paused")
    && Number.isFinite(input.pendingRecipients)
    && input.pendingRecipients > 0;
}

export type SmartFillSet = { name: string; count: number; emails: string; savedAt: number };
export type PlannerItem = { kind: string; title: string; body: string };
export type CampaignDay = { date: string; sent: number };
export type CampaignRecipientResult = {
  email: string;
  name?: string;
  status: "sent" | "skipped" | "failed" | "handed_off" | "pending" | "sending" | "uncertain";
  reason?: string;
  at: string;
};
export type CampaignExecution = {
  id: string;
  startedAt: string;
  finishedAt?: string;
  mode: "standard" | "elite" | "group";
  status: "running" | "paused" | "stopped" | "completed" | "failed" | "scheduled" | "cancelled" | "needs_review";
  /** Actual persisted campaign status, before ready is presented as paused in the UI. */
  serverStatus?: string;
  /** Gmail account(s) that actually delivered this campaign, from the canonical recipient ledger. */
  senderEmail?: string;
  targetCount: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  handedOffCount: number;
  recipients: CampaignRecipientResult[];
};

/** Finds the active paused run without requiring recipient validation to run again. */
export function findPausedCampaign(
  runs: readonly CampaignExecution[],
  activeCampaignId: string | null,
): CampaignExecution | null {
  if (activeCampaignId) {
    return runs.find((run) => run.id === activeCampaignId && run.status === "paused") ?? null;
  }
  return runs.find((run) => run.status === "paused") ?? null;
}

export type WorkspaceSnapshot = {
  v: 1;
  mode: "standard" | "elite" | "group";
  raw: string;
  recipients: Recipient[];
  validated: boolean;
  editing: boolean;
  tab: string;
  twoWay: boolean;
  tplA: { subject: string; body: string };
  tplB: { subject: string; body: string };
  tplC?: { subject: string; body: string };
  tplD?: { subject: string; body: string };
  tplE?: { subject: string; body: string };
  templateCount?: number;
  generated: Generated[];
  genTab: string;
  delay: number;
  permanentSendProtection?: boolean;
  from: number;
  to: number;
  scope: number;
  defaultScope: number;
  planner: PlannerItem[];
  notes: string[];
  smartFillHistory: SmartFillSet[];
  activeProfileId: string | null;
  cleanupHandled: boolean;
  /** Normalized recipients successfully sent by this workspace. */
  sentRecipientEmails?: string[];
  /** Stable server campaign key used to resume the same delivery ledger across modes/reloads. */
  workspaceCampaignInstanceKey?: string | undefined;
  workspaceCampaignId?: string | undefined;
  campaignHistory?: CampaignDay[];
  /** Structured execution ledger; legacy daily totals remain separate. */
  campaignRuns?: CampaignExecution[];
};

/** Each Master Login account has its own workspace snapshot. */
const wsKey = (uid: string) => `${WORKSPACE_KEY}:${uid}`;

const VALIDATED_MARKER_KEY = "ec.validated.v1";

/**
 * Tiny validated-list marker, stored separately from the big workspace
 * snapshot. The snapshot can fail to save on iPhone when a large list plus
 * generated message bodies exceed the localStorage quota, and a background
 * save can also race the restore. This small marker is written the moment
 * validation finishes, so refresh/reopen always knows the list was already
 * validated. It is cleared ONLY by deliberate actions: Reset Workspace,
 * loading a fresh unvalidated list (import / Smart Fill / saved-list pick),
 * or full data erasure. Refresh never clears it.
 */
export function readValidatedMarker(uid: string): { validated: boolean; count: number; at: number } | null {
  if (typeof window === "undefined" || !uid) return null;
  try {
    const raw = window.localStorage.getItem(`${VALIDATED_MARKER_KEY}:${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { validated?: unknown; count?: unknown; at?: unknown };
    if (parsed.validated !== true || typeof parsed.count !== "number" || parsed.count <= 0) return null;
    return { validated: true, count: parsed.count, at: typeof parsed.at === "number" ? parsed.at : 0 };
  } catch {
    return null;
  }
}

export function writeValidatedMarker(uid: string | null, count: number): void {
  if (typeof window === "undefined" || !uid || count <= 0) return;
  try {
    window.localStorage.setItem(
      `${VALIDATED_MARKER_KEY}:${uid}`,
      JSON.stringify({ validated: true, count, at: Date.now() }),
    );
  } catch {
    /* marker is tiny; if storage is unavailable the snapshot guard still applies */
  }
}

export function clearValidatedMarker(uid: string | null): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    window.localStorage.removeItem(`${VALIDATED_MARKER_KEY}:${uid}`);
  } catch {
    /* nothing to do */
  }
}

export function loadWorkspace(uid: string): Partial<WorkspaceSnapshot> | null {
  if (typeof window === "undefined") return null;
  try {
    let raw = window.localStorage.getItem(wsKey(uid));
    if (!raw) {
      raw = window.localStorage.getItem(WORKSPACE_KEY);
      if (raw) {
        window.localStorage.setItem(wsKey(uid), raw);
        window.localStorage.removeItem(WORKSPACE_KEY);
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
    return parsed && parsed.v === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveWorkspace(snapshot: WorkspaceSnapshot, uid: string) {
  if (typeof window === "undefined") return;
  try {
    // Restore-safety guard: never overwrite a validated workspace with an
    // empty, unvalidated snapshot. This protects the common iOS race where
    // the app is backgrounded/killed (pagehide emergency save) before the
    // saved snapshot has finished restoring into React state — without this,
    // reopening would ask the owner to validate all over again.
    // Explicit actions (Reset Workspace, fresh import) clear recipients AND
    // validated together, so they still save correctly: the guard only
    // blocks the contradictory "no recipients + not validated" overwrite
    // when storage already holds a validated list with recipients.
    const hasUsableList = snapshot.recipients.length > 0 || snapshot.generated.length > 0 || snapshot.raw.trim().length > 0;
    if (!hasUsableList && !snapshot.validated) {
      // Never overwrite a validated list with an empty unvalidated save.
      // Deliberate clears (Reset Workspace / fresh list / erasure) remove the
      // marker synchronously first, so they are never blocked by this guard.
      if (readValidatedMarker(uid)) return;
      const existingRaw = window.localStorage.getItem(wsKey(uid));
      if (existingRaw) {
        try {
          const existing = JSON.parse(existingRaw) as Partial<WorkspaceSnapshot>;
          const existingUsable = (existing.recipients?.length ?? 0) > 0 || (existing.generated?.length ?? 0) > 0 || Boolean(existing.raw?.trim());
          if (existing.validated === true && existingUsable) return;
        } catch { /* corrupted existing snapshot: allow the new save */ }
      }
    }
    try {
      window.localStorage.setItem(wsKey(uid), JSON.stringify(snapshot));
    } catch {
      // Quota fallback: a validated list of thousands plus a full message
      // body per recipient can exceed the iPhone localStorage limit, which
      // previously meant the validated state was silently never saved.
      // Retry slim: drop per-row bodies/subjects and website insights (the
      // queue is rebuilt from the saved templates), then drop the queue
      // entirely as a last resort so recipients + validated still persist.
      const slimGenerated = snapshot.generated.map(({ body: _b, subject: _s, websiteInsights: _w, ...rest }) => ({ ...rest, subject: "", body: "" }));
      const slimRecipients = snapshot.recipients.map(({ websiteInsights: _w, ...rest }) => rest);
      const slim: WorkspaceSnapshot = {
        ...snapshot,
        raw: snapshot.recipients.length > 0 ? "" : snapshot.raw.slice(0, 200_000),
        recipients: slimRecipients,
        generated: slimGenerated,
      };
      try {
        window.localStorage.setItem(wsKey(uid), JSON.stringify(slim));
      } catch {
        window.localStorage.setItem(wsKey(uid), JSON.stringify({ ...slim, generated: [] }));
      }
    }
  } catch {
    /* storage full or unavailable — the session keeps working in memory */
  }
}

export function clearWorkspaceStorage(uid: string | null) {
  if (typeof window === "undefined" || !uid) return;
  window.localStorage.removeItem(wsKey(uid));
  clearValidatedMarker(uid);
}

export function readOnboarding(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ONBOARDING_KEY);
}

export function writeOnboarding(version: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ONBOARDING_KEY, version);
}
