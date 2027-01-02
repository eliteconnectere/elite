import { toast } from "sonner";
import { FeatureAvatar } from "@/components/FeatureAvatar";
import { AccountDetailsPanel } from "@/components/AccountDetailsPanel";
import { Studio, TargetValue } from "@/features/settings/Studio";
import { FeatureStudios } from "@/features/settings/FeatureStudios";
import { ProfessionalStudio } from "@/features/settings/ProfessionalStudio";
import { InboxCleanupStudio } from "@/features/settings/InboxCleanupStudio";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getWorkspaceDisplaySession } from "@/features/workspace/offline-session";
import { connectGmailAccount } from "@/lib/gmailConnect";
import {
  disconnectGmailProfile,
  listGmailProfiles,
  setGmailTarget,
  sendGmailMessage,
  sendGmailGroup,
  getGmailProjectQuotaStatus,
  findPreviouslyDeliveredMessages,
  testGmailProfile,
  type GmailProfile,
} from "@/lib/gmail.functions";
import {
  cancelWorkspaceCampaign,
  cancelScheduledWorkspaceCampaign,
  createOrResumeWorkspaceCampaign,
  getWorkspaceCampaignState,
  getWorkspaceCampaignHistory,
  scheduleWorkspaceCampaign,
  pauseWorkspaceCampaign,
  resumeWorkspaceCampaign,
  startWorkspaceCampaign,
  updateWorkspaceCampaignDelay,
} from "@/lib/workspace-campaign.functions";
import { getBackgroundWorkerEvents, getBackgroundWorkerStatus, setBackgroundWorkerEnabled, type BackgroundWorkerStatus } from "@/lib/worker.functions";
import { getInboxCleanupSettings, syncInboxCleanupProfiles } from "@/lib/inbox-cleanup.functions";
import { recordWorkspaceEvent } from "@/lib/rex.operator.functions";
import {
  Bell,
  Inbox,
  Menu,
  Mail,
  Send,
  Zap,
  Lock,
  ShieldCheck,
  ShieldAlert,
  MailCheck,
  Sparkles,
  Pencil,
  ListChecks,
  Eraser,
  Shuffle,
  FileText,
  Info,
  XCircle,
  AlertTriangle,
  Rocket,
  ExternalLink,
  Timer,
  ChevronDown,
  ChevronUp,
  Plus,
  Server,
  CheckCircle2,
  Pause,
  X,
  Settings,
  MessageCircle,
  RotateCcw,
  RefreshCw,
  Gauge,
  ScrollText,
  NotebookPen,
  Trash2,
  ChevronLeft,
  Download,
  Database,
  LogOut,
  Target,
  Copy,
  Globe,
  Youtube,
  Facebook,
  Volume2,
  Search,
  Route as RouteIcon,
  WalletCards,
  UserRoundCog,
  MessageSquareWarning,
  Wrench,
  PanelsTopLeft,
  Share2,
  ClipboardList,
  Waves,
  BellRing,
  FileDown,
  Brush,
  MousePointerClick,
} from "lucide-react";
import {
  fill,
  parseRecipientFileText,
  type Generated,
  type Recipient,
  type Status,
} from "@/features/data";
import {
  AUTO_RESUME_DEFAULT,
  readAutoResumePreference,
  writeAutoResumePreference,
  clearWorkspaceStorage,
  clearValidatedMarker,
  readValidatedMarker,
  writeValidatedMarker,
  findPausedCampaign,
  loadWorkspace,
  readOnboarding,
  saveWorkspace,
  writeOnboarding,
  TERMS_VERSION,
  type CampaignDay,
  type CampaignExecution,
  type CampaignRecipientResult,
  type PlannerItem,
  type SmartFillSet,
  type WorkspaceSnapshot,
} from "@/features/workspace/persist";
import { useLongPress } from "@/features/workspace/useLongPress";
import { Onboarding } from "@/features/workspace/Onboarding";
import { AppealsPanel } from "@/features/admin/AppealsPanel";
import { EliteTips, ELITE_TIPS, resetTour, setTourEnabled, tourDismissed, showPanelTip } from "@/features/workspace/HandTour";
import { DidYouKnowHost } from "@/features/workspace/DidYouKnow";
import { EliteRadarHub } from "@/features/radar/EliteRadarHub";
import { TeamPanel } from "@/features/team/TeamPanel";
import { AdminPanel } from "@/features/admin/AdminPanel";
import { presencePing } from "@/lib/admin.functions";
import { Activity, Bot } from "lucide-react";
import { RexAvatar } from "@/features/assist/RexAvatar";
import { DraggableRexReturnButton } from "@/features/assist/DraggableRexReturnButton";
import { InstallPrompt } from "@/features/workspace/InstallPrompt";
import {
  applyAppearance,
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  NOTIFICATION_KINDS,
  AI_CUSTOMIZATION_SETTING_KEYS,
  type AppSettings,
  type NotificationKind,
} from "@/features/settings/settings";
import { MagicCircle } from "@/features/chat/MagicCircle";
import { EliteAssist, type AssistPlace } from "@/features/assist/EliteAssist";
import { searchApplicationCatalog } from "@/features/assist/application-search";
import { listRexSearchDestinations } from "@/lib/rex-dynamic-features.functions";
import { RexStudio } from "@/features/assist/RexStudio";
import { RexPersonalDestinationPage } from "@/features/assist/RexPersonalDestinationPage";
import { PrivateChat, useChatHub } from "@/features/chat/PrivateChat";
import { ChatSettings } from "@/features/chat/ChatSettings";
import {
  notificationPermission,
  playSound,
  playSendSound,
  unlockAudioFromGesture,
  playAlarmRingtone,
  requestNotificationPermission,
  showSystemNotification,
  vibrate,
} from "@/lib/sounds";
import { Countdown, PremiumUnlock, EliteUnlocked, type PlanId } from "@/features/premium/Premium";
import { startCheckout } from "@/lib/paystack.functions";
import { GOOGLE_REVIEW_MODE } from "@/lib/reviewMode";
import { scanCampaignContent, safetyBlockMessage } from "@/lib/contentSafety";
import { ReviewCRM } from "@/features/workspace/ReviewCRM";
import { getEntitlements, type Entitlements } from "@/lib/billing.functions";
import { scanDomains } from "@/lib/domainScan.functions";
import { inspectRecipientWebsites } from "@/lib/website.functions";
import { ExpiryReminder } from "@/features/billing/ExpiryReminder";
import { PromoChip } from "@/features/billing/PromoChip";
import { CampaignTimerChip } from "@/features/campaign/CampaignTimerChip";
import { ErrorGuideHost, showErrorGuide } from "@/features/workspace/ErrorGuide";
type AppMenuView = "root" | "log" | "planner" | "settings" | "inboxCleanup" | "scope" | "history" | "notifications" | "campaignProtection" | "backgroundWorker" | "tools" | "shortcuts" | "appearance" | "subscription" | "accountDetails";


export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: GOOGLE_REVIEW_MODE ? "Elite Connectere — Customer CRM" : "Elite Connectere — AI-Powered Campaign Workspace with Rex" },
            {
        name: "description",
        content:
          GOOGLE_REVIEW_MODE ? "Internal CRM for opted-in active clients and existing customers." : "Elite Connectere is an AI-powered outreach workspace with Rex, its AI Workspace Agent designed to reason across supported workspace features, prepare tasks, and operate connected tools with approval for consequential actions.",
      },
      { property: "og:title", content: GOOGLE_REVIEW_MODE ? "Elite Connectere — Customer CRM" : "Elite Connectere — AI-Powered Campaign Workspace with Rex" },
      {
        property: "og:description",
        content:
          GOOGLE_REVIEW_MODE ? "Internal CRM for opted-in active clients and existing customers." : "Elite Connectere is an AI-powered outreach workspace with Rex, its AI Workspace Agent designed to reason across supported workspace features, prepare tasks, and operate connected tools with approval for consequential actions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => GOOGLE_REVIEW_MODE ? <ReviewCRM /> : <Workspace />,
});

const TEMPLATE_A = { subject: "", body: "" };
const TEMPLATE_B = { subject: "", body: "" };
const campaignResumeKey = (accountId: string) => `ec-engine-resume:${accountId}`;
const campaignManualPauseKey = (accountId: string) => `ec-engine-manual-pause:${accountId}`;
function isCampaignManuallyPaused(accountId: string) {
  try { return localStorage.getItem(campaignManualPauseKey(accountId)) === "1"; }
  catch { return false; }
}
function hasCampaignResumeMarker(accountId: string) {
  try { return localStorage.getItem(campaignResumeKey(accountId)) === "1"; }
  catch { return false; }
}
/** Campaign currently delivered by the Railway Background Worker for this account. */
const workerCampaignKey = (accountId: string) => `elite-connectere-worker-campaign:${accountId}`;
const legacyWorkerCampaignKey = (accountId: string) => `dm-worker-campaign:${accountId}`;
function readWorkerCampaignId(accountId: string) {
  try {
    const current = localStorage.getItem(workerCampaignKey(accountId));
    if (current) {
      localStorage.removeItem(legacyWorkerCampaignKey(accountId));
      return current;
    }
    const legacy = localStorage.getItem(legacyWorkerCampaignKey(accountId));
    if (legacy) {
      localStorage.setItem(workerCampaignKey(accountId), legacy);
      localStorage.removeItem(legacyWorkerCampaignKey(accountId));
    }
    return legacy;
  } catch { return null; }
}
const twoWayRotationPreferenceKey = (accountId: string) => `ec-engine-two-way-rotation:${accountId}`;

/* ---------- small shared pieces ---------- */

function Card({
  children,
  className = "",
  innerRef,
  highlight,
  tourId,
}: {
  children: React.ReactNode;
  className?: string;
  innerRef?: React.Ref<HTMLElement>;
  highlight?: boolean;
  tourId?: string;
}) {
  return (
    <section
      data-tour={tourId}
      ref={innerRef}
      className={`card-shell p-3.5 ${highlight ? "attention-ring" : ""} ${className}`}
    >
      {children}
    </section>
  );
}

function Stat({
  value,
  label,
  red,
  badge,
}: {
  value: string;
  label: string;
  red?: boolean;
  badge?: string | undefined;
}) {
  return (
    <div className="relative rounded-lg border border-line bg-soft px-2.5 py-1.5">
      {badge && (
        <div className="absolute right-2 top-1.5 text-right leading-none">
          <div className="text-[8px] font-bold tracking-wider text-ink-soft">24HR</div>
          <div className="text-[11px] font-bold text-brand">{badge}</div>
        </div>
      )}
      <div className={`text-[16px] font-bold leading-tight ${red ? "text-brand" : "text-ink"}`}>
        {value}
      </div>
      <div className="label-caps">{label}</div>
    </div>
  );
}

function MenuRow({
  label,
  sub,
  danger,
  onClick,
  dataAttr,
  dataAttrValue,
  badge,
}: {
  icon: typeof Settings;
  label: string;
  sub?: string;
  danger?: boolean;
  onClick?: () => void;
  dataAttr?: string;
  dataAttrValue?: string;
  badge?: string;
}) {
  return (
    <button
      onClick={onClick}
      {...(dataAttr ? { [dataAttr]: dataAttrValue ?? "" } : {})}
      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors active:bg-soft"
    >
      {label === "Rex Studio" ? <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/70 bg-gradient-to-br from-white to-sky-100 shadow-[0_3px_9px_rgba(15,23,42,0.16)]"><RexAvatar size="tiny" /></span> : label === "App Tips & Shortcuts" ? <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/20 bg-brand-soft text-brand"><MousePointerClick className="size-5" /></span> : <FeatureAvatar label={label} size={40} />}
      <span className="min-w-0">
        <span className={`block text-[13px] font-semibold ${danger ? "text-brand" : "text-ink"}`}>
          {label}
        </span>
        {sub && <span className="block text-[11px] leading-snug text-ink-soft">{sub}</span>}
      </span>
      {badge && (
        <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${
          badge === "Active" ? "bg-emerald-600 text-white" : badge === "ProMaxx" ? "border border-brand/40 text-brand" : "bg-soft text-ink-soft"
        }`}>{badge}</span>
      )}
    </button>
  );
}

function MenuToggle({
  label,
  on,
  onClick,
}: {
  icon: typeof Settings;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors active:bg-soft"
    >
      <FeatureAvatar label={label} size={40} />
      <span className="flex-1 text-[13px] font-semibold text-ink">{label}</span>
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide transition-colors ${
          on ? "bg-brand text-white" : "bg-soft text-ink-soft"
        }`}
      >
        {on ? "ON" : "OFF"}
      </span>
    </button>
  );
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
        on ? "bg-brand" : "bg-line"
      }`}
    >
      <span
        className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${
          on ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

function Chip({
  children,
  onClick,
  active,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
        active ? "border-brand bg-brand text-white" : "border-line bg-soft text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Confirm({
  title,
  body,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/25 px-6" role="alertdialog" aria-modal="true">
      <div className="w-full max-w-[320px] animate-scale-in rounded-2xl border border-line bg-white p-4 shadow-[0_18px_44px_-26px_oklch(0.31_0.128_268/40%)]">
        <p className="text-[14px] font-semibold text-ink">{title}</p>
        {body && <p className="mt-1 text-[12px] leading-snug text-ink-soft">{body}</p>}
        <div className="mt-3 flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 rounded-full border border-line py-2 text-[12.5px] font-semibold text-ink"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-full bg-brand py-2 text-[12.5px] font-semibold text-white"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function TemplateEditor({
  title,
  value,
  onChange,
  rotating,
}: {
  title: string;
  value: { subject: string; body: string };
  onChange: (v: { subject: string; body: string }) => void;
  rotating: boolean;
}) {
  type SavedSnippet = { id: string; title?: string; subject?: string; body?: string; category?: string; tag?: string };
  const [savedSnippets, setSavedSnippets] = useState<SavedSnippet[]>([]);
  const [selectedSnippetId, setSelectedSnippetId] = useState("");

  useEffect(() => {
    const refresh = () => {
      try {
        const parsed = JSON.parse(localStorage.getItem("ec.radar-snippets") ?? "[]");
        setSavedSnippets(Array.isArray(parsed) ? parsed : []);
      } catch {
        setSavedSnippets([]);
      }
    };
    refresh();
    window.addEventListener("ec-snippets-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("ec-snippets-updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  // Every shortcut is only a lookup into the user's saved Snippets.
  // Never inject preset subject lines or message bodies from hardcoded copy.
  const subjectChips = ["Quick question", "Partnership", "Exclusive offer"];
  const toneChips: [string, () => void][] = [];
  return (
    <div className="rounded-[14px] border border-line p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        {rotating && (
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[9px] font-bold tracking-[0.12em] text-brand">
            ROTATING
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <Pencil className="size-3 text-brand" />
        <span className="label-caps !text-ink">SUBJECT LINE</span>
        <span className="text-[10px] text-ink-soft">(Max 200)</span>
      </div>
      <input
        value={value.subject}
        placeholder="Write your campaign subject (optional)..."
        maxLength={200}
        onChange={(e) => onChange({ ...value, subject: e.target.value })}
        className="mt-1.5 w-full rounded-xl border border-line px-3 py-2 text-[12.5px] text-ink outline-none focus:border-ink/30"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {subjectChips.map((c) => (
          <Chip key={c} onClick={() => onChange({ ...value, subject: c })}>
            {c}
          </Chip>
        ))}
        {savedSnippets.length > 0 && (
          <select
            aria-label={`Load a saved snippet into ${title}`}
            value={selectedSnippetId}
            onChange={(event) => {
              const id = event.target.value;
              setSelectedSnippetId(id);
              const snippet = savedSnippets.find((item) => item.id === id);
              if (snippet) onChange({ subject: snippet.subject ?? "", body: snippet.body ?? "" });
            }}
            className="max-w-full rounded-full border border-line bg-white px-2.5 py-1.5 text-[11px] text-ink"
          >
            <option value="">Load saved snippet…</option>
            {savedSnippets.map((snippet) => (
              <option key={snippet.id} value={snippet.id}>{snippet.title || snippet.tag || "Saved snippet"}</option>
            ))}
          </select>
        )}
        <span className="ml-auto text-[11px] text-ink-soft">{value.subject.length}/200</span>
      </div>

      <div className="mt-2.5 flex items-center gap-1.5">
        <FileText className="size-3 text-brand" />
        <span className="label-caps !text-ink">MESSAGE BODY</span>
        <span className="text-[10px] text-ink-soft">(Max 2000)</span>
      </div>
      <textarea
        value={value.body}
        placeholder="Write your campaign message here..."
        maxLength={2000}
        rows={4}
        onChange={(e) => onChange({ ...value, body: e.target.value })}
        className="mt-1.5 w-full resize-none rounded-xl border border-line px-3 py-2 text-[12.5px] leading-relaxed text-ink outline-none focus:border-ink/30"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {toneChips.map(([label, onClick]) => (
          <Chip key={label} onClick={onClick}>
            {label}
          </Chip>
        ))}
        <span className="ml-auto text-[11px] text-ink-soft">{value.body.length}/2000</span>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[11.5px] font-medium text-brand">
        <Info className="size-3" /> Write manually or load a matching message saved in Snippets.
      </p>
    </div>
  );
}

/* ---------- profile row (long press �� disconnect) ---------- */

function ProfileRow({
  profile,
  status,
  onSelect,
  onLongPress,
  locked = false,
}: {
  profile: GmailProfile;
  status: "ACTIVE" | "STANDBY" | "EXHAUSTED";
  onSelect: () => void;
  onLongPress: () => void;
  locked?: boolean;
}) {
  const press = useLongPress(onLongPress, 2000);
  return (
    <button
      onPointerDown={press.onPointerDown}
      onPointerUp={press.onPointerUp}
      onPointerLeave={press.onPointerLeave}
      onPointerCancel={press.onPointerCancel}
      onContextMenu={press.onContextMenu}
      data-tour="profile-row"
      onClick={() => {
        if (press.consumed()) return;
        onSelect();
      }}
      className={`flex w-full select-none items-center gap-2 px-3 py-2 text-left ${
        status === "ACTIVE" ? "bg-soft" : "bg-white"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-ink">
          {profile.email.split("@")[0]}
        </span>
        <span className="block truncate font-mono text-[11px] text-ink-soft">{profile.email}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block text-[10px] font-bold tracking-wide ${status === "ACTIVE" ? "text-brand" : "text-ink-soft"}`}>{status}</span>
        {locked && <span className="block text-[9px] font-bold text-amber-700">Locked — In Inbox Cleanup</span>}
      </span>
    </button>
  );
}

/* ---------- page ---------- */


/** Real domain scan: MX/DNS check for unique domains after parseList. */
async function enrichWithDomainScan(list: Recipient[]): Promise<Recipient[]> {
  const domains = [...new Set(list.map((r) => (r.email.split("@")[1] ?? "").toLowerCase()).filter(Boolean))];
  if (domains.length === 0) return list;
  try {
    const { results } = await scanDomains({ data: { domains } });
    const map = new Map(results.map((r) => [r.domain, r]));
    return list.map((r) => {
      if (r.status !== "valid") return r;
      const domain = (r.email.split("@")[1] ?? "").toLowerCase();
      const hit = map.get(domain);
      if (!hit) return r;
      if (hit.status === "undeliverable") {
        return { ...r, status: "risky" as const, reason: hit.reason };
      }
      if (hit.status === "inconclusive") {
        return { ...r, status: "unverified" as const, reason: hit.reason };
      }
      return { ...r, reason: hit.reason };
    });
  } catch (e) {
    console.error("Domain scan failed", e);
    // A failed scan is not evidence that a domain is valid or invalid.
    // Hold syntactically valid rows as unverified until the user retries.
    return list.map((recipient) => recipient.status === "valid"
      ? { ...recipient, status: "unverified" as const, reason: "DNS verification did not complete. Retry validation; this is not a confirmed invalid domain." }
      : recipient);
  }
}

function campaignMessageKey(message: { email: string; subject: string; body: string }): string {
  return JSON.stringify([message.email.trim().toLowerCase(), message.subject, message.body]);
}
async function deliveryFingerprint(message: { email: string; subject: string; body: string }) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message.body));
  const bodyHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { recipientEmail: message.email.trim().toLowerCase(), subject: message.subject, bodyHash };
}

function Workspace() {
  const erasingRef = useRef(false);
  const validationInFlightRef = useRef(false);
  const [validating, setValidating] = useState(false);
  const [validationProgress, setValidationProgress] = useState<{ label: string; percent: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [accepted, setAccepted] = useState(true);

  const [mode, setMode] = useState<"standard" | "elite" | "group" | "both">("standard");
  // One-time local workspace cleanup. Preserve the Supabase Master Login:
  // newly verified users must remain signed in and continue into the workspace.
  // NOTE: a previous one-time cleanup wiped every "ec.*" key, which destroyed
  // saved validated workspaces on upgrade. Never bulk-delete workspace keys
  // again: refresh/reopen must restore the validated list automatically.
  // Only an explicit Reset Workspace (or data erasure) clears validation.
  // Elite Assist "show me" → switch to the right mode before the guide points at it.
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const tip = ELITE_TIPS.find((t) => t.id === id);
      if (tip) setMode(tip.when);
    };
    window.addEventListener("ec:show-tip", on);
    return () => window.removeEventListener("ec:show-tip", on);
  }, []);
  const [phase, setPhase] = useState<"idle" | "out" | "in">("idle");
  const [raw, setRaw] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const recipientFileInputRef = useRef<HTMLInputElement | null>(null);
  const [validated, setValidated] = useState(false);
  const [editing, setEditing] = useState(true);
  const [tab, setTab] = useState<Status>("valid");

  const [twoWay, setTwoWay] = useState(false);
  function updateTwoWayRotation(enabled: boolean) {
    setTwoWay(enabled);
    if (uid) {
      try { localStorage.setItem(twoWayRotationPreferenceKey(uid), enabled ? "1" : "0"); } catch { /* preference remains in memory */ }
    }
  }
  const [tplA, setTplA] = useState(TEMPLATE_A);
  const [tplB, setTplB] = useState(TEMPLATE_B);
  const [tplC, setTplC] = useState(TEMPLATE_A);
  const [tplD, setTplD] = useState(TEMPLATE_A);
  const [tplE, setTplE] = useState(TEMPLATE_A);
  const [templateCount, setTemplateCount] = useState(2);

  const [generated, setGenerated] = useState<Generated[]>([]);
  const [firstMessageReviewOpen, setFirstMessageReviewOpen] = useState(false);
  const [sentRecipientEmails, setSentRecipientEmails] = useState<string[]>([]);
  const [campaignHistory, setCampaignHistory] = useState<CampaignDay[]>([]);
  const [campaignRuns, setCampaignRuns] = useState<CampaignExecution[]>([]);
  const activeCampaignIdRef = useRef<string | null>(null);
  const persistentWorkspaceCampaignIdRef = useRef<string | null>(null);
  const persistentWorkspaceCampaignInstanceKeyRef = useRef<string | null>(null);
  const resumeReconciliationInProgressRef = useRef(false);
  const resumeReconciledCampaignIdRef = useRef<string | null>(null);
  const sentRecipientEmailsRef = useRef<Set<string>>(new Set());
  const [genTab, setGenTab] = useState<"all" | "sent" | "pending">("all");

  useEffect(() => { try { localStorage.removeItem("ec-rex-background-monitor"); localStorage.removeItem("ec-rex-twin-campaign"); } catch {} }, []);
  const [scout, setScout] = useState(false);
  const [autoResumeEnabled, setAutoResumeEnabled] = useState(AUTO_RESUME_DEFAULT);
  const [autoResumePreferenceReady, setAutoResumePreferenceReady] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    if (!uid) {
      setAutoResumeEnabled(AUTO_RESUME_DEFAULT);
      setAutoResumePreferenceReady(false);
      return;
    }
    setAutoResumePreferenceReady(false);
    setAutoResumeEnabled(readAutoResumePreference(uid));
    setAutoResumePreferenceReady(true);
  }, [uid]);
  function updateAutoResumePreference(enabled: boolean) {
    setAutoResumeEnabled(enabled);
    if (uid) writeAutoResumePreference(uid, enabled);
  }
  const [delay, setDelay] = useState(3);
  const [nextInSec, setNextInSec] = useState<number | null>(null);
  const permanentSendProtection = true; // always on — no toggle
  const [showProtectionDetails, setShowProtectionDetails] = useState(false);
  const delayRef = useRef(3);
  const [oneSecAsk, setOneSecAsk] = useState(false);
  const oneSecOkRef = useRef(false);
  delayRef.current = delay;
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1000);
  const [rangeConfirmOpen, setRangeConfirmOpen] = useState(false);
  const rangeConfirmedRef = useRef(false);
  const [defaultScope, setDefaultScope] = useState(1000);
  const [scope, setScope] = useState(1000);

  const [profiles, setProfiles] = useState<GmailProfile[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [connectNote, setConnectNote] = useState("");
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [engine, setEngine] = useState<"idle" | "sending" | "paused">("idle");
  const engineRef = useRef<"idle" | "sending" | "paused">("idle");
  engineRef.current = engine;
  const [autoResumePending, setAutoResumePending] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [teamCanManage, setTeamCanManage] = useState(false);
  useEffect(() => {
    if (!signedIn) {
      setTeamCanManage(false);
      return;
    }
    import("@/lib/team.functions")
      .then(({ listMyTeamSeats }) => listMyTeamSeats())
      .then((res) => setTeamCanManage(Boolean(res?.canManage)))
      .catch(() => setTeamCanManage(false));
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    try {
      const url = new URL(window.location.href);
      const token = url.searchParams.get("team_invite");
      if (token) {
        url.searchParams.delete("team_invite");
        window.history.replaceState({}, "", url.toString());
      }
      // A sign-in alone must never accept an invitation. Only a valid
      // invitation link auto-accepts; otherwise the invited person must tap
      // the visible Accept button in Hotspot settings.
      if (!token) return;
      import("@/lib/team.functions").then(({ acceptTeamInvite }) =>
        acceptTeamInvite({ data: { token } }).then((res) => {
          if (!live || !res.ok) {
            if (live && !res.ok) toast.error(res.error || "This hotspot invitation could not be accepted.");
            return;
          }
          setAssistantCelebrate({
            ownerEmail: (res as any).ownerEmail || "Workspace Owner",
            maxGmails: (res as any).seat?.max_gmail_profiles ?? 1,
          });
          toast.success("Hotspot subscription access is now active");
          setTeamOpen(true);
        }).catch((error) => {
          if (live) toast.error(error instanceof Error ? error.message : "This hotspot invitation could not be accepted.");
        }),
      );
    } catch {}
    return () => { live = false; };
  }, [signedIn]);
  /** The signed-in Master Login account; every saved preference is scoped to it. */
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [googleProfile, setGoogleProfile] = useState<{ name: string | null; avatarUrl: string | null }>({ name: null, avatarUrl: null });
  const quotaQueryClient = useQueryClient();
  const gmailQuotaQueryKey = ["gmail-project-quota-state", uid] as const;
  const gmailProjectQuotaQuery = useQuery({
    queryKey: gmailQuotaQueryKey,
    queryFn: () => getGmailProjectQuotaStatus(),
    enabled: signedIn && Boolean(uid),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const gmailProjectQuota = gmailProjectQuotaQuery.data ?? {
    status: "active" as const, reason: null, resumeAt: null, updatedAt: null,
  };
  useEffect(() => {
    if (!signedIn || !uid) return;
    const channel = (supabase as any)
      .channel(`gmail-project-quota-status-${uid}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "gmail_project_quota_state",
      }, (payload: any) => {
        const row = payload?.new;
        if (!row || row.project_key !== "gmail_api") return;
        quotaQueryClient.setQueryData(gmailQuotaQueryKey, {
          status: row.status === "daily_limit" || row.status === "project_rate_limit" ? row.status : "active",
          reason: row.reason ?? null,
          resumeAt: row.resume_at ?? null,
          updatedAt: row.updated_at ?? null,
        });
      })
      .subscribe();
    return () => { void (supabase as any).removeChannel(channel); };
  }, [signedIn, uid, quotaQueryClient]);

  const [adminOpen, setAdminOpen] = useState(false);
  const [appealsOpen, setAppealsOpen] = useState(false);
  const [appealsReturnToMenuView, setAppealsReturnToMenuView] = useState<AppMenuView | null>(null);
  const [tipsOff, setTipsOff] = useState(false);
  useEffect(() => { setTipsOff(tourDismissed()); }, []);
  const uidRef = useRef<string | null>(null);
  uidRef.current = uid;
  const [authChecked, setAuthChecked] = useState(false);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [connectMethodOpen, setConnectMethodOpen] = useState(false);
  const [gmailLearnMoreOpen, setGmailLearnMoreOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const navigate = useNavigate();

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const inboxCleanupServerSettings = useQuery({
    queryKey: ["inbox-cleanup-settings", uid],
    queryFn: () => getInboxCleanupSettings(),
    enabled: Boolean(uid),
    staleTime: Infinity,
  });
  useEffect(() => {
    const remote = inboxCleanupServerSettings.data;
    if (!remote) return;
    setSettings((current) => {
      const next = { ...current, inboxCleanup: { ...current.inboxCleanup, ...remote } };
      saveSettings(next, uidRef.current);
      return next;
    });
  }, [inboxCleanupServerSettings.data]);
  const [alertPermission, setAlertPermission] = useState<NotificationPermission | "unsupported">(
    notificationPermission(),
  );
  useEffect(() => {
    const refreshPermission = () => setAlertPermission(notificationPermission());
    window.addEventListener("focus", refreshPermission);
    window.addEventListener("pageshow", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    return () => {
      window.removeEventListener("focus", refreshPermission);
      window.removeEventListener("pageshow", refreshPermission);
      document.removeEventListener("visibilitychange", refreshPermission);
    };
  }, []);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  // Railway Background Worker (all paid plans). Entitlement and toggle are server-verified.
  const [workerStatus, setWorkerStatus] = useState<BackgroundWorkerStatus | null>(null);
  const [workerBusy, setWorkerBusy] = useState(false);
  const [workerCounts, setWorkerCounts] = useState<{ campaignId?: string; total: number; sent: number; pending: number; sending: number; uncertain: number; status: string; lastError: string | null; senderEmail?: string | null } | null>(null);
  const workerEventIdsSeenRef = useRef(new Set<string>());
  const workerEventsInitialisedRef = useRef(false);
  const workerEventsOwnerRef = useRef<string | null>(null);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [scheduleAtInput, setScheduleAtInput] = useState("");
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduledTimeDrafts, setScheduledTimeDrafts] = useState<Record<string, string>>({});
  // Local storage is an offline fallback only. Canonical campaign counts and
  // recipient outcomes are restored from Supabase and are never expired after 24h.
  useEffect(() => {
    if (!uid) return;
    const countsKey = `dm-worker-counts:${uid}`;
    try {
      const saved = localStorage.getItem(countsKey);
      if (saved) setWorkerCounts(JSON.parse(saved));
    } catch { /* ignore invalid offline tracker cache */ }
  }, [uid]);
  useEffect(() => {
    if (!uid || !workerCounts) return;
    try { localStorage.setItem(`dm-worker-counts:${uid}`, JSON.stringify(workerCounts)); } catch {}
  }, [uid, workerCounts]);
  const workerMode = Boolean(entitlements?.backgroundWorker && workerStatus?.enabled);
  const workerModeRef = useRef(workerMode);
  workerModeRef.current = workerMode;
  // True while the current campaign is delivered by the worker, not this tab.
  const [workerDriven, setWorkerDriven] = useState(false);
  const workerDrivenRef = useRef(false);
  workerDrivenRef.current = workerDriven;
  const [premiumReason, setPremiumReason] = useState<string | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState<PlanId | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [assistantCelebrate, setAssistantCelebrate] = useState<{
    ownerEmail: string;
    maxGmails: number;
  } | null>(null);
  const [premiumOnly, setPremiumOnly] = useState<PlanId[] | undefined>(undefined);
  const [teamOpen, setTeamOpen] = useState(false);
  const [teamReturnToMenuView, setTeamReturnToMenuView] = useState<AppMenuView | null>(null);
  const [radarOpen, setRadarOpen] = useState(false);
  const [radarTab, setRadarTab] = useState<"radar" | "vault" | "snippets" | "monitor">("radar");
  const [assistOpen, setAssistOpen] = useState(false);
  const [rexInitialPrompt, setRexInitialPrompt] = useState("");
  const [rexStudioOpen, setRexStudioOpen] = useState(false);
  const [rexStudioInitialSection, setRexStudioInitialSection] = useState<"memory" | undefined>(undefined);
  const [rexStudioReturnToMenuView, setRexStudioReturnToMenuView] = useState<AppMenuView | null>(null);
  const [rexPersonalDestinationId, setRexPersonalDestinationId] = useState<string | null>(null);
  const [rexSearchResources, setRexSearchResources] = useState<{ features: Array<{ id: string; name: string; slug: string; description: string }>; destinations: Array<{ id: string; name: string; description: string }> }>({ features: [], destinations: [] });
  const rexSearchResourcesRequestedRef = useRef(false);
  const [rexResumeConversationId, setRexResumeConversationId] = useState<string | null>(null);
  const [rexReturnAvailable, setRexReturnAvailable] = useState(false);
  const isCompany = userEmail?.trim().toLowerCase() === "eliteconnectere@gmail.com";
  const companyAdminAccess = Boolean(entitlements?.company || entitlements?.companyAdmin || isCompany);

  /**
   * Company owners and invited Company Admins inherit the complete ProMaxx
   * feature set. Feature-level upgrade prompts must never lock them out.
   * Owner-only administration actions remain separately protected below.
   */
  const askUpgrade = useCallback((reason: string, plan3Only = false) => {
    if (companyAdminAccess) return;
    setPremiumOnly(plan3Only ? ["premium", "promaxx"] : undefined);
    setPremiumReason(reason);
  }, [companyAdminAccess]);
  useEffect(() => {
    if (sessionStorage.getItem("ec_celebrate") === "1") {
      sessionStorage.removeItem("ec_celebrate");
      setCelebrate(true);
    }
    const upgraded = sessionStorage.getItem("ec_upgraded");
    if (upgraded) {
      sessionStorage.removeItem("ec_upgraded");
      const planNames: Record<string, string> = {
        starter: "Starter", standard: "Standard", premium: "Premium",
        promaxx: "Elite Connectere ProMaxx", plan1: "Starter", plan2: "Standard", plan3: "Premium",
      };
      toast.success(`${planNames[upgraded] ?? "Your plan"} is now active for 30 days.`);
      setCelebrate(true);
    }
  }, []);
  async function subscribe(plan: PlanId) {
    setCheckoutBusy(plan);
    setCheckoutError(null);
    try {
      const { authorizationUrl } = await startCheckout({ data: { plan } });
      if (window.self !== window.top) window.open(authorizationUrl, "_blank");
      else window.location.href = authorizationUrl;
    } catch (e) {
      setCheckoutError(e instanceof Error ? e.message : "Checkout could not start.");
    } finally {
      setCheckoutBusy(null);
    }
  }
  useEffect(() => {
    if (signedIn && !companyAdminAccess) setAdminOpen(false);
  }, [signedIn, companyAdminAccess]);
  const premium = isCompany || (entitlements?.premium ?? false);
  const canCustomize = isCompany || Boolean(entitlements?.customization) || Boolean(entitlements?.companyAdmin);
  const canEditTarget = canCustomize || Boolean(entitlements?.communityPromo);
  const rexEligible = isCompany || Boolean(entitlements?.company) || Boolean(entitlements?.companyAdmin) ||
    Boolean(entitlements?.communityPromo) || entitlements?.plan === "promaxx";
  useEffect(() => {
    if (entitlements && !rexEligible) {
      setAssistOpen(false);
      setRexStudioOpen(false);
      setRexReturnAvailable(false);
    }
  }, [entitlements, rexEligible]);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioReturnToMenuView, setStudioReturnToMenuView] = useState<AppMenuView | null>(null);
  const [featureStudioReturnToMenuView, setFeatureStudioReturnToMenuView] = useState<AppMenuView | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [quarantineVault, setQuarantineVault] = useState<Recipient[]>(() => {
    try {
      const saved = localStorage.getItem("ec.quarantine-vault");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("ec.quarantine-vault", JSON.stringify(quarantineVault));
    } catch {}
  }, [quarantineVault]);

  function archiveToVault(items: Recipient[]) {
    if (items.length === 0) return;
    setQuarantineVault((prev) => {
      const existing = new Set(prev.map((p) => p.email.trim().toLowerCase()));
      const toAdd = items.filter((item) => {
        const email = item.email.trim().toLowerCase();
        if (!email || existing.has(email)) return false;
        existing.add(email);
        return true;
      });
      return [...toAdd, ...prev];
    });
  }

  const [featureStudio, setFeatureStudio] = useState<"smartFill" | "tracker" | "planner" | "activity" | "sending" | "nightMode" | null>(null);
  const [featureStudioFilter, setFeatureStudioFilter] = useState<{ campaign?: string; activity?: string; runId?: string }>({});
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [chatSettingsReturnToMenuView, setChatSettingsReturnToMenuView] = useState<AppMenuView | null>(null);
  const chatEligible = Boolean(entitlements?.premium || entitlements?.company || entitlements?.companyAdmin);
  const [chatOpen, setChatOpen] = useState(false);
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const planAlert = (() => {
    const e = entitlements;
    if (!e) return null;
    if (e.allowance != null) {
      if (e.used >= e.allowance) return `Sending allowance used up (${e.used.toLocaleString()} of ${e.allowance.toLocaleString()}). Upgrade to keep sending.`;
      if (e.used >= e.allowance * 0.7) return `70% of your sending allowance used — ${e.used.toLocaleString()} of ${e.allowance.toLocaleString()}.`;
    }
    if (e.planEndsAt) {
      const left = new Date(e.planEndsAt).getTime() - Date.now();
      if (left <= 5 * 86_400_000) {
        const days = Math.max(Math.ceil(left / 86_400_000), 0);
        return days > 0 ? `Your subscription ends in ${days} day${days === 1 ? "" : "s"}.` : "Your subscription has expired.";
      }
    }
    return null;
  })();
  const refreshEntitlements = useCallback(async (): Promise<boolean> => {
    try {
      setEntitlements(await getEntitlements());
      return true;
    } catch (error) {
      console.error("[Workspace] Could not refresh entitlements.", error);
      return false;
    }
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next, uidRef.current);
      return next;
    });
  }, []);
  const persistInboxCleanupSchedule = (next: AppSettings["inboxCleanup"]) => {
    void syncInboxCleanupProfiles({ data: {
      enabled: next.enabled,
      profileIds: next.profileIds,
      schedule: {
        activeDays: next.activeDays, startHour: next.startHour, endHour: next.endHour,
        dailyStart: next.dailyStart, dailyIncrease: next.dailyIncrease, dailyMaximum: next.dailyMaximum,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      },
    } }).catch((error) => toast.error(error instanceof Error ? error.message : "Inbox Cleanup schedule could not be saved."));
  };

  const [notes, setNotes] = useState<string[]>(["Workspace ready — no campaign running"]);
  const [panel, setPanel] = useState<"none" | "bell" | "menu">(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("ec.refresh-ui-state") || "null");
      return saved?.panel === "menu" || saved?.panel === "bell" ? saved.panel : "none";
    } catch { return "none"; }
  });
  const [menuView, setMenuView] = useState<AppMenuView>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("ec.refresh-ui-state") || "null");
      const allowed = ["root","log","planner","settings","inboxCleanup","scope","history","notifications","campaignProtection","backgroundWorker","tools","appearance","subscription","accountDetails"];
      return allowed.includes(saved?.menuView) ? saved.menuView : "root";
    } catch { return "root"; }
  });
  const [subscriptionReturnTo, setSubscriptionReturnTo] = useState<"settings" | "accountDetails">("settings");
  const [accountInitialPage, setAccountInitialPage] = useState<"overview" | "changePassword" | "resetPassword">("overview");
  const [settingsSearch, setSettingsSearch] = useState("");
  // Remember the exact menu page that opened a feature studio. Returning from a
  // Settings > Feature Controls page must return to Feature Controls, not the
  // Settings landing page or the Workspace. The same preserves the root menu.
  const rememberMenuView = () => panel === "menu" ? menuView : null;
  const restoreMenuView = (destination: AppMenuView | null) => {
    if (!destination) return;
    setPanel("menu");
    setMenuView(destination);
  };
  const openFeatureStudio = (studio: "smartFill" | "tracker" | "planner" | "activity" | "sending" | "nightMode") => {
    setFeatureStudioReturnToMenuView(rememberMenuView());
    setFeatureStudio(studio);
    setPanel("none");
  };
  useEffect(() => {
    // Consume the one-shot UI snapshot written by the in-app Refresh action.
    // This restores the current destination (for example Settings) after the
    // updated app shell reloads instead of dumping the user into Workspace.
    try { sessionStorage.removeItem("ec.refresh-ui-state"); } catch {}
  }, []);
  useEffect(() => {
    if (!signedIn) {
      rexSearchResourcesRequestedRef.current = false;
      setRexSearchResources({ features: [], destinations: [] });
      return;
    }
    if (!settingsSearch.trim() || rexSearchResourcesRequestedRef.current) return;
    const requestUid = uid;
    rexSearchResourcesRequestedRef.current = true;
    void listRexSearchDestinations()
      .then(resources => {
        if (requestUid && uidRef.current === requestUid) setRexSearchResources(resources);
      })
      .catch(error => {
        console.warn("[Rex search] Could not load personal destinations; registered app destinations remain searchable.", error);
        if (requestUid && uidRef.current === requestUid) {
          rexSearchResourcesRequestedRef.current = false;
          setRexSearchResources({ features: [], destinations: [] });
        }
      });
  }, [signedIn, settingsSearch, uid]);

  const settingsSearchItems: Array<[string, string, typeof menuView, string]> = [
    ["Duplicate-send protection", "Permanent duplicate protection and Gmail rotation", "campaignProtection", "duplicate duplicate protection permanent protection gmail rotation plan 3"],
    ["Background Worker", "Keep campaigns sending while the app is closed (all paid plans)", "backgroundWorker", "background worker railway server closed app offline promaxx keep sending"],
    ["Sending sounds", "Feature Controls / Notifications & Sounds", "notifications", "sound sounds sending send air swish notification audio ringtone"],
    ["Saved recipient lists", "Saved email sets", "history", "history smart fill saved sets email"],
    ["Feature Controls", "Smart Fill, tracker, planner and sending modes", "tools", "tools visibility tracker planner sending modes"],
    ["Ambient Effects", "Animated edge lighting, colours, speed and coverage", "tools", "ambient effects night mode light edge glow animation colour color speed coverage"],
    ["Appearance Studio", "Colours, type, shape and density", "appearance", "workspace appearance interface customization theme colour colors typography font shape density layout"],
    ["Subscription", "Current plan, billing and subscription expiry date", "subscription", "subscription plan billing upgrade payment expiry end date"],
    ["Account Management", "Google login email, change password, reset password and account deletion", "accountDetails", "account account management profile email google change password reset password delete account"],
    ["Change Password", "Verify your current password and choose a new password", "accountDetails", "change password current old password update security"],
    ["Reset Password", "Verify your email and set a new password when you do not know the current one", "accountDetails", "reset password forgot password email code otp verification"],
    ["Delete Account", "Open the account removal option and review its confirmation process", "accountDetails", "delete account permanent remove account deletion"],
  ];
  const applicationSearchExtras = [
    ...rexSearchResources.features.map(item => ({
      place: "rex-feature-" + item.id,
      label: item.name,
      purpose: item.description || "User-created Rex dynamic feature " + item.slug,
      kind: "page" as const,
      aliases: [item.slug, "custom feature", "dynamic feature"],
    })),
    ...rexSearchResources.destinations.map(item => ({
      place: "rex-destination-" + item.id,
      label: item.name,
      purpose: item.description || "User-created personal workspace destination",
      kind: "page" as const,
      aliases: ["personal destination", "saved destination"],
    })),
  ];
  const applicationSearchResults = searchApplicationCatalog(settingsSearch, 24, [
    ...settingsSearchItems.map(([label, description, , keywords]) => ({
      place: "settings-search-" + label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      label,
      purpose: description,
      parent: "settings",
      kind: "settings" as const,
      aliases: keywords.split(/\s+/),
    })),
    ...applicationSearchExtras,
  ]);
  // Workspace Inbox badge is persisted per signed-in owner. A homepage refresh
  // restores the pending count; only opening the Inbox acknowledges the batch.
  const [inboxNoticeCount, setInboxNoticeCount] = useState(0);
  const [inboxNewArrival, setInboxNewArrival] = useState(false);
  const inboxKnownMessageIdsRef = useRef<Set<string> | null>(null);
  const inboxWatcherBusyRef = useRef(false);
  useEffect(() => {
    if (!signedIn || !profiles.length) return;
    let cancelled = false;
    const checkInbox = async () => {
      if (cancelled || inboxWatcherBusyRef.current || document.hidden) return;
      inboxWatcherBusyRef.current = true;
      try {
        // Watch EVERY connected Gmail account (not just the first): the
        // account used for sending may not be profiles[0]. The light check
        // fetches only newest message IDs — no previews/bodies — so running
        // it every minute for all accounts stays fast and reliable.
        const { checkProfessionalInboxArrivals } = await import("@/lib/professional-mailbox.functions");
        const result = await checkProfessionalInboxArrivals({ data: {} }) as { accounts?: Array<{ profileId?: string; account?: string; ids?: string[] }> };
        if (cancelled) return;
        const currentIds = new Set<string>();
        for (const account of result?.accounts ?? []) {
          for (const id of account?.ids ?? []) currentIds.add(String(id));
        }
        if (currentIds.size === 0) return;
        const userId = uidRef.current;
        if (!userId) return;
        let knownIds = inboxKnownMessageIdsRef.current;
        if (knownIds == null) {
          const { data: saved, error } = await supabase
            .from("inbox_notification_state")
            .select("known_message_ids,pending_count")
            .eq("user_id", userId)
            .maybeSingle();
          if (error) throw error;
          if (cancelled) return;
          if (saved) {
            knownIds = new Set<string>();
            for (const value of Array.isArray(saved.known_message_ids) ? saved.known_message_ids.map(String) : []) {
              knownIds.add(value);
              // Legacy rows stored bare Gmail IDs (first account only). Also
              // register each bare ID under every current account so the
              // old baseline keeps suppressing alerts after this upgrade.
              if (!value.includes(":")) {
                for (const account of result?.accounts ?? []) {
                  if (account?.profileId) knownIds.add(`${account.profileId}:${value}`);
                }
              }
            }
            inboxNoticeCountRef.current = Number(saved.pending_count) || 0;
            setInboxNoticeCount(inboxNoticeCountRef.current);
            setInboxNewArrival(inboxNoticeCountRef.current > 0);
          } else {
            // First-time baseline: don't alert for mail that existed before setup.
            knownIds = currentIds;
          }
          inboxKnownMessageIdsRef.current = knownIds;
        }
        const arrived = [...currentIds].filter((id) => !knownIds!.has(id)).length;
        for (const id of currentIds) knownIds!.add(id);
        if (arrived > 0) {
          const nextCount = inboxNoticeCountRef.current + arrived;
          inboxNoticeCountRef.current = nextCount;
          setInboxNoticeCount(nextCount);
          setInboxNewArrival(true);
          try { playSound("message"); } catch {}
          try { vibrate([40, 60, 40]); } catch {}
          try { showSystemNotification("New email in your Inbox", arrived + " new message(s) received."); } catch {}
        }
        const { error: saveError } = await supabase.from("inbox_notification_state").upsert({
          user_id: userId,
          known_message_ids: [...knownIds!].slice(-2000),
          pending_count: inboxNoticeCountRef.current,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });
        if (saveError) throw saveError;
      } catch (error) {
        console.warn("[Inbox] Notification state could not be synchronized.", error);
      } finally {
        inboxWatcherBusyRef.current = false;
      }
    };
    void checkInbox();
    const timer = window.setInterval(() => { void checkInbox(); }, 60_000);
    const onVisible = () => { if (!document.hidden) void checkInbox(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [signedIn, profiles]);
  const [inboxOpen, setInboxOpen] = useState(false);
  const inboxNoticeCountRef = useRef(0);
  useEffect(() => { inboxNoticeCountRef.current = inboxNoticeCount; }, [inboxNoticeCount]);
  useEffect(() => {
    if (!inboxOpen) return;
    // Viewing the Inbox acknowledges only this alert batch, never Gmail read state.
    inboxNoticeCountRef.current = 0;
    setInboxNoticeCount(0);
    setInboxNewArrival(false);
    const userId = uidRef.current;
    if (userId) {
      void supabase.from("inbox_notification_state").update({
        pending_count: 0,
        updated_at: new Date().toISOString(),
      }).eq("user_id", userId).then(({ error }) => {
        if (error) console.warn("[Inbox] Viewed notification could not be saved.", error);
      });
    }
  }, [inboxOpen]);
  // Live Professional Inbox selection, published up so Rex can prepare a
  // mailbox approval card for the exact messages the owner selected there.
  // This is read-only context for Rex; execution still requires the tapped
  // Approve & Execute receipt in the Rex mailbox executor.
  const [mailboxRexContext, setMailboxRexContext] = useState<{
    profileId: string;
    folder: string;
    selectedIds: string[];
    selectedCount: number;
    openMessageId: string | null;
    folderTotal: number;
    unreadCount: number;
    loadedCount: number;
    updatedAt: number;
  } | null>(null);
  const [planner, setPlanner] = useState<PlannerItem[]>([]);
  const [smartFillHistory, setSmartFillHistory] = useState<SmartFillSet[]>([]);

  const [confirming, setConfirming] = useState<
    | { kind: "profile"; id: string; email: string }
    | { kind: "duplicate" | "risky"; count: number }
    | { kind: "cleanup"; duplicate: number; risky: number }
    | { kind: "erase" }
    | {
        kind: "setting";
        setting: "sounds" | "sendingSound" | "vibration" | "activityRecording";
        title: string;
        body: string;
      }
    | null
  >(null);
  const [cleanupHandled, setCleanupHandled] = useState(false);
  const [eraseRequest, setEraseRequest] = useState<{ status: "countdown"; requested_at: string; expires_at: string } | null>(null);
  const [eraseStatusChecked, setEraseStatusChecked] = useState(false);
  const [eraseNow, setEraseNow] = useState(Date.now());
  const [eraseBusy, setEraseBusy] = useState(false);
  const [confirmEraseCancelOpen, setConfirmEraseCancelOpen] = useState(false);
  const [eraseWarningOpen, setEraseWarningOpen] = useState(false);
  const [accountDeleteWarningOpen, setAccountDeleteWarningOpen] = useState(false);
  const [accountDeleteCodeOpen, setAccountDeleteCodeOpen] = useState(false);
  const [accountDeleteCode, setAccountDeleteCode] = useState("");
  const accountDeleteAutoVerifyRef = useRef("");
  const [accountDeleteBusy, setAccountDeleteBusy] = useState(false);
  const [confirmAccountDeleteCancelOpen, setConfirmAccountDeleteCancelOpen] = useState(false);
  const [accountDeletePending, setAccountDeletePending] = useState<{ requested_at: string; scheduled_delete_at: string; source: string } | null>(null);
  const [accountDeleteNow, setAccountDeleteNow] = useState(Date.now());

  async function sendAccountDeletionCode() {
    if (!uid || !userEmail) {
      toast.error("Your signed-in email could not be confirmed. Please refresh and try again.");
      return;
    }
    setAccountDeleteBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: userEmail.trim().toLowerCase(),
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setAccountDeleteWarningOpen(false);
      setAccountDeleteCode("");
      setAccountDeleteCodeOpen(true);
      toast.success("A 6-digit confirmation code was sent to your account email.");
    } catch (error) {
      console.error("[account-delete] OTP send failed:", error);
      toast.error(error instanceof Error ? error.message : "We could not send the confirmation code. Please try again.");
    } finally {
      setAccountDeleteBusy(false);
    }
  }

  async function requestPermanentAccountDeletion() {
    if (!uid || !userEmail || !/^\d{6}$/.test(accountDeleteCode)) {
      toast.error("Enter the complete 6-digit email verification code.");
      return;
    }
    setAccountDeleteBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: userEmail.trim().toLowerCase(),
        token: accountDeleteCode,
        type: "email",
      });
      if (verifyError) throw verifyError;
      const { data, error } = await (supabase as any).rpc("request_account_deletion");
      if (error) throw error;
      setAccountDeletePending({
        requested_at: data?.requested_at ?? new Date().toISOString(),
        scheduled_delete_at: data?.scheduled_delete_at ?? new Date(Date.now() + 15 * 86400000).toISOString(),
        source: "user_requested",
      });
      setAccountDeleteCodeOpen(false);
      setAccountDeleteCode("");
      const deadline = data?.scheduled_delete_at ? new Date(data.scheduled_delete_at).toLocaleString() : "in 15 days";
      toast.success("Account deletion is now pending", {
        description: "Your account stays signed in and usable for 15 days. Signing in alone does not cancel deletion; tap Keep My Account if you change your mind. Scheduled for " + deadline + ".",
      });
    } catch (error) {
      console.error("[account-delete] Confirmation failed:", error);
      toast.error(error instanceof Error ? error.message : "The code could not be verified or deletion could not be scheduled. Nothing was deleted.");
    } finally {
      setAccountDeleteBusy(false);
    }
  }

  // Automatically validate a complete code when the browser/phone autofills it.
  // Each code is attempted only once automatically; the manual button remains available.
  useEffect(() => {
    if (!accountDeleteCodeOpen || accountDeleteCode.length !== 6 || accountDeleteBusy) return;
    if (accountDeleteAutoVerifyRef.current === accountDeleteCode) return;
    accountDeleteAutoVerifyRef.current = accountDeleteCode;
    void requestPermanentAccountDeletion();
  }, [accountDeleteCode, accountDeleteCodeOpen, accountDeleteBusy]);

  async function cancelPendingAccountDeletion() {
    setAccountDeleteBusy(true);
    try {
      const { error } = await (supabase as any).rpc("cancel_account_deletion");
      if (error) throw error;
      setAccountDeletePending(null);
      setConfirmAccountDeleteCancelOpen(false);
      toast.success("Deletion cancelled — your account will be kept.");
    } catch (error) {
      console.error("[account-delete] Cancellation failed:", error);
      toast.error("We could not cancel the pending deletion. Please retry.");
    } finally {
      setAccountDeleteBusy(false);
    }
  }

  useEffect(() => {
    if (!uid) {
      setAccountDeletePending(null);
      return;
    }
    let active = true;
    const refreshPendingDeletion = async () => {
      const { data, error } = await (supabase as any).from("account_deletion_requests")
        .select("requested_at, scheduled_delete_at, source, status")
        .eq("user_id", uid)
        .eq("status", "pending")
        .maybeSingle();
      if (active && !error) setAccountDeletePending(data ?? null);
    };
    void refreshPendingDeletion();
    const ticker = window.setInterval(() => setAccountDeleteNow(Date.now()), 1000);
    const poll = window.setInterval(() => { void refreshPendingDeletion(); }, 15000);
    return () => {
      active = false;
      window.clearInterval(ticker);
      window.clearInterval(poll);
    };
  }, [uid]);

  useEffect(() => {
    const openEraseData = () => {
      setMenuView("settings");
      setPanel("menu");
      setEraseWarningOpen(true);
    };
    window.addEventListener("ec-open-erase-data", openEraseData);
    return () => window.removeEventListener("ec-open-erase-data", openEraseData);
  }, []);
  const [eraseImpactExpanded, setEraseImpactExpanded] = useState(false);
  const [guide, setGuide] = useState<{ msg: string; target: "recipients" | "profiles" } | null>(
    null,
  );

  const recipientsRef = useRef<HTMLElement | null>(null);
  const profilesRef = useRef<HTMLElement | null>(null);

  /**
   * Only genuinely important system events reach the notification centre, and
   * each kind can be switched off in Notifications & Sounds.
   */
  const log = useCallback(
    (msg: string, kind?: NotificationKind) => {
      // Activity history and alerts are independent controls: disabling history
      // must not silently disable campaign sounds or phone notifications.
      if (settings.activityRecording) setNotes((n) => [msg, ...n].slice(0, 10));

      // Persist a privacy-minimised event signal for Rex's live operations feed.
      // Do not store message bodies, recipient addresses, tokens, or raw provider errors.
      if (uidRef.current && kind) {
        // rex_events is intentionally not writable from the browser. Record
        // this tenant-scoped, privacy-minimised event through the authenticated
        // server function instead of weakening the table's permissions.
        void recordWorkspaceEvent({ data: { kind, messageLength: msg.length } }).catch(() => {
          console.warn("[Rex] Event telemetry could not be persisted.");
        });
      }

      if (!kind || !settings.notifications[kind]) return;
      void showSystemNotification("Elite Connectere", msg, true);
      if (kind === "campaignCompleted") {
        playAlarmRingtone(settings.alarmRingtone || settings.notificationSound, settings.sounds !== false);
        vibrate([80, 40, 80, 40, 80], settings.vibration !== false);
      } else {
        playSound(settings.notificationSound, settings.sounds !== false);
        vibrate([55, 45, 55], settings.vibration !== false);
      }
    },
    [settings],
  );

  useEffect(() => {
    if (planAlert) setNotes((n) => (n[0] === planAlert ? n : [planAlert, ...n].slice(0, 10)));
    if (planAlert) {
      playSound("warning", settings.sounds !== false);
      vibrate([55, 45, 55], settings.vibration !== false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planAlert]);
  useEffect(() => {
    if (celebrate) {
      playSound("unlock", settings.sounds !== false);
      vibrate([45, 35, 45], settings.vibration !== false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrate]);
  function requestSettingOff(setting: "sounds" | "sendingSound" | "vibration" | "activityRecording") {
    const copy = {
      sounds: ["Turn off notification sounds?", "You will no longer hear notification, chat, or alert tones. Sending sound has its own separate control."],
      sendingSound: ["Turn off sending sound?", "You will no longer hear the confirmation swoosh after an email is sent."],
      vibration: ["Turn off vibration?", "You will no longer receive haptic feedback for alerts and confirmations."],
      activityRecording: ["Stop activity recording?", "New workspace events will no longer appear in Activity History."],
    } as const;
    const [title, body] = copy[setting];
    setConfirming({ kind: "setting", setting, title, body });
  }

  // Keep the inbox listener active for every signed-in participant. Existing
  // conversations must still notify a Hotspot member even if entitlement UI
  // is refreshing; Supabase RLS limits realtime rows to their own connections.
  const chatHub = useChatHub({
    enabled: signedIn,
    activeConnectionId: chatOpen ? activeChat : null,
    sounds: settings.sounds !== false && settings.chatSounds !== false,
    notify: (kind, text) => {
      log(text, kind);
      if (settings.notifications[kind] !== false) toast(text);
    },
  });

  /* ---- customer-facing guidance: scroll + highlight the exact control ---- */
  function guideTo(target: "recipients" | "profiles", msg: string) {
    setGuide({ target, msg });
    toast.error(msg);
    const el = target === "recipients" ? recipientsRef.current : profilesRef.current;
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => setGuide(null), 3000);
  }

  // While the workspace menu is open, any interaction outside its panel closes it.
  // Keep menu controls usable and preserve the hamburger's second-tap toggle.
  useEffect(() => {
    if (panel !== "menu") return;
    const isInsideMenuOrTrigger = (event: Event) => {
      // A confirmation dialog opened from Settings is part of the current
      // settings flow. Interacting with it must not dismiss the menu behind it.
      if (document.querySelector('[aria-modal="true"]')) return true;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      const target = event.target instanceof Element ? event.target : null;
      return path.some((node) => node instanceof Element && (
        node.matches('[data-ec-menu-scroll="true"]') ||
        node.matches('[data-tour="menu"]') ||
        !!node.closest('[data-ec-menu-scroll="true"]') ||
        !!node.closest('[data-tour="menu"]')
      )) || !!target?.closest('[data-ec-menu-scroll="true"], [data-tour="menu"]');
    };
    const closeFromOutside = (event: Event) => {
      if (isInsideMenuOrTrigger(event)) return;
      setPanel("none");
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (document.querySelector('[aria-modal="true"]')) return;
        setPanel("none");
        return;
      }
      if (!isInsideMenuOrTrigger(event)) setPanel("none");
    };
    document.addEventListener("pointerdown", closeFromOutside, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", closeFromOutside, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [panel]);

  function openMenu() {
    setMenuView("root");
    setPanel((p) => (p === "menu" ? "none" : "menu"));
  }

  function switchMode(next: "standard" | "elite" | "group") {
    if (next === mode || phase !== "idle") return;
    if (engine === "sending") {
      toast.info("Pause the active campaign before switching sending modes. Its saved recipient progress and Gmail usage will carry across when you resume.");
      return;
    }
    if ((next === "elite" || next === "group") && entitlements && !entitlements.premium && !entitlements.trialActive && !entitlements.communityPromo) {
      askUpgrade("Your 5-day Elite Engine free trial has ended. Subscribe to keep using Elite Engine.");
      return;
    }
    setPhase("out");
    window.setTimeout(() => {
      setMode(next);
      setPhase("in");
      window.setTimeout(() => setPhase("idle"), 520);
    }, 460);
  }

  // Restore a saved single-mode preference on reload. "Both" keeps the user's
  // last active mode; a locked Elite Engine preference is safely returned to Standard.
  useEffect(() => {
    if ((mode === "elite" || mode === "group") && entitlements && !entitlements.premium && !entitlements.trialActive && !entitlements.communityPromo) {
      setMode("standard");
      if (settings.sendingMode === "elite" || settings.sendingMode === "group") updateSettings({ sendingMode: "standard" });
      return;
    }
    if (settings.sendingMode === "standard") {
      if (mode !== "standard") setMode("standard");
      return;
    }
    if (settings.sendingMode === "group") {
      if (entitlements && !entitlements.premium && !entitlements.trialActive && !entitlements.communityPromo) {
        setMode("standard");
        updateSettings({ sendingMode: "standard" });
        return;
      }
      if (mode !== "group") setMode("group");
      return;
    }
    if (settings.sendingMode === "both" && mode === "group") {
      if (!entitlements) return;
      const canUseElite = entitlements.premium || entitlements.trialActive || entitlements.communityPromo;
      setMode(canUseElite ? "elite" : "standard");
      return;
    }
    if (settings.sendingMode === "elite") {
      if (entitlements && !entitlements.premium && !entitlements.trialActive && !entitlements.communityPromo) {
        setMode("standard");
        updateSettings({ sendingMode: "standard" });
        return;
      }
      if (mode !== "elite") setMode("elite");
    }
  }, [settings.sendingMode, mode, entitlements?.premium, entitlements?.trialActive, entitlements?.communityPromo]);

  function statusOf(p: GmailProfile): "ACTIVE" | "STANDBY" | "EXHAUSTED" {
    if (p.exhausted) return "EXHAUSTED";
    return p.id === activeProfileId ? "ACTIVE" : "STANDBY";
  }

  useEffect(() => {
    setAccepted(readOnboarding() === TERMS_VERSION);
  }, []);

  useEffect(() => {
    if (!uid) {
      setEraseRequest(null);
      setEraseStatusChecked(true);
      return;
    }
    let active = true;
    setEraseStatusChecked(false);
    void (supabase as any).from("user_data_erasure_requests")
      .select("status, requested_at, expires_at")
      .eq("user_id", uid)
      .maybeSingle()
      .then(({ data, error }: { data: { status: string; requested_at: string; expires_at: string } | null; error: unknown }) => {
        if (!active) return;
        if (error) {
          console.warn("Could not restore the erasure countdown; allowing the workspace to open while the status service recovers.", error);
          setEraseRequest(null);
          setEraseNow(Date.now());
          setEraseStatusChecked(true);
          return;
        }
        setEraseRequest(data?.status === "countdown" ? data as { status: "countdown"; requested_at: string; expires_at: string } : null);
        setEraseNow(Date.now());
        setEraseStatusChecked(true);
      });
    return () => { active = false; };
  }, [uid]);

  useEffect(() => {
    if (!eraseRequest || !uid) return;
    setEraseNow(Date.now());
    let lastStatusCheck = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      setEraseNow(now);
      // Keep other open tabs in sync if the owner cancels or confirms elsewhere.
      if (now - lastStatusCheck >= 10000) {
        lastStatusCheck = now;
        void (supabase as any).from("user_data_erasure_requests")
          .select("status, requested_at, expires_at")
          .eq("user_id", uid)
          .maybeSingle()
          .then(({ data, error }: { data: { status: string; requested_at: string; expires_at: string } | null; error: unknown }) => {
            if (!error) {
              setEraseRequest(data?.status === "countdown" ? data as { status: "countdown"; requested_at: string; expires_at: string } : null);
            }
          });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [eraseRequest?.expires_at, uid]);

  /* ---- restore personal workspace from this device only ---- */
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setSettings(loadSettings(uid));
    if (!uid) return () => { cancelled = true; };

    const restore = () => {
      const snapshot = loadWorkspace(uid);
      if (cancelled) return;
      if (snapshot) {
        if (snapshot.mode) setMode(snapshot.mode);
        if (snapshot.workspaceCampaignInstanceKey) persistentWorkspaceCampaignInstanceKeyRef.current = snapshot.workspaceCampaignInstanceKey;
        if (snapshot.workspaceCampaignId) persistentWorkspaceCampaignIdRef.current = snapshot.workspaceCampaignId;
        if (typeof snapshot.raw === "string") setRaw(snapshot.raw);
        if (snapshot.recipients) setRecipients(snapshot.recipients.map((r) => ((r.status as string) === "invalid" ? { ...r, status: "risky" as const } : r)));
        // A validated list must never ask to validate again after refresh.
        // The small marker (written the moment validation finished) wins over
        // a stale/missing flag in the big snapshot; only Reset Workspace,
        // a fresh list, or erasure clears the marker.
        const validatedMarker = readValidatedMarker(uid);
        const restoredRecipients = Array.isArray(snapshot.recipients) ? snapshot.recipients : [];
        const markerProvesValidated = Boolean(validatedMarker && validatedMarker.count > 0 && restoredRecipients.length > 0);
        if (typeof snapshot.validated === "boolean") setValidated(snapshot.validated || markerProvesValidated);
        else if (markerProvesValidated) setValidated(true);
        if (typeof snapshot.editing === "boolean") setEditing(markerProvesValidated ? false : snapshot.editing);
        else if (markerProvesValidated) setEditing(false);
        if (snapshot.tab) setTab((snapshot.tab === "invalid" ? "risky" : snapshot.tab) as Status);
        // Rotation is opt-in. Ignore the old default-on snapshot unless the user explicitly enabled it.
        const rotationOptIn = localStorage.getItem(twoWayRotationPreferenceKey(uid)) === "1";
        setTwoWay(rotationOptIn && snapshot.twoWay === true);
        if (snapshot.tplA) setTplA(snapshot.tplA);
        if (snapshot.tplB) setTplB(snapshot.tplB);
        if (snapshot.tplC) setTplC(snapshot.tplC);
        if (snapshot.tplD) setTplD(snapshot.tplD);
        if (snapshot.tplE) setTplE(snapshot.tplE);
        setTemplateCount(Math.min(5, Math.max(2, Number(snapshot.templateCount) || 2)));
        if (Array.isArray(snapshot.generated)) {
          // Slim quota saves drop per-row subject/body (the queue is rebuilt
          // from the saved templates) so the validated list itself fits on
          // the device. Rebuild those rows here instead of showing an empty
          // queue for an already-validated list.
          const queueRowsStripped = snapshot.generated.length > 0 && snapshot.generated.every((row) => !String(row.body ?? "").trim());
          const restoredQueueRows = queueRowsStripped && restoredRecipients.length > 0
            ? snapshot.generated.map((row, index) => {
                const recipient = restoredRecipients[index] ?? restoredRecipients.find((r) => r.email.toLowerCase() === row.email.toLowerCase());
                const tpl = [snapshot.tplA, snapshot.tplB, snapshot.tplC, snapshot.tplD, snapshot.tplE].find(Boolean) ?? { subject: "", body: "" };
                const source: Recipient = recipient ?? { name: row.name, company: row.company, email: row.email, website: row.website ?? "", status: "valid", reason: "" };
                return {
                  ...row,
                  subject: row.subject ?? fill(tpl.subject, source),
                  body: row.body ?? fill(tpl.body, source),
                };
              })
            : snapshot.generated;
          generatedRef.current = restoredQueueRows;
          setGenerated(restoredQueueRows);
        }
        if (snapshot.campaignHistory) setCampaignHistory(snapshot.campaignHistory.slice(0, 5));
        const restoredRuns = Array.isArray(snapshot.campaignRuns) ? snapshot.campaignRuns.slice(0, 5) : [];
        setCampaignRuns(restoredRuns);
        // Resume recovery must not depend on optional local run-history metadata.
        // The queue + resume marker are the persisted execution state.
        const resumeRequested = localStorage.getItem(campaignResumeKey(uid)) === "1" || localStorage.getItem("ec-engine-resume") === "1";
        const resumable = restoredRuns.find((run) => run.status === "running" || run.status === "paused");
        const restoredQueue = Array.isArray(snapshot.generated) ? snapshot.generated : [];
        const restoredFrom = typeof snapshot.from === "number" ? snapshot.from : 1;
        const restoredTo = typeof snapshot.to === "number" ? snapshot.to : Number.MAX_SAFE_INTEGER;
        const hasPendingQueue = restoredQueue.some((row) =>
          !row.sent && !row.handedOff && !row.blocked && row.id >= restoredFrom && row.id <= restoredTo && Boolean(row.body?.trim())
        );
        if (resumeRequested) {
          if (resumable) activeCampaignIdRef.current = resumable.id;
          // Never discard the resume marker because a snapshot is partial or
          // the queue has not hydrated yet. The retry path waits for readiness.
          setEngine("paused");
          setAutoResumePending(true);
          try { localStorage.setItem(campaignResumeKey(uid), "1"); localStorage.removeItem("ec-engine-resume"); } catch {}
          if (!hasPendingQueue && !snapshot.workspaceCampaignId && !snapshot.workspaceCampaignInstanceKey) {
            console.warn("[Campaign] Resume marker found but the local campaign snapshot is incomplete; preserving it for recovery.");
          }
        }
        if (snapshot.sentRecipientEmails) { const history = snapshot.sentRecipientEmails.map((email) => email.trim().toLowerCase()).filter(Boolean); sentRecipientEmailsRef.current = new Set(history); setSentRecipientEmails(history); }
        if (snapshot.genTab) setGenTab(snapshot.genTab as "all" | "sent" | "pending");
        if (snapshot.delay) setDelay(snapshot.delay >= 3 && snapshot.delay <= 8 ? snapshot.delay : 3);
        if (snapshot.from) setFrom(snapshot.from);
        if (snapshot.to) setTo(snapshot.to === 50 ? 1000 : snapshot.to);
        if (snapshot.scope) setScope(snapshot.scope === 50 ? 1000 : snapshot.scope);
        if (snapshot.defaultScope) setDefaultScope(snapshot.defaultScope === 50 ? 1000 : snapshot.defaultScope);
        if (snapshot.planner) setPlanner(snapshot.planner);
        if (snapshot.notes?.length) setNotes(snapshot.notes.slice(0, 10));
        if (snapshot.smartFillHistory) setSmartFillHistory(snapshot.smartFillHistory);
        if (snapshot.activeProfileId) setActiveProfileId(snapshot.activeProfileId);
        if (typeof snapshot.cleanupHandled === "boolean") setCleanupHandled(snapshot.cleanupHandled);
      }
      setReady(true);
    };
    restore();
    return () => { cancelled = true; };
  }, [uid]);


  // The canonical Supabase campaign ledger is the source of truth for tracker
  // history. Restore it on every signed-in app load so completed Railway sends
  // survive closing the browser and the device-only 24-hour cache expiring.
  useEffect(() => {
    if (!ready || !signedIn || !uid) return;
    let cancelled = false;
    void getWorkspaceCampaignHistory({ data: {} }).then(async (result) => {
      if (cancelled) return;
      const cloudRuns = result.runs as CampaignExecution[];
      const cloudIds = new Set(cloudRuns.map((run) => run.id));
      setCampaignRuns((previous) => {
        const localOnly = previous.filter((run) => !cloudIds.has(run.id));
        return [...cloudRuns, ...localOnly].slice(0, 20);
      });
      setCampaignHistory((previous) => {
        const totals = new Map(previous.map((day) => [day.date, day.sent]));
        for (const day of result.days ?? []) {
          totals.set(day.date, Math.max(totals.get(day.date) ?? 0, Number(day.sent) || 0));
        }
        return [...totals.entries()].map(([date, sent]) => ({ date, sent }))
          .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
      });
      // Reconcile the visible browser recipient list against the exact same
      // campaign ID and recipient ledger used by Railway. This makes the main
      // SENT / PENDING / QUEUED figures reflect actual delivery, not stale drafts.
      const trackedCampaignId = persistentWorkspaceCampaignIdRef.current;
      const trackedRun = trackedCampaignId
        ? cloudRuns.find((run) => run.id === trackedCampaignId)
        : undefined;
      if (trackedRun) {
        const outcomes = trackedRun.recipients ?? [];
        const sentEmails = new Set(outcomes
          .filter((row) => row.status === "sent")
          .map((row) => row.email.trim().toLowerCase()));
        const reconciled = generatedRef.current.map((row) =>
          sentEmails.has(row.email.trim().toLowerCase()) ? { ...row, sent: true } : row
        );
        generatedRef.current = reconciled;
        setGenerated(reconciled);
        setWorkerCounts({
          campaignId: trackedRun.id,
          total: trackedRun.targetCount,
          sent: trackedRun.sentCount,
          pending: outcomes.filter((row) => row.status === "pending").length,
          sending: outcomes.filter((row) => row.status === "sending").length,
          uncertain: outcomes.filter((row) => row.status === "uncertain").length,
          status: trackedRun.status,
          lastError: null,
          senderEmail: trackedRun.senderEmail ?? null,
        });
        // A browser campaign left in server state "ready" was interrupted
        // without an intentional Pause/Cancel. Recover it even if iOS killed
        // the app before pagehide could write the local resume marker.
        if (trackedRun.serverStatus === "ready" && !isCampaignManuallyPaused(uid) && hasCampaignResumeMarker(uid) && autoResumePreferenceReady && autoResumeEnabled
          && !(eraseRequest && new Date(eraseRequest.expires_at).getTime() <= Date.now())) {
          persistentWorkspaceCampaignIdRef.current = trackedRun.id;
          activeCampaignIdRef.current = trackedRun.id;
          setEngine("paused");
          try { localStorage.setItem(campaignResumeKey(uid), "1"); } catch {}
          window.setTimeout(() => resumePausedCampaign("automatic"), 0);
        }
      } else if (trackedCampaignId) {
        // History is capped for the history screen. Fetch the selected campaign
        // directly so older campaigns still reconcile from the canonical ledger.
        const state = await getWorkspaceCampaignState({ data: { campaignId: trackedCampaignId } });
        if (cancelled) return;
        const statuses = new Map(state.recipients.map((row) => [row.email.trim().toLowerCase(), row.status]));
        const reconciled = generatedRef.current.map((row) => {
          const status = statuses.get(row.email.trim().toLowerCase());
          if (!status) return row;
          return {
            ...row,
            sent: status === "sent" ? true : row.sent,
            blocked: status !== "pending" && status !== "sent" ? true : false,
          };
        });
        generatedRef.current = reconciled;
        setGenerated(reconciled);
        setWorkerCounts({
          campaignId: trackedCampaignId,
          total: state.total,
          sent: state.sent,
          pending: state.pending,
          sending: state.sending,
          uncertain: state.uncertain,
          status: String(state.campaign.status),
          lastError: state.campaign.last_error ?? null,
          senderEmail: null,
        });
        if (state.campaign.status === "ready" && !isCampaignManuallyPaused(uid) && hasCampaignResumeMarker(uid) && autoResumePreferenceReady && autoResumeEnabled
          && !(eraseRequest && new Date(eraseRequest.expires_at).getTime() <= Date.now())) {
          persistentWorkspaceCampaignIdRef.current = trackedCampaignId;
          activeCampaignIdRef.current = trackedCampaignId;
          setEngine("paused");
          try { localStorage.setItem(campaignResumeKey(uid), "1"); } catch {}
          window.setTimeout(() => resumePausedCampaign("automatic"), 0);
        }
      } else {
        // No selected campaign: keep the latest summary for the tracker panel only.
        const latest = result.latestWorkerCounts;
        if (latest) {
          setWorkerCounts({
            campaignId: latest.campaignId,
            total: latest.total,
            sent: latest.sent,
            pending: latest.pending,
            sending: latest.sending,
            uncertain: latest.uncertain,
            status: latest.status,
            lastError: latest.lastError,
            senderEmail: latest.senderEmail ?? null,
          });
        }
      }
    }).catch((error) => {
      console.warn("[Campaign] Could not restore canonical campaign history.", error);
    });
    return () => { cancelled = true; };
  }, [ready, signedIn, uid, autoResumePreferenceReady, autoResumeEnabled, eraseRequest?.expires_at]);

  /* ---- subscription / trial state (server is authoritative) ---- */
  useEffect(() => {
    let cancelled = false;
    const refreshCompanyAccessAndNotices = async () => {
      try {
        const ent = await getEntitlements();
        if (cancelled) return;
        setEntitlements(ent);
        const { getMyCompanyNotifications, markMyCompanyNotificationsRead } = await import("@/lib/company-team.functions");
        const notices = await getMyCompanyNotifications();
        if (cancelled) return;
        const unread = notices.filter((notice: { read_at?: string | null }) => !notice.read_at);
        for (const notice of unread) toast.info(notice.title, { description: notice.body, duration: 8000 });
        if (unread.length) await markMyCompanyNotificationsRead();
      } catch (error) {
        console.warn("[Company] Could not refresh Company access or notifications.", error);
      }
    };
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session && !cancelled) await refreshCompanyAccessAndNotices();
    })();
    const onFocus = () => { if (signedIn) void refreshCompanyAccessAndNotices(); };
    const onVisibility = () => { if (document.visibilityState === "visible") onFocus(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [signedIn]);

  useEffect(() => {
  try {
    window.localStorage.setItem("ec.permanent-send-protection", JSON.stringify(permanentSendProtection));
    if (uid) window.localStorage.setItem(`ec.permanent-send-protection:${uid}`, String(permanentSendProtection));
  } catch { /* storage unavailable */ }
  }, [permanentSendProtection]);

  useEffect(() => {
  applyAppearance(settings, canCustomize);
    const root = document.documentElement;
  root.classList.toggle("night-mode-light", Boolean(settings.nightModeLight && canCustomize));
  root.dataset["nightAnimation"] = settings.nightModeAnimation;
  root.classList.toggle("ec-glass", canCustomize && settings.shapeMode === "glass-pill");
  root.dataset["shapeMode"] = canCustomize ? settings["shapeMode"] : "mixed";
  root.dataset["nightColor"] = settings["nightModeColor"];
  root.dataset["nightSpeed"] = settings["nightModeSpeed"];
  root.style.setProperty("--night-custom", settings.nightModeCustomColor);
  root.style.setProperty("--night-intensity", String(Math.max(1, settings.nightModeIntensity)));
  }, [settings, canCustomize]);

  /* ---- persist it again on every meaningful change ---- */
  useEffect(() => {
    if (!ready || !uid || erasingRef.current) return;
    const snapshot: WorkspaceSnapshot = {
      v: 1,
      mode: mode === "group" ? "group" : mode === "elite" ? "elite" : "standard",
      raw,
      recipients,
      validated,
      editing,
      tab,
      twoWay,
      tplA,
      tplB,
      tplC,
      tplD,
      tplE,
      templateCount,
      generated,
      genTab,
  delay,
  permanentSendProtection,
  from,
      to,
      scope,
      defaultScope,
      planner,
      notes,
      smartFillHistory,
      activeProfileId,
      cleanupHandled,
    sentRecipientEmails,
    campaignHistory,
    campaignRuns,
    workspaceCampaignInstanceKey: persistentWorkspaceCampaignInstanceKeyRef.current ?? undefined,
    workspaceCampaignId: persistentWorkspaceCampaignIdRef.current ?? undefined,
  };
    if (!ready || !uid || erasingRef.current) return;
    const persistImmediately = () => {
      // Personal workspace data is device-local. Do not read from or write to Supabase.
      // Flush the latest committed snapshot before iOS backgrounds or discards
      // the page, so validated recipients/results survive even if the 300ms
      // debounce has not fired yet (ported from fix/persist-validation-on-background).
      if (!erasingRef.current) saveWorkspace(snapshot, uid);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") persistImmediately();
    };
    const id = window.setTimeout(persistImmediately, 300);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", persistImmediately);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", persistImmediately);
    };
  }, [
    ready,
    uid,
    mode,
    raw,
    recipients,
    validated,
    editing,
    tab,
    twoWay,
    tplA,
    tplB,
    tplC,
    tplD,
    tplE,
    templateCount,
    generated,
    genTab,
    delay,
    from,
    to,
    scope,
    defaultScope,
    planner,
    notes,
    smartFillHistory,
    activeProfileId,
    cleanupHandled,
    sentRecipientEmails,
  campaignHistory,
    campaignRuns,
  ]);

  /* ---- connected Gmail profiles (server is authoritative) ---- */

  const applyProfiles = useCallback(
    (next: GmailProfile[]) => {
      setProfiles(next);
      setOffline(false);
      setActiveProfileId((current) => {
        const stillThere = next.some((p) => p.id === current && !p.exhausted);
        if (stillThere) return current;
        return next.find((p) => !p.exhausted)?.id ?? next[0]?.id ?? null;
      });
    },
    [],
  );

  const refreshProfiles = useCallback(async (): Promise<boolean> => {
    let session = null;
    try {
      session = await getWorkspaceDisplaySession();
    } catch (error) {
      console.warn("Could not resolve the locally saved workspace session.", error);
      setOffline(true);
      return false;
    }
    setSignedIn(Boolean(session));
    setUid(session?.user.id ?? null);
    setUserEmail(session?.user.email ?? null);
    const authUser = session?.user;
    const metadata = (authUser?.user_metadata ?? {}) as Record<string, unknown>;
    const googleIdentity = authUser?.identities?.find((identity) => identity.provider === "google");
    const identityData = (googleIdentity?.identity_data ?? {}) as Record<string, unknown>;
    const firstString = (...values: unknown[]) => values.find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() ?? null;
    setGoogleProfile({
      name: firstString(metadata["full_name"], metadata["name"], identityData["full_name"], identityData["name"]),
      avatarUrl: firstString(metadata["avatar_url"], metadata["picture"], identityData["avatar_url"], identityData["picture"]),
    });
    setAuthChecked(true);
    if (!session) {
      setProfiles([]);
      setOffline(false);
      return true;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      // Keep the account's locally saved workspace snapshot visible.
      // Gmail profiles and all server-backed actions remain unavailable offline.
      setOffline(true);
      return false;
    }
    try {
      const res = await listGmailProfiles();
      applyProfiles(res.profiles);
      return true;
    } catch (error) {
      console.error("[Workspace] Could not refresh Gmail profiles.", error);
      // Keep the workspace and the connected profiles exactly as they are.
      setOffline(true);
      return false;
    }
  }, [applyProfiles]);

  useEffect(() => {
    void refreshProfiles();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") return;
      if (event === "SIGNED_OUT") {
        setAutoResumePending(false);
        setEngine("idle");
        setScout(false);
        if (uidRef.current) {
          try { localStorage.removeItem(campaignResumeKey(uidRef.current)); } catch {}
        }
        finishCampaignRun("stopped");
        activeCampaignIdRef.current = null;
      }
      void refreshProfiles();
    });
    return () => data.subscription.unsubscribe();
  }, [refreshProfiles]);

  /* reconnect reconciliation when the network comes back */
  useEffect(() => {
    if (!uid) return;
    let disposed = false;
    let pinging = false;
    const pingPresence = async () => {
      if (disposed || pinging || document.visibilityState !== "visible" || !navigator.onLine) return;
      pinging = true;
      try {
        await presencePing({ data: { userAgent: navigator.userAgent, platform: navigator.platform } });
      } catch (error) {
        console.warn("[Presence] Could not refresh live presence.", error);
      } finally {
        pinging = false;
      }
    };
    void pingPresence();
    const timer = window.setInterval(() => void pingPresence(), 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") void pingPresence(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [uid]);
  useEffect(() => {
    const onOnline = () => void refreshProfiles();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [refreshProfiles]);

  const [needsReconnect, setNeedsReconnect] = useState<Record<string, boolean>>({});

  async function connectGmail() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setConnectNote("Sign in first — your Gmail connections are stored against your account.");
      void navigate({ to: "/auth" });
      return;
    }
    const limit = entitlements?.profileLimit ?? 10;
    if (profiles.length >= limit) {
      askUpgrade(`You've connected ${limit} of ${limit} Gmail profiles on your plan. Upgrade to add more.`);
      return;
    }
    setGmailBusy(true);
    setConnectNote("");
    try {
      const result = await connectGmailAccount();
      if (result.locked) {
        askUpgrade(
          result.reason === "trial_expired"
            ? "Your 5-day Elite Engine free trial has ended. Subscribe to keep using Elite Engine."
            : result.reason === "profile_limit"
              ? `You've connected ${result.limit} of ${result.limit} Gmail profiles on your plan. Upgrade to add more.`
              : "The free trial allows 5 Gmail profiles per day, and today's are used. Disconnecting doesn't free one up. Subscribe to connect more.",
        );
        return;
      }
      applyProfiles(result.profiles);
      if (result.reason === "limit_reached") {
        askUpgrade("Your plan's Gmail profile limit is reached. Upgrade to add more.");
      } else if (result.reason === "no_send_scope") {
        setConnectNote("Google didn't allow sending. Connect again and tick the “Send email” permission.");
      } else if (result.reason === "no_identity") {
        setConnectNote("Google did not confirm that address. Try connecting it again.");
      } else {
        setConnectNote("");
        toast.success("Gmail profile connected successfully", { description: result.email ?? undefined });
        const match = result.profiles.find((p) => p.email === result.email);
        if (match) setNeedsReconnect((m) => ({ ...m, [match.id]: false }));
        log(`Gmail profile connected — ${result.email}`, "gmailAuth");
      }
      setSelectorOpen(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Google connection failed.";
      setConnectNote(msg);
      toast.error(msg);
      log(`Gmail connection failed — ${msg}`, "gmailAuth");
    } finally {
      setGmailBusy(false);
    }
  }

  async function testProfile(id: string, email: string) {
    setGmailBusy(true);
    try {
      const r = await testGmailProfile({ data: { profileId: id } });
      if (r.ok) {
        setNeedsReconnect((m) => ({ ...m, [id]: false }));
        toast.success(`Test email sent from ${email}`, { description: "Check that inbox." });
      } else if (r.reason === "reconnect") {
        setNeedsReconnect((m) => ({ ...m, [id]: true }));
        toast.error("This Gmail's access has expired. Tap Reconnect.");
      } else {
        toast.error("The test email could not be sent. Try again shortly.");
      }
    } catch {
      toast.error("The test email could not be sent. Try again shortly.");
    } finally {
      setGmailBusy(false);
    }
  }

  async function disconnectProfile(id: string, email: string) {
    setConfirming(null);
    setGmailBusy(true);
    try {
      const res = await disconnectGmailProfile({ data: { profileId: id } });
      applyProfiles(res.profiles);
      log(`Gmail profile disconnected — ${email}`, "gmailDisconnected");
    } catch (error) {
      console.error(error);
      setConnectNote("That profile could not be disconnected right now. Try again in a moment.");
    } finally {
      setGmailBusy(false);
    }
  }

  const valid = useMemo(() => recipients.filter((r) => r.status === "valid"), [recipients]);
  const counts = {
    valid: valid.length,
    duplicate: recipients.filter((r) => r.status === "duplicate").length,
    risky: recipients.filter((r) => r.status === "risky").length,
    unverified: recipients.filter((r) => r.status === "unverified").length,
  };
  const sentCount = generated.filter((g) => g.sent).length;
  // Pending/Queued cover the whole current dataset — nothing is dropped unless the user removes it.
  const pending = validated ? Math.max(generated.length - sentCount, 0) : 0;
  // When this workspace is attached to a canonical cloud campaign, the cards
  // must show the same recipient ledger Railway updates, not the stale local
  // generated list. Local counts remain the fallback for browser-only sends.
  const cloudCampaignCounts = persistentWorkspaceCampaignIdRef.current &&
    workerCounts?.campaignId === persistentWorkspaceCampaignIdRef.current ? workerCounts : null;
  const displayedSentCount = cloudCampaignCounts ? cloudCampaignCounts.sent : sentCount;
  const displayedPendingCount = cloudCampaignCounts ? cloudCampaignCounts.pending : pending;

  function buildGenerated(list: Recipient[]) {
    const templates = [tplA, tplB, tplC, tplD, tplE].slice(0, templateCount);
    const availableTemplates = templates
      .map((template, index) => ({ template, slot: ["A", "B", "C", "D", "E"][index]! }))
      .filter(({ template }) => Boolean(template.body.trim()));
    const useRotation = mode !== "group" && twoWay && availableTemplates.length > 1;
    const fillGroup = (value: string) => value
      // Multi-Recipient mode sends one identical message to the whole audience. Resolve
      // legacy merge tags to neutral copy instead of exposing raw placeholders.
      .replace(/\{\{\s*name\s*\}\}|\{\s*name\s*\}/gi, "there")
      .replace(/\{\{\s*company\s*\}\}|\{\s*company\s*\}/gi, "your organisation")
      .replace(/\{\{\s*website\s*\}\}|\{\s*website\s*\}/gi, "");
    return list.map((r, i) => {
      const selected = useRotation
        ? availableTemplates[i % availableTemplates.length]!
        : (mode !== "group" && twoWay && availableTemplates.length === 1
          ? availableTemplates[0]!
          : { template: tplA, slot: "A" });
      const slot = selected.slot as Generated["template"];
      const tpl = selected.template;
      const complete = Boolean(tpl.body.trim());
      return {
        id: i + 1,
        email: r.email,
        name: r.name,
        company: r.company,
        website: r.website ?? "",
        websiteInsights: r.websiteInsights,
        template: slot,
        subject: complete ? (mode === "group" ? fillGroup(tpl.subject) : fill(tpl.subject, r)) : "",
        body: complete ? (mode === "group" ? fillGroup(tpl.body) : fill(tpl.body, r)) : "",
        sent: false,
      };
    });
  }

  function handleSmartFillClick() {
    smartFill();
  }

  async function handleRecipientFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (engine === "sending" || engine === "paused") {
      toast.error("Pause or stop the active campaign before replacing its recipient list.");
      return;
    }

    const lowerName = file.name.toLowerCase();
    const extension = lowerName.includes(".") ? (lowerName.split(".").pop() ?? "") : "";
    const mimeType = (file.type || "").toLowerCase();

    // Android providers sometimes remove or rewrite the original filename.
    // Identify Excel containers by reliable extension/MIME signals before text parsing.
    const excelExtensions = ["xlsx", "xls", "xlsm", "xlsb"];
    if (
      excelExtensions.includes(extension) ||
      mimeType.includes("spreadsheetml") ||
      mimeType.includes("ms-excel.sheet") ||
      mimeType.includes("excel.sheet")
    ) {
      toast.error("Excel spreadsheets (.xlsx / .xls) cannot be read directly. In Excel or Google Sheets, tap 'Export' or 'Save As' and choose CSV (.csv).");
      return;
    }

    // Reject known binary formats/media. Unknown names/MIME types are allowed
    // through to content-first parsing so Android document providers still work.
    const binaryExtensions = [
      "pdf", "zip", "rar", "tar", "gz", "7z", "png", "jpg", "jpeg",
      "gif", "webp", "mp4", "mp3", "doc", "docx", "exe", "apk"
    ];
    if (
      binaryExtensions.includes(extension) ||
      mimeType.startsWith("image/") ||
      mimeType.startsWith("video/") ||
      mimeType.startsWith("audio/") ||
      mimeType.includes("zip")
    ) {
      toast.error("Please choose a plain-text email list (.txt), CSV (.csv), or tab-separated list (.tsv).");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error("This list file is larger than 10 MB. Please split it into smaller files.");
      return;
    }

    try {
      const contents = await file.text();
      const extracted = parseRecipientFileText(contents);
      if (!extracted.length) {
        toast.error("No email addresses were found in that file. Please ensure it contains valid email addresses or an Email column.");
        return;
      }
      const importAccepted = importRecipientsIntoWorkspace(contents, file.name, true);
      if (!importAccepted) return;
      await validate(contents);
    } catch (error) {
      console.error("Recipient list file import failed", error);
      toast.error("The file could not be read. Please try a TXT or CSV email list.");
    }
  }

  /** Re-validating never touches the 24-hour Gmail trackers — only the list. */
  async function validateCore(rawOverride?: string): Promise<{ ok: boolean; valid: number; risky: number; unverified: number; duplicate: number }> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("You're offline — reconnect to validate recipients.");
      return { ok: false, valid: 0, risky: 0, unverified: 0, duplicate: 0 };
    }
    const validationSource = rawOverride ?? raw;
    if (!validationSource.trim() && recipients.length === 0) {
      guideTo("recipients", "Add some email addresses first — paste a list or use Smart Fill.");
      return { ok: false, valid: 0, risky: 0, unverified: 0, duplicate: 0 };
    }
    setValidationProgress({ label: "Reading recipient list", percent: 5 });
    const sourceText = validationSource.trim() || rexImportRawRef.current.trim();
    const parsed = sourceText ? parseRecipientFileText(sourceText) : recipients;
    setValidationProgress({ label: `Checking ${parsed.length.toLocaleString()} email addresses`, percent: 15 });
    const scanned = await enrichWithDomainScan(parsed);
    setValidationProgress({ label: "Classifying valid, risky and duplicate addresses", percent: 42 });
    const duplicates = scanned.filter((recipient) => recipient.status === "duplicate");
    let list = scanned.filter((recipient) => recipient.status !== "duplicate");

    // Website inspection is intentionally triggered ONLY by the literal {website}
    // merge tag in a campaign template. Validation by itself never visits websites.
    const websiteTagPattern = /\{\{\s*website\s*\}\}|\{\s*website\s*\}/i;
    const templatesUsedForGeneration = twoWay && mode !== "group"
      ? [tplA, tplB, tplC, tplD, tplE].slice(0, templateCount)
      : [tplA];
    const websiteTriggerPresent = templatesUsedForGeneration
      .some((template) => websiteTagPattern.test(template.subject) || websiteTagPattern.test(template.body));
    if (websiteTriggerPresent) {
      setValidationProgress({ label: "Checking verified website details", percent: 52 });
      const inspectable = list.filter((recipient) => recipient.status === "valid");
      if (inspectable.length) {
        try {
          const inspections = await inspectRecipientWebsites({
            data: {
              recipients: inspectable.map((recipient) => ({
                email: recipient.email,
                name: recipient.name,
                company: recipient.company,
                website: recipient.website ?? "",
              })),
            },
          });
          const byEmail = new Map(inspections.results.map((result) => [result.email.toLowerCase(), result]));
          list = list.map((recipient) => {
            const result = byEmail.get(recipient.email.toLowerCase());
            return result ? {
              ...recipient,
              website: result.website || recipient.website || "",
              websiteInsights: result.insights,
            } : recipient;
          });
          const inspectedCount = inspections.results.filter((result) => result.insights.status === "inspected").length;
          const unavailableCount = inspections.results.filter((result) => result.insights.status !== "inspected").length;
          const uniqueWebsiteCount = new Set(inspections.results.map((result) => result.website).filter(Boolean)).size;
          if (inspectedCount) toast.success(`Website trigger active: inspected ${inspectedCount} recipient(s) across ${uniqueWebsiteCount} unique website(s).`);
          if (unavailableCount) toast.info(`${unavailableCount} recipient website(s) were unavailable or missing. Verified domains remain available; no business details were invented.`);
        } catch (error) {
          console.error("Triggered website inspection failed", error);
          // Website enrichment is supplemental. Keep ordinary recipient validation usable
          // and leave {website} blank when no verified result is available.
          toast.warning("Website inspection is temporarily unavailable. Email validation will continue; no website findings were invented.");
        }
      }
    }
    if (duplicates.length) {
      archiveToVault(duplicates);
      toast.info(`${duplicates.length} duplicate row(s) were moved to Recipient Quarantine and excluded from sending.`);
    }
    if (list.length === 0) {
      toast.error(duplicates.length ? "No unique recipients remain. Duplicate addresses are safely stored in Recipient Quarantine." : "No usable recipient addresses were found. Check the list and try again.");
      return { ok: false, valid: 0, risky: 0, unverified: 0, duplicate: duplicates.length };
    }
  setValidationProgress({ label: "Checking saved delivery history", percent: 72 });
  const built = buildGenerated(list);
  const locallyCompleted = new Set(generated.filter((g) => g.sent).map(campaignMessageKey));
  const fingerprintKeys = new Map<string, string>();
  let durableCompleted = new Set<string>();
  try {
    const fingerprintRows = await Promise.all(built.map(async (g) => ({
      localKey: campaignMessageKey(g),
      fingerprint: g.body.trim() ? await deliveryFingerprint(g) : null,
    })));
    for (const row of fingerprintRows) if (row.fingerprint) fingerprintKeys.set(row.localKey, JSON.stringify([
      row.fingerprint.recipientEmail, row.fingerprint.subject, row.fingerprint.bodyHash,
    ]));
    const candidates = fingerprintRows.flatMap((row) => row.fingerprint ? [row.fingerprint] : []);
    // Chunk large campaigns so preflight remains reliable for lists in the thousands.
    const historyCalls = [];
    for (let index = 0; index < candidates.length; index += 1000) {
      historyCalls.push(findPreviouslyDeliveredMessages({ data: { candidates: candidates.slice(index, index + 1000) } }));
    }
    setValidationProgress({ label: `Checking ${candidates.length.toLocaleString()} delivery records`, percent: 86 });
    const historyBatches = await Promise.all(historyCalls);
    durableCompleted = new Set(historyBatches.flatMap((history) => history.matchedKeys));
  } catch (error) {
    console.error("Exact-delivery preflight failed", error);
    toast.warning("Validation succeeded, but saved delivery history could not be checked. Existing sends remain protected at send time.");
  }
  const handedOffKeys = new Set(generatedRef.current.filter((g) => g.handedOff).map(campaignMessageKey));
  const blockedKeys = new Set(generatedRef.current.filter((g) => g.blocked).map(campaignMessageKey));
  const nextGenerated = built.map((g) => ({ ...g,
    sent: locallyCompleted.has(campaignMessageKey(g)) || durableCompleted.has(fingerprintKeys.get(campaignMessageKey(g)) ?? ""),
    handedOff: handedOffKeys.has(campaignMessageKey(g)),
    blocked: blockedKeys.has(campaignMessageKey(g)),
  }));
  setRecipients(list);
    setValidated(list.length > 0);
    // Save the validated marker immediately (not via the 300ms debounced
    // snapshot): refresh or iOS killing the page right after validation
    // must still reopen on this validated list, never ask to validate again.
    if (list.length > 0) writeValidatedMarker(uid, list.length);
    setEditing(false);
    setTab("valid");
    // Exact prior deliveries were pre-marked before the execution queue is built.
    setGenerated(nextGenerated);
    setGenTab("all");
  // Start the selected range at the first recipient not already delivered this exact message.
  const firstPending = nextGenerated.find((g) => !g.sent && !g.handedOff && !g.blocked)?.id ?? 1;
  const resumeFromPending = nextGenerated.some((g) => g.sent || g.handedOff);
  setFrom(resumeFromPending ? firstPending : 1);
  setTo(Math.max(resumeFromPending ? firstPending : 1, Math.min(list.length, (resumeFromPending ? firstPending - 1 : 0) + Math.max(1, scope))));
  if (resumeFromPending) {
    const done = nextGenerated.filter((g) => g.sent).length;
    const handedOff = nextGenerated.filter((g) => g.handedOff).length;
    toast.info(`${done} recipients were confirmed sent and ${handedOff} were only handed off to the mail app. The queue starts at #${firstPending}; changing subject or body creates a new message.`);
  }
    setCleanupHandled(false);
    rememberSmartFillSet(list);
    const validCount = list.filter(r => r.status === "valid").length;
    const riskyCount = list.filter(r => r.status === "risky").length;
    const unverifiedCount = list.filter(r => r.status === "unverified").length;
    setValidationProgress({ label: "Validation complete", percent: 100 });
    toast.success(`Validation completed: ${validCount} valid, ${riskyCount} risky, ${unverifiedCount} unverified, ${duplicates.length} duplicate(s) quarantined.`);
    return { ok: true, valid: validCount, risky: riskyCount, unverified: unverifiedCount, duplicate: duplicates.length };
  }

  async function validate(rawOverride?: string): Promise<{ ok: boolean; valid: number; risky: number; unverified: number; duplicate: number }> {
    if (validationInFlightRef.current) {
      return { ok: false, valid: 0, risky: 0, unverified: 0, duplicate: 0 };
    }
    validationInFlightRef.current = true;
    setValidationProgress({ label: "Starting recipient validation", percent: 2 });
    // Keep the button visually unchanged for fast local validations. Only show
    // the spinner if domain verification is still running after a short delay.
    let showTimer: number | undefined;
    let validationFinished = false;
    showTimer = window.setTimeout(() => {
      if (!validationFinished) setValidating(true);
    }, 180);
    try {
      return await validateCore(rawOverride);
    } finally {
      validationFinished = true;
      if (showTimer !== undefined) window.clearTimeout(showTimer);
      setValidating(false);
      setValidationProgress(null);
      validationInFlightRef.current = false;
    }
  }

  /** Saved Recipient Lists keeps only the latest 3 genuine sets the user supplied. */
  function rememberSmartFillSet(list: Recipient[]) {
    if (list.length < 2) return;
    const emails = list.map((r) => r.email).join("\n");
    setSmartFillHistory((prev) => {
      if (prev[0]?.emails === emails) return prev;
      const name = `${list[0]?.company ?? "Leads"} set`;
      return [{ name, count: list.length, emails, savedAt: Date.now() }, ...prev].slice(0, 3);
    });
  }

  function smartFill() {
    const saved = smartFillHistory[0];
    if (!saved) {
      toast.info("No saved email list yet. Paste real recipients or save a list in Smart Fill Studio first.");
      setEditing(true);
      return;
    }
    const list = saved.emails.split("\n");
    // Scan what this account already sent so the run continues where it stopped.
    const alreadySent = new Set([
      ...generatedRef.current.filter((g) => g.sent).map((g) => g.email.trim().toLowerCase()),
      ...sentRecipientEmailsRef.current,
    ]);
    const sentCount = list.filter((e) => alreadySent.has(e.trim().toLowerCase())).length;
    const selectedListText = list.join("\n");
    const currentEmails = recipients.map((recipient) => recipient.email.trim().toLowerCase());
    const selectedEmails = list.map((email) => email.trim().toLowerCase());
    const sameValidatedList = validated && currentEmails.length === selectedEmails.length && currentEmails.every((email, index) => email === selectedEmails[index]);
    setRaw(selectedListText);
    if (!sameValidatedList) {
      // A different saved list is a genuinely different recipient set; retain
      // its validated status only when it is the exact currently validated set.
      clearValidatedMarker(uid);
      setRecipients([]);
      setValidated(false);
      setGenerated([]);
    }
    setEditing(!sameValidatedList);
    if (sentCount > 0) {
      const left = list.length - sentCount;
      toast.info(
        left > 0
          ? `${sentCount} already got this exact message (skipped on purpose). Validate / Execute continues with the next ${left} unsent. Change subject or body to message the others again.`
          : `All ${sentCount} already received this exact message. It will not send again. Change the subject or body for a new message, or use a different list. Reset only clears the workspace screen.`,
      );
    }
  }

  function exportCsv() {
    if (generated.length === 0) {
      toast.info("No generated campaign rows to export yet. Validate a list first.");
      return;
    }
    const rows = [
      ["id", "email", "subject", "template", "sent"],
      ...generated.map((g) => [
        String(g.id),
        g.email,
        `"${g.subject.replace(/"/g, '""')}"`,
        g.template,
        g.sent ? "sent" : "pending",
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "elite-connectere-campaign.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Reset Workspace — clears the working campaign, keeps saved app data. */
  function resetWorkspace() {
    // Reset is a deliberate workspace action: stop the same persisted campaign
    // before dropping its local pointer, so a worker cannot keep sending unseen.
    const campaignToCancel = persistentWorkspaceCampaignIdRef.current;
    if (campaignToCancel) {
      void cancelWorkspaceCampaign({ data: { campaignId: campaignToCancel } })
        .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Could not stop the saved campaign before reset."));
    }
    setWorkerDriven(false);
    workerDrivenRef.current = false;
    finishCampaignRun("stopped");
    // Deliberate Reset is the ONLY normal action that clears validation.
    // Remove the marker first so the persist effect's save of the emptied
    // workspace is not blocked by the restore-safety guard.
    clearValidatedMarker(uid);
    setRecipients([]);
    setRaw("");
    setValidated(false);
    setEditing(true);
    setGenerated([]);
    generatedRef.current = [];
    // Clear the editable campaign draft too; reset previously left old
    // subject/body text behind, so a fresh campaign inherited stale content.
    setTplA({ subject: "", body: "" });
    setTplB({ subject: "", body: "" });
    setTplC({ subject: "", body: "" });
    setTplD({ subject: "", body: "" });
    setTplE({ subject: "", body: "" });
    setTemplateCount(2);
    updateTwoWayRotation(false);
    setFrom(1);
    setTo(1000);
    setRangeConfirmOpen(false);
    rangeConfirmedRef.current = false;
    setScout(false);
    setEngine("idle");
    setAutoResumePending(false);
    try {
      if (uid) localStorage.removeItem(campaignResumeKey(uid));
      localStorage.removeItem("ec-engine-resume");
    } catch {}
    setNextInSec(null);
    setCleanupHandled(false);
    // Reset starts a new campaign identity; durable delivery history remains intact.
    persistentWorkspaceCampaignIdRef.current = null;
    persistentWorkspaceCampaignInstanceKeyRef.current = null;
    resumeReconciledCampaignIdRef.current = null;
    resumeReconciliationInProgressRef.current = false;
    activeCampaignIdRef.current = null;
    // Clear client-side send locks so a new campaign (new body/subject) can run.
    // Server Permanent Send Protection still blocks the EXACT same message only.
    claimedRef.current.clear();
    sentRecipientEmailsRef.current = new Set();
    setSentRecipientEmails([]);
  }

  async function startEraseCountdown() {
    if (!uid) {
      toast.error("Sign in to request account workspace erasure.");
      return;
    }
    setEraseBusy(true);
    try {
      const { data, error } = await (supabase as any).rpc("start_user_data_erasure");
      if (error) throw error;
      setEraseRequest(data as { status: "countdown"; requested_at: string; expires_at: string });
      setEraseWarningOpen(false);
      setEraseNow(Date.now());
      setConfirming(null);
      toast.success("30-minute erasure countdown started", {
        description: "You can continue using the workspace and cancel at any time before the final decision.",
      });
    } catch (error) {
      console.error(error);
      toast.error("The erasure countdown could not be started. Your data has not been changed.");
    } finally {
      setEraseBusy(false);
    }
  }

  async function cancelEraseCountdown() {
    setEraseBusy(true);
    try {
      const { error } = await (supabase as any).rpc("cancel_user_data_erasure");
      if (error) throw error;
      setEraseRequest(null);
      setConfirmEraseCancelOpen(false);
      toast.success("Erasure cancelled — your data is being kept.");
    } catch (error) {
      console.error(error);
      toast.error("The erasure request could not be cancelled. Please retry.");
    } finally {
      setEraseBusy(false);
    }
  }

  async function confirmEraseData() {
    if (!uid) {
      toast.error("Your session is unavailable. Sign in again before confirming.");
      return;
    }
    setEraseBusy(true);
    erasingRef.current = true;
    try {
      // Revoke connected Google grants through the existing server-side disconnect handler
      // before the encrypted connection records are removed by the database erasure transaction.
      const { profiles: currentProfiles } = await listGmailProfiles();
      for (const profile of currentProfiles) {
        await disconnectGmailProfile({ data: { profileId: profile.id } });
      }

      // Remove image objects while their message ownership rows still exist for Storage RLS.
      const { data: imageRows, error: imageQueryError } = await (supabase as any)
        .from("chat_messages")
        .select("image_path")
        .eq("sender_id", uid)
        .not("image_path", "is", null);
      if (imageQueryError) throw imageQueryError;
      const imagePaths: string[] = [...new Set<string>((imageRows ?? []).map((row: { image_path: string | null }) => row.image_path).filter((path: string | null): path is string => Boolean(path)))];
      if (imagePaths.length) {
        const { error: storageError } = await supabase.storage.from("chat-images").remove(imagePaths);
        if (storageError) throw storageError;
      }

      const { error } = await (supabase as any).rpc("confirm_user_data_erasure");
      if (error) throw error;

      // The server transaction preserves Master Login, billing, subscription entitlements,
      // send statistics and protected identity limits. Only personal workspace data is removed.
      setEngine("idle");
      setScout(false);
      setAutoResumePending(false);
      activeCampaignIdRef.current = null;
      try {
        localStorage.removeItem(campaignResumeKey(uid));
        localStorage.removeItem("ec-engine-resume");
      } catch {}
      setActiveProfileId(null);
      applyProfiles([]);
      setSettings(DEFAULT_SETTINGS);
      saveSettings(DEFAULT_SETTINGS, uid);
      resetTour();
      resetWorkspace();
      setPlanner([]);
      setSmartFillHistory([]);
      setQuarantineVault([]);
      setNotes([]);
      setScope(50);
      setDefaultScope(50);
      setCampaignHistory([]);
      setCampaignRuns([]);
      setSentRecipientEmails([]);
      sentRecipientEmailsRef.current = new Set();
      clearWorkspaceStorage(uid);
      try {
        localStorage.removeItem("ec.workspace.v2");
        localStorage.removeItem("ec.settings.v1");
        localStorage.removeItem("ec.quarantine-vault");
        localStorage.removeItem("ec.magic.pos.v2");
        localStorage.removeItem("ec.dyk.dismissed.v1");
        localStorage.removeItem("ec.dyk.lastShown.v1");
        localStorage.removeItem(`rex-last-conversation:${uid}`);
        localStorage.removeItem(`rex-new-chat:${uid}`);
        localStorage.removeItem(`ec.magic.manual-wheel-hint.v1:${uid}`);
        Object.keys(localStorage).filter((key) => key.startsWith("rex-approved-campaign:")).forEach((key) => localStorage.removeItem(key));
        sessionStorage.removeItem(`rex-live-session:${uid}`);
      } catch {}
      setPanel("none");
      setConfirming(null);
      setEraseRequest(null);
      toast.success("Personal workspace data erased", {
        description: "Your Master Login, payments, subscription, sending limits and protected usage statistics were preserved.",
      });
      window.setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      erasingRef.current = false;
      console.error(error);
      toast.error("Erasure could not be completed. No final confirmation was recorded; please retry or choose to keep your data.");
    } finally {
      setEraseBusy(false);
    }
  }

  /** Only ever runs after the user explicitly chose to remove these groups. */
  function removeStatuses(kinds: Recipient["status"][]) {
    const seenEmails = new Set<string>();
    const dropDupes = kinds.includes("duplicate");
    const removed = recipients.filter((r) => kinds.includes(r.status));
    archiveToVault(removed);
    const keep = recipients.filter((r) => {
      if (kinds.includes(r.status)) return false;
      const key = r.email.trim().toLowerCase();
      // Removing duplicates removes every repeat of an address, not just the label.
      if (dropDupes && seenEmails.has(key)) return false;
      seenEmails.add(key);
      return true;
    });
    const sent = new Set(generated.filter((g) => g.sent).map((g) => g.email.toLowerCase()));
    const nextGenerated = buildGenerated(keep).map((g) => ({ ...g, sent: sent.has(g.email.toLowerCase()) }));
    setRecipients(keep);
    setGenerated(nextGenerated);
    // The send engine reads this ref — update it now so a campaign started in the
    // same click can never pick up a removed address.
    generatedRef.current = nextGenerated;
    setTo((t) => Math.min(t, Math.max(keep.length, 1)));
  }

  function sendRiskyViaStandard() {
  const riskyRecipients = recipients.filter((r) => r.status === "risky");
  if (riskyRecipients.length === 0) {
    toast.info("No risky recipients to send.");
    return;
  }
  // Switch to Standard Mode (Mailto) so Elite Connectere Gmail accounts are completely protected
  switchMode("standard");
  setRecipients(riskyRecipients);
  const nextGen = buildGenerated(riskyRecipients);
  setGenerated(nextGen);
  generatedRef.current = nextGen;
  setFrom(1);
  setTo(riskyRecipients.length);
  setTab("risky");
  setCleanupHandled(true);
  setConfirming(null);
  log(`Queued ${riskyRecipients.length} risky recipients in Standard Mode (Mailto) — protects your Gmail reputation`);
  toast.success("Switched to Standard Mode", {
    description: `Loaded ${riskyRecipients.length} risky address(es) for safe manual sending without risking connected Gmail accounts.`,
  });
}

function removeCategory(kind: "duplicate" | "risky") {
    removeStatuses([kind]);
    setConfirming(null);
    setTab("valid");
    log(`Removed all ${kind} recipients from the list`);
  }

  function openMail(g: Generated) {
    if (g.sent || g.handedOff || g.blocked) return;
    const recipientStatus = recipients.find((recipient) => recipient.email.trim().toLowerCase() === g.email.trim().toLowerCase())?.status;
    if (recipientStatus === "unverified") {
      toast.warning("This recipient's domain could not be verified. Recheck the DNS result before opening a send draft.");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("You're offline — reconnect to send.");
      return;
    }
    const url = `mailto:${encodeURIComponent(g.email)}?subject=${encodeURIComponent(g.subject)}&body=${encodeURIComponent(g.body)}`;
    window.location.href = url;
    toast.info("Opening your mail app", { description: "Your device will open its configured email application." });
    setGenerated((prev) => prev.map((x) => (x.id === g.id ? { ...x, handedOff: true } : x)));
    recordCampaignRecipient(g.email, "handed_off", "The mail app was opened; delivery is not confirmed.", g.name);
  }

  /* live mirror of the queue so the scheduler never mutates state inside an updater */
  const generatedRef = useRef<Generated[]>([]);
  const rexImportRawRef = useRef<string>("");
  useEffect(() => {
    generatedRef.current = generated;
  }, [generated]);

  // Persist synchronously at lifecycle boundaries. The normal workspace save is
  // debounced; pagehide can terminate the webview before that timer runs.
  // Keep the exact queue and durable campaign identity before pausing.
  function persistWorkspaceNow() {
    if (!uid || !ready || erasingRef.current) return;
    const snapshot: WorkspaceSnapshot = {
      v: 1,
      mode: mode === "group" ? "group" : mode === "elite" ? "elite" : "standard",
      raw,
      recipients,
      validated,
      editing,
      tab,
      twoWay,
      tplA,
      tplB,
      tplC,
      tplD,
      tplE,
      templateCount,
      generated: generatedRef.current,
      genTab,
      delay,
      permanentSendProtection,
      from,
      to,
      scope,
      defaultScope,
      planner,
      notes,
      smartFillHistory,
      activeProfileId,
      cleanupHandled,
      sentRecipientEmails,
      campaignHistory,
      campaignRuns,
      workspaceCampaignInstanceKey: persistentWorkspaceCampaignInstanceKeyRef.current ?? undefined,
      workspaceCampaignId: persistentWorkspaceCampaignIdRef.current ?? undefined,
    };
    saveWorkspace(snapshot, uid);
  }
  const activeRef = useRef<string | null>(null);
  /** one send at a time, and recipients already handed to Gmail this session */
  const sendLockRef = useRef(false);
  const claimedRef = useRef<Set<string>>(new Set());
  const rateLimitRetryRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    activeRef.current = activeProfileId;
  }, [activeProfileId]);

  const usableProfiles = profiles.filter((p) => !p.exhausted);
  const canSendElite = usableProfiles.length > 0;

  /* Standard Mode is manual: each recipient draft opens only after an explicit row tap. */

  /* Elite Engine — real Gmail sending. Nothing counts unless Gmail confirms it. */
  useEffect(() => {
    if (mode !== "elite") return;
    if (engine !== "sending" || !scout) return;
    // Background Worker campaigns are delivered server-side; never also send here.
    if (workerDriven) return;

    let cancelled = false;
    let timer = 0;

    const stop = (msg?: string) => {
      setEngine("idle");
      setScout(false);
      if (msg) {
        const finished = /finished|complete/i.test(msg);
        finishCampaignRun(finished ? "completed" : /paused/i.test(msg) ? "paused" : "failed");
        log(msg, finished ? "campaignCompleted" : "campaignPaused");
        if (finished && quarantineVault.length > 0) {
          const vaultLen = quarantineVault.length;
          toast.message(`Elite Engine finished. ${vaultLen} lead(s) remain in Recipient Quarantine.`, {
            action: {
              label: "Send via Standard",
              onClick: () => sendRiskyViaStandard(),
            },
            duration: 12000,
          });
        }
      }
    };

    let startedAt = performance.now();
    const step = async () => {
      if (cancelled) return;
      // Single-flight: only one send may ever be in progress, across effect re-runs.
      if (sendLockRef.current) {
        timer = window.setTimeout(() => void step(), 150);
        return;
      }
      const done = new Set(
        generatedRef.current.filter((g) => g.sent).map((g) => g.email.trim().toLowerCase()),
      );
      // Email-only legacy history cannot block a new subject/body.
      for (const e of claimedRef.current) done.add(e);
      const riskySet = new Set(
        recipients.filter((r) => (r.status === "risky" || r.status === "unverified")).map((r) => r.email.trim().toLowerCase())
      );
      const next = generatedRef.current.find(
        (g) => !g.sent && !g.handedOff && !g.blocked && g.id >= from && g.id <= to && !done.has(g.email.trim().toLowerCase()) && !riskySet.has(g.email.trim().toLowerCase()),
      );
      if (!next) {
        stop("Campaign finished — no pending recipients left in range");
        return;
      }
      const key = next.email.trim().toLowerCase();
      sendLockRef.current = true;
      claimedRef.current.add(key);

// Elite sends through Gmail, so the 3-second minimum gives Gmail response time
  // room without pretending that a 1-second setting is a true wall-clock pace.
      // Wall-clock pace: delay is measured from THIS send's start so Gmail RTT
      // counts toward the selected seconds (3s feels ~3s, not 3s + API).
      const sendStart = performance.now();
      // Anchor the live finish estimate to this recipient's actual send start.
      setNextInSec(delayRef.current);
      let result: Awaited<ReturnType<typeof sendGmailMessage>>;
      try {
        result = await sendGmailMessage({
          data: {
            to: next.email,
            subject: next.subject,
            body: next.body,
            workspaceCampaignId: persistentWorkspaceCampaignIdRef.current,
            profileId: activeRef.current,
          preferredProfileId: activeRef.current,
          permanentSendProtection,
  },
        });
      } catch (error) {
        const errorObject = error && typeof error === "object" ? error as Record<string, unknown> : null;
        const nestedCause = errorObject?.["cause"] && typeof errorObject["cause"] === "object"
          ? errorObject["cause"] as Record<string, unknown>
          : null;
        const errorName = error instanceof Error ? error.name : String(errorObject?.["name"] ?? "");
        const errorMessage = error instanceof Error
          ? error.message
          : String(errorObject?.["message"] ?? errorObject?.["errorMessage"] ?? nestedCause?.["message"] ?? "");
        const errorCode = String(errorObject?.["code"] ?? nestedCause?.["code"] ?? "");
        const errorStatus = String(errorObject?.["status"] ?? errorObject?.["statusCode"] ?? "");
        const errorStatusText = String(errorObject?.["statusText"] ?? "");
        const diagnostic = [errorName, errorCode, errorStatus && `HTTP ${errorStatus}`, errorStatusText, errorMessage]
          .filter(Boolean).join(" — ");
        console.error("[Elite Engine] Gmail send request failed before a confirmed result:", {
          name: errorName || undefined,
          code: errorCode || undefined,
          status: errorStatus || undefined,
          statusText: errorStatusText || undefined,
          message: errorMessage || undefined,
        });
        // Unknown outcome: keep this recipient locked. Do not auto-retry a
        // server-side failure on every focus event; manual resume remains available.
        sendLockRef.current = false;
        if (!cancelled) {
          const browserOffline = typeof navigator !== "undefined" && !navigator.onLine;
          setOffline(browserOffline);
          if (uid) {
            try {
              if (browserOffline) localStorage.setItem(campaignResumeKey(uid), "1");
              else localStorage.removeItem(campaignResumeKey(uid));
            } catch {}
          }
          if (!browserOffline) setAutoResumePending(false);
          setNextInSec(null);
          setEngine("paused");
          setScout(false);
          finishCampaignRun("paused", true);
          const detail = diagnostic || (error == null
            ? "The server request returned no error details."
            : `An unclassified ${typeof error} error was returned.`);
          const message = browserOffline
            ? "Campaign paused — this device is offline. Your queue is safe; reconnect and resume."
            : `Campaign paused — the send request failed: ${detail.slice(0, 360)}. Your queue is safe; no successful delivery was confirmed. Resume manually after checking the error.`;
          log(message, "campaignPaused");
          toast.error(message, { duration: 15_000 });
        }
        return;
      }
      sendLockRef.current = false;

      if (result.ok) {
        rateLimitRetryRef.current.delete(key);
        // Play the selected sending swoosh only after Gmail confirms delivery.
        // The campaign-start tap unlocks Web Audio before asynchronous sending begins.
        if (settings.sendingSound) {
          const audioStarted = await playSendSound(settings.sendingSoundVariant, true);
          if (!audioStarted) {
            toast.warning("Email was sent successfully, but this device could not play the sending sound. Tap Settings → Sending sound → Test to unlock audio.");
          }
        }
        // Record the confirmed send even if the effect was re-run meanwhile,
        // so the same recipient can never be picked again.
        const mark = (list: Generated[]) =>
          list.map((x) => (x.email.trim().toLowerCase() === key ? { ...x, sent: true } : x));
        generatedRef.current = mark(generatedRef.current);
        setGenerated(mark);
        sentRecipientEmailsRef.current.add(key);
        setSentRecipientEmails((previous) =>
          previous.includes(key) ? previous : [...previous, key],
        );
        const today = new Date().toISOString().slice(0, 10);
        setCampaignHistory((previous) => {
          const existing = previous.find((day) => day.date === today);
          if (existing) return previous.map((day) => day.date === today ? { ...day, sent: day.sent + 1 } : day);
          return [{ date: today, sent: 1 }, ...previous].slice(0, 5);
        });
        setEntitlements((e) => (e ? { ...e, sent24h: e.sent24h + 1, used: e.used + 1 } : e));
      } else {
        claimedRef.current.delete(key);
      }
      if (cancelled) return;

      applyProfiles(result.profiles);

      if (result.ok) {
        recordCampaignRecipient(next.email, "sent", undefined, next.name);
        if (result.rotated) {
          setActiveProfileId(result.profileId);
          activeRef.current = result.profileId;
          log(`Rotated to ${result.email} — the previous profile reached its limit. Sent total continues.`);
        }
        // Keep cycle clock from sendStart so remaining wait = delay - API time
        startedAt = sendStart;
        waitThen();
        return;
      }

      if (result.reason === "already_sent") {
        recordCampaignRecipient(next.email, "skipped", "The server confirmed this exact message was already delivered.", next.name);
        const mark = (list: Generated[]) =>
          list.map((x) => (x.email.trim().toLowerCase() === key ? { ...x, sent: true } : x));
        generatedRef.current = mark(generatedRef.current);
        setGenerated(mark);
        log(`Skipped ${next.email} — same message already delivered to this address. It cannot send again unless you change the subject or body.`);
        startedAt = performance.now();
        waitThen();
        return;
      }


      if (result.reason === "project_daily_quota" || result.reason === "project_rate_limited") {
        try { if (uid) localStorage.setItem(campaignResumeKey(uid), "1"); } catch {}
        setEngine("paused");
        setScout(false);
        finishCampaignRun("paused", true);
        setNextInSec(null);
        const message = result.reason === "project_daily_quota"
          ? "Elite Engine paused — Google's project-wide Gmail API daily quota was reached. Unsent recipients are preserved; sending can resume after the Pacific-Time reset."
          : "Elite Engine paused — Google temporarily rate-limited the shared Gmail API project. Unsent recipients are preserved during the cooldown.";
        log(message, "campaignPaused");
        toast.warning(message);
        return;
      }

      if (result.reason === "user_rate_limited") {
        const attempts = (rateLimitRetryRef.current.get(key) ?? 0) + 1;
        rateLimitRetryRef.current.set(key, attempts);
        const exponential = Math.min(60_000, 1000 * Math.pow(2, Math.min(attempts - 1, 6)));
        const jitter = Math.floor(Math.random() * 750);
        const retryMs = Math.max(result.retryAfterMs ?? 0, exponential + jitter);
        setNextInSec(Math.ceil(retryMs / 1000));
        log(`Google temporarily rate-limited this Gmail profile. Recipient ${next.email} remains pending; retrying with backoff.`, "campaignPaused");
        timer = window.setTimeout(() => void step(), retryMs);
        return;
      }

      if (result.reason !== "all_exhausted") recordCampaignRecipient(next.email, "failed", result.message ?? result.reason ?? "Gmail could not complete this recipient.", next.name);
      if (result.reason === "trial_expired") {
        stop("Elite Engine free trial has ended — campaign stopped");
        askUpgrade("Your 5-day Elite Engine free trial has ended. Subscribe to keep using Elite Engine.");
        void refreshEntitlements();
        return;
      }
      if (result.reason === "allowance_exhausted") {
        const message = "Sending allowance used up for this plan — campaign stopped. Check your plan or upgrade to continue.";
        stop(message);
        toast.error(message);
        setPremiumReason("Your plan's sending allowance is used up. Upgrade to keep sending.");
        void refreshEntitlements();
        return;
      }
      if (result.reason === "all_exhausted") {
        const message = "Campaign paused — every connected Gmail profile has reached its daily limit. Connect another profile or resume after the limit resets.";
        stop(message);
        toast.error(message);
        return;
      }
      if (result.reason === "reconnect") {
        if (result.profileId) setNeedsReconnect((m) => ({ ...m, [result.profileId as string]: true }));
        const message = "Campaign stopped — Gmail access expired for a connected profile. Reconnect it to continue.";
        setConnectNote("Google access for that profile expired. Reconnect it to continue.");
        stop(message);
        toast.error(message);
        return;
      }
      if (result.reason === "no_profiles") {
        const message = "Campaign stopped — no connected Gmail profile is available. Connect Gmail before starting again.";
        stop(message);
        toast.error(message);
        return;
      }
      const message = `Campaign stopped — ${result.message ?? "Gmail rejected the send"}`;
      stop(message);
      toast.error(message);
    };

    // Real wall-clock delay: sends start exactly `delay` seconds apart, measured
    // from the start of the previous send, so Gmail's own response time is not
    // added on top. Always uses the current selection.
    const waitThen = () => {
      if (cancelled) return;
      const tick = () => {
        if (cancelled) return;
        const due = startedAt + delayRef.current * 1000 - performance.now();
        if (due <= 0) {
          setNextInSec(0);
          void step();
        } else {
          setNextInSec(Math.max(0, Math.ceil(due / 1000)));
          timer = window.setTimeout(tick, Math.min(due, 100));
        }
      };
      tick();
    };
    void step();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, scout, mode, from, to, workerDriven]);

  /* Multi-Recipient mode — one real Gmail API message per profile allocation, max 500 recipients. */
  useEffect(() => {
    if (mode !== "group" || engine !== "sending" || !scout) return;
    // Background Worker campaigns are delivered server-side; never also send here.
    if (workerDriven) return;
    let cancelled = false;
    const runGroup = async () => {
      if (cancelled) return;
      // A mode switch can happen while the previous mode's Gmail request is
      // still settling. Wait for the shared single-flight lock instead of
      // silently abandoning this batch's first run.
      if (sendLockRef.current) {
        window.setTimeout(() => { if (!cancelled) void runGroup(); }, 250);
        return;
      }
      const pendingRows = generatedRef.current.filter((row) =>
        !row.sent && !row.handedOff && !row.blocked && row.id >= from && row.id <= to &&
        !recipients.some((recipient) => recipient.email.trim().toLowerCase() === row.email.trim().toLowerCase() && (recipient.status === "risky" || recipient.status === "unverified" || recipient.status === "duplicate"))
      );
      if (!pendingRows.length) {
        setEngine("idle"); setScout(false); finishCampaignRun("completed");
        log("Multi-Recipient campaign completed — no pending recipients remain.", "campaignCompleted");
        return;
      }
      const first = pendingRows[0]!;
      // A Gmail CC/BCC message has one subject/body. Preserve Elite Engine's
      // prepared variants/personalisation by grouping only recipients with
      // identical rendered content into this API message. Other content groups
      // remain queued and are processed by the next iteration.
      const batch = pendingRows
        .filter((row) => row.subject === first.subject && row.body === first.body)
        .slice(0, 500);
      if (!batch.length || !first.body.trim()) {
        setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
        toast.error("The next recipient batch has no usable message body. Your remaining recipients are preserved.");
        log("Multi-Recipient campaign paused because the next prepared message batch has an empty body.", "campaignPaused");
        return;
      }
      sendLockRef.current = true;
      setNextInSec(0);
      const batchStartedAt = Date.now();
      try {
        const result = await sendGmailGroup({ data: {
          campaignId: persistentWorkspaceCampaignIdRef.current ?? "",
          recipients: batch.map((row) => row.email),
          subject: first.subject,
          body: first.body,
          visibility: settings.groupVisibility ?? "bcc",
          permanentSendProtection,
          paceSeconds: Math.max(3, Math.min(8, delayRef.current)),
        } });
        sendLockRef.current = false;
        if (cancelled) return;
        const delivered = new Set<string>(((result as any).sentEmails ?? []).filter((email: unknown): email is string => typeof email === "string"));
        const skippedBefore = new Set<string>([...((result as any).skippedEmails ?? []), ...((result as any).reconciledEmails ?? [])].filter((email: unknown): email is string => typeof email === "string"));
        const completedEmails = new Set([...delivered, ...skippedBefore]);
        if (completedEmails.size) {
          const mark = (list: Generated[]) => list.map((row) => completedEmails.has(row.email.trim().toLowerCase()) ? { ...row, sent: true } : row);
          generatedRef.current = mark(generatedRef.current);
          setGenerated(mark);
          for (const email of delivered) {
            sentRecipientEmailsRef.current.add(email);
            recordCampaignRecipient(email, "sent");
          }
          for (const email of skippedBefore) {
            sentRecipientEmailsRef.current.add(email);
            recordCampaignRecipient(email, "skipped", "This exact message was already delivered previously.");
          }
          setSentRecipientEmails((previous) => [...new Set([...previous, ...completedEmails])]);
        }
        if (delivered.size) {
          const today = new Date().toISOString().slice(0, 10);
          setCampaignHistory((previous) => {
            const existing = previous.find((day) => day.date === today);
            return existing ? previous.map((day) => day.date === today ? { ...day, sent: day.sent + delivered.size } : day)
              : [{ date: today, sent: delivered.size }, ...previous].slice(0, 5);
          });
          void refreshEntitlements();
        }
        if ((result as any).uncertain > 0) {
          setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
          toast.warning("Some Multi-Recipient deliveries have an uncertain Gmail outcome. They are held for review and will not be resent automatically.");
          log("Multi-Recipient campaign paused because Gmail delivery needs reconciliation.", "campaignPaused");
          return;
        }
        if ((result as any).pending > 0 || !(result as any).ok) {
          const reason = String((result as any).stopReason ?? "unknown");
          const retryAtValue = (result as any).retryAt;
          const retryAtMs = typeof retryAtValue === "string" ? Date.parse(retryAtValue) : NaN;
          const temporaryCapacity = reason === "profile_capacity_temporarily_reserved" ||
            reason === "no_profile_capacity_available" ||
            reason === "recipients_claimed_or_waiting";
          if (temporaryCapacity) {
            const waitMs = Number.isFinite(retryAtMs) && retryAtMs > Date.now()
              ? Math.min(retryAtMs - Date.now(), 24 * 60 * 60 * 1000)
              : 15_000;
            const waitSeconds = Math.max(1, Math.ceil(waitMs / 1000));
            setNextInSec(waitSeconds);
            log(`Multi-Recipient campaign is waiting ${waitSeconds}s for Gmail profile capacity to become available. ${(result as any).pending} recipients remain queued; none were counted as sent.`, "campaignPaused");
            window.setTimeout(() => { if (!cancelled) void runGroup(); }, waitMs);
            return;
          }
          setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
          const pauseMessage = typeof (result as any).stopMessage === "string" && (result as any).stopMessage
            ? (result as any).stopMessage + " Remaining recipients are saved and were not counted as sent."
            : reason === "account_allowance_exhausted"
              ? "Your account sending allowance is exhausted. Remaining recipients are saved."
              : reason === "all_gmail_profiles_at_daily_limit"
                ? "All connected Gmail profiles have reached their current sending limit. Remaining recipients are saved."
                : "Multi-Recipient campaign paused because Gmail capacity is unavailable. Remaining recipients are saved.";
          toast.warning(pauseMessage);
          log(`Multi-Recipient campaign paused: ${reason}. ${(result as any).pending} recipients remain pending and were not counted as delivered.`, "campaignPaused");
          return;
        }
        if (pendingRows.length > batch.length) {
          const scheduleNextBatch = () => {
            if (cancelled) return;
            const lastMessageStartedAt = Number((result as any).lastMessageStartedAt) || batchStartedAt;
            const dueIn = lastMessageStartedAt + delayRef.current * 1000 - Date.now();
            if (dueIn <= 0) { void runGroup(); return; }
            window.setTimeout(scheduleNextBatch, Math.min(dueIn, 100));
          };
          scheduleNextBatch();
        } else {
          setEngine("idle"); setScout(false); finishCampaignRun("completed");
          toast.success("Multi-Recipient campaign completed.");
          log("Multi-Recipient campaign completed.", "campaignCompleted");
        }
      } catch (error) {
        sendLockRef.current = false;
        if (cancelled) return;
        setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
        toast.error(error instanceof Error ? error.message : "Multi-Recipient sending stopped safely.");
        log("Multi-Recipient campaign paused after a sending error.", "campaignPaused");
      }
    };
    void runGroup();
    return () => { cancelled = true; };
  }, [mode, engine, scout, from, to, settings.groupVisibility, workerDriven]);

  function importRecipientsIntoWorkspace(rawFile: string, sourceName = "Imported list", autoValidate = false): boolean {
    if (engine === "sending" || engine === "paused") {
      try { (window as any).__ecLastImportError = "A campaign is still sending or paused. Pause/stop it before replacing the recipient list."; } catch {}
      toast.error("Pause or stop the active campaign before replacing its recipient list.");
      return false;
    }
    const imported = parseRecipientFileText(rawFile);
    if (!imported.length) {
      try { (window as any).__ecLastImportError = "No usable email addresses were parsed from the staged text (need valid emails or an Email column)."; } catch {}
      toast.error("No usable email addresses were found. Check that the file has an Email column or valid email addresses.");
      return false;
    }
    try { (window as any).__ecLastImportError = ""; } catch {}
    rexImportRawRef.current = rawFile;
    clearValidatedMarker(uid);
    setRecipients(imported);
    setRaw(rawFile);
    setValidated(false);
    setEditing(true);
    setGenerated([]);
    setTab("valid");
    setFrom(1);
    setTo(imported.length);
    setCleanupHandled(false);
    log(`${imported.length.toLocaleString()} recipients imported into the active workspace from ${sourceName}.`);
    toast.success(autoValidate
      ? `${imported.length.toLocaleString()} recipients loaded. Starting validation now.`
      : `${imported.length.toLocaleString()} recipients loaded into the workspace. Validate the list before sending.`);
    return true;
  }

  async function prepareCurrentCampaignForRex(): Promise<string> {
    // Rex campaign preparation is available in every sending mode. The mode
    // controls message shape and execution; it is not a gate on drafting.
    if (mode !== "elite" && mode !== "group" && mode !== "standard") {
      throw new Error("Select a sending mode before preparing the campaign.");
    }
    let sourceRows = generatedRef.current;
    let sourceRecipients = recipients;
    if (!validated) {
      const sourceText = raw.trim() || rexImportRawRef.current.trim();
      const inputRows = sourceText ? parseRecipientFileText(sourceText) : recipients;
      if (inputRows.length === 0) throw new Error("I couldn't find a recipient list. Add or import the list you want me to use, then ask me to prepare the campaign.");
      sourceRecipients = await enrichWithDomainScan(inputRows);
      sourceRows = buildGenerated(sourceRecipients);
      const previouslySent = new Set(generatedRef.current.filter((g) => g.sent).map(campaignMessageKey));
      sourceRows = sourceRows.map(row => ({ ...row, sent: previouslySent.has(campaignMessageKey(row)) }));
      setRecipients(sourceRecipients);
      setGenerated(sourceRows);
      setValidated(true);
      writeValidatedMarker(uid, sourceRecipients.length);
      setEditing(false);
      setTab("valid");
      setGenTab("all");
      setCleanupHandled(false);
      rememberSmartFillSet(sourceRecipients);
    }
    // Rebuild from the live template editor state every time. Never reuse stale
    // generated subject/body values after Rex or the owner changes a template.
    const previouslySentKeys = new Set(sourceRows.filter((row) => row.sent).map(campaignMessageKey));
    sourceRows = buildGenerated(sourceRecipients).map((row) => ({
      ...row, sent: previouslySentKeys.has(campaignMessageKey(row)),
    }));
    setGenerated(sourceRows);
    generatedRef.current = sourceRows;
    const blocked = new Set(sourceRecipients.filter((r) => r.status === "risky" || r.status === "unverified" || r.status === "duplicate").map((r) => r.email.trim().toLowerCase()));
    const sent = new Set([
      ...sourceRows.filter((g) => g.sent).map((g) => g.email.trim().toLowerCase()),
    ]);
    const seen = new Set<string>();
    const pending = sourceRows.filter((g) => {
      const email = g.email.trim().toLowerCase();
      const completeMessage = Boolean(g.body.trim());
      if (!email || !completeMessage || g.id < from || g.id > to || sent.has(email) || blocked.has(email) || seen.has(email)) return false;
      seen.add(email);
      return true;
    });
    if (pending.length === 0) {
      const activeTemplates = twoWay && mode !== "group" ? [tplA, tplB, tplC, tplD, tplE].slice(0, templateCount) : [tplA];
      if (!activeTemplates.some((template) => Boolean(template.body.trim()))) throw new Error("No campaign message is ready. Add a message body to Template A. The subject is optional.");
      throw new Error("There are no unsent, safe recipients with a complete message in the selected range.");
    }
    const firstPending = pending[0];
    if (!firstPending) throw new Error("No eligible recipient remains in the selected range.");
    const subject = firstPending.subject;
    const body = firstPending.body;
    const safety = scanCampaignContent(subject, body);
    if (safety.blocked) throw new Error(safetyBlockMessage(safety));
    if ((mode === "elite" || mode === "group") && !canSendElite) {
      throw new Error("No connected Gmail profile currently has available sending capacity. Connect or free up a Gmail sending profile, then try again.");
    }
    const modeLabel = mode === "group" ? "Multi-Recipient" : mode === "elite" ? "Elite Engine" : "Standard Mode";
    toast.success(`Rex checked ${pending.length.toLocaleString()} safe unsent recipients in ${modeLabel}.`);
    log(`Rex prepared a ${modeLabel} campaign preview for ${pending.length} safe unsent recipients. No messages have been sent.`, "campaignPaused");
    return JSON.stringify({ recipientCount: pending.length, subject, body });
  }
  function recordCampaignRecipient(email: string, status: CampaignRecipientResult["status"], reason?: string, name?: string) {
    const id = activeCampaignIdRef.current;
    if (!id) return;
    const entry: CampaignRecipientResult = { email, ...(name ? { name } : {}), status, ...(reason ? { reason } : {}), at: new Date().toISOString() };
    setCampaignRuns(previous => previous.map(run => {
      if (run.id !== id) return run;
      const recipients = [...run.recipients, entry].slice(-5000);
      return { ...run, recipients,
        sentCount: run.sentCount + (status === "sent" ? 1 : 0),
        skippedCount: run.skippedCount + (status === "skipped" ? 1 : 0),
        failedCount: run.failedCount + (status === "failed" ? 1 : 0),
        handedOffCount: run.handedOffCount + (status === "handed_off" ? 1 : 0) };
    }));
  }

  function finishCampaignRun(status: CampaignExecution["status"], keepActive = false) {
    const id = activeCampaignIdRef.current;
    if (id) {
      setCampaignRuns(previous => previous.map(run => run.id === id && (run.status === "running" || run.status === "paused")
        ? { ...run, status, finishedAt: new Date().toISOString() } : run));
    }
    if (status !== "paused" && uid) {
      try { localStorage.removeItem(campaignResumeKey(uid)); localStorage.removeItem(campaignManualPauseKey(uid)); } catch {}
    }
    if (!keepActive) activeCampaignIdRef.current = null;
  }

  function resumePausedCampaign(source: "manual" | "automatic"): boolean {
    if (source === "automatic" && uid && isCampaignManuallyPaused(uid)) return false;
    if (workerDrivenRef.current) {
      // Worker campaigns resume only on an explicit tap, on the server.
      const campaignId = persistentWorkspaceCampaignIdRef.current;
      if (source !== "manual" || !campaignId) return false;
      if (!workerModeRef.current) {
        toast.warning("Turn the Background Worker back on in Settings to resume this campaign on the server.");
        return false;
      }
      void resumeWorkspaceCampaign({ data: { campaignId, target: "worker" } })
        .then(() => {
          if (uid) { try { localStorage.removeItem(campaignManualPauseKey(uid)); } catch {} }
          setEngine("sending"); setScout(true);
          const pausedRun = findPausedCampaign(campaignRuns, activeCampaignIdRef.current);
          if (pausedRun) {
            activeCampaignIdRef.current = pausedRun.id;
            setCampaignRuns((previous) => previous.map((run) => {
              if (run.id !== pausedRun.id) return run;
              const resumed = { ...run, status: "running" as const };
              delete resumed.finishedAt;
              return resumed;
            }));
          }
          log("Campaign resumed on the Background Worker.", "campaignStarted");
          toast.success("Campaign resumed — the Background Worker is sending.");
        })
        .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Could not resume the campaign."));
      return true;
    }
    // Do not interpret an empty queue as completed while workspace hydration is
    // still in progress. Keep the resume marker for the automatic retry.
    if (!ready) return false;
    if (generatedRef.current.length === 0 && persistentWorkspaceCampaignIdRef.current) return false;
    if (eraseRequest && new Date(eraseRequest.expires_at).getTime() <= Date.now()) {
      setAutoResumePending(false);
      if (source === "manual") toast.warning("Campaign resume is unavailable while the account-removal decision is due.");
      return false;
    }
    if (document.visibilityState === "hidden" || !navigator.onLine) {
      if (!navigator.onLine) setOffline(true);
      if (source === "manual") toast.warning("Reconnect to the internet before resuming this campaign.");
      return false;
    }
    if ((mode === "elite" || mode === "group") && gmailProjectQuota.status !== "active") {
      if (source === "manual") {
        toast.warning(gmailProjectQuota.status === "daily_limit"
          ? "Elite Engine is paused until Google's Gmail API daily project quota resets. Your unsent recipients are safe."
          : "Elite Engine is briefly paused by Google's Gmail API rate limit. Please wait for the cooldown.");
      }
      return false;
    }
    if ((mode === "elite" || mode === "group") && !canSendElite) {
      if (source === "manual") toast.error("No connected Gmail profile is available. Reconnect a profile before resuming.");
      return false;
    }

    // Reconcile the server's canonical delivery ledger before resuming. The
    // phone may have powered off before the local 300ms snapshot was saved.
    // Never infer progress from local counters when the cloud ledger is available.
    const campaignId = persistentWorkspaceCampaignIdRef.current;
    if ((mode === "elite" || mode === "group") && campaignId && resumeReconciledCampaignIdRef.current !== campaignId) {
      if (resumeReconciliationInProgressRef.current) return false;
      resumeReconciliationInProgressRef.current = true;
      void getWorkspaceCampaignState({ data: { campaignId } }).then((state) => {
        const statuses = new Map(state.recipients.map((row) => [row.email.trim().toLowerCase(), row.status]));
        const reconciled = generatedRef.current.map((row) => {
          const status = statuses.get(row.email.trim().toLowerCase());
          if (!status) return row;
          return {
            ...row,
            sent: status === "sent" ? true : row.sent,
            blocked: status !== "pending" && status !== "sent" ? true : false,
          };
        });
        generatedRef.current = reconciled;
        setGenerated(reconciled);
        setWorkerCounts({ campaignId, total: state.total, sent: state.sent, pending: state.pending, sending: state.sending, uncertain: state.uncertain, status: String(state.campaign.status), lastError: state.campaign.last_error ?? null, senderEmail: null });
        resumeReconciledCampaignIdRef.current = campaignId;
        resumeReconciliationInProgressRef.current = false;
        if (state.sending > 0 || state.uncertain > 0) {
          resumeReconciledCampaignIdRef.current = null;
          setEngine("paused"); setScout(false);
          toast.warning("Campaign progress was recovered, but one or more deliveries have an unresolved Gmail outcome. They are protected from duplicate sending; review them before continuing.");
          return;
        }
        // Run the normal resume path only after the canonical state is in memory.
        resumePausedCampaign(source);
      }).catch((error: unknown) => {
        resumeReconciliationInProgressRef.current = false;
        toast.error(error instanceof Error ? `Could not verify campaign progress: ${error.message}` : "Could not verify campaign progress. Sending remains paused.");
      });
      return true;
    }

    // Recover from the durable recipient queue even if the local run-history
    // entry was lost or its active ID no longer matches.
    const done = new Set(
      generatedRef.current.filter((g) => g.sent).map((g) => g.email.trim().toLowerCase()),
    );
    const riskySet = new Set(
      recipients.filter((r) => r.status === "risky" || r.status === "unverified" || r.status === "duplicate")
        .map((r) => r.email.trim().toLowerCase()),
    );
    const hasPending = generatedRef.current.some(
      (g) => !g.sent && !g.handedOff && !g.blocked && g.id >= from && g.id <= to &&
        !done.has(g.email.trim().toLowerCase()) &&
        !riskySet.has(g.email.trim().toLowerCase()),
    );

    if (!hasPending) {
      // A persistent campaign with an empty local queue is not proof that it
      // completed; preserve its resume marker instead of forcing revalidation.
      if (persistentWorkspaceCampaignIdRef.current && generatedRef.current.length === 0) return false;
      setEngine("idle");
      setScout(false);
      setAutoResumePending(false);
      if (uid) {
        try { localStorage.removeItem(campaignResumeKey(uid)); } catch {}
      }
      if (source === "manual") toast.info("There are no unsent recipients remaining in the selected range.");
      return false;
    }

    const pausedRun = findPausedCampaign(campaignRuns, activeCampaignIdRef.current);
    if (pausedRun) {
      activeCampaignIdRef.current = pausedRun.id;
      setCampaignRuns((previous) => previous.map((run) => {
        if (run.id !== pausedRun.id || run.status !== "paused") return run;
        const resumed = { ...run, status: "running" as const };
        delete resumed.finishedAt;
        return resumed;
      }));
    } else if (!activeCampaignIdRef.current) {
      // Recreate only the local execution-history row; keep the existing
      // persistent workspace campaign ID and delivery ledger untouched.
      const runId = crypto.randomUUID();
      const startedAt = new Date().toISOString();
      activeCampaignIdRef.current = runId;
      setCampaignRuns((previous) => [{
        id: runId, startedAt, mode: mode === "group" ? ("group" as const) : ("elite" as const),
        status: "running" as const, targetCount: generatedRef.current.filter((g) => g.id >= from && g.id <= to).length,
        sentCount: generatedRef.current.filter((g) => g.sent && g.id >= from && g.id <= to).length,
        skippedCount: 0, failedCount: 0, handedOffCount: 0, recipients: [],
      }, ...previous].slice(0, 5));
    }

    // Do not clear sendLockRef blindly: it may represent a Gmail request whose
    // outcome is still unresolved. Its completion path releases the lock.
    if (uid) { try { localStorage.removeItem(campaignManualPauseKey(uid)); } catch {} }
    setOffline(false);
    setAutoResumePending(false);
    try {
      if (uid) localStorage.setItem(campaignResumeKey(uid), "1");
    } catch {}
    setEngine("sending");
    setScout(true);
    log(source === "automatic"
      ? "Campaign automatically resumed from the last confirmed recipient."
      : "Campaign resumed from the saved recipient queue.", "campaignStarted");
    if (source === "manual") toast.success("Campaign resumed — continuing with the saved recipient queue.");
    return true;
  }

  // Shared quota status is broadcast through Supabase Realtime. All open
  // workspaces pause their browser-driven send loop without marking recipients failed.
  const lastGmailQuotaStatusRef = useRef<string>("active");
  useEffect(() => {
    if (!signedIn || !uid) return;
    const status = gmailProjectQuota.status;
    const resumeKey = campaignResumeKey(uid);
    if (status !== "active") {
      if (engineRef.current === "sending") {
        try { localStorage.setItem(resumeKey, "1"); } catch {}
        setEngine("paused");
        setScout(false);
        finishCampaignRun("paused", true);
        setNextInSec(null);
        const message = status === "daily_limit"
          ? "Elite Engine paused — Google's shared Gmail API daily project quota was reached. Unsent recipients are preserved until the Pacific-Time reset."
          : "Elite Engine paused briefly — Google rate-limited the shared Gmail API project. Your current recipient remains pending.";
        log(message, "campaignPaused");
        toast.warning(message);
      }
    } else if (autoResumePreferenceReady && autoResumeEnabled && lastGmailQuotaStatusRef.current !== "active"
      && engineRef.current === "paused"
      && (mode === "elite" || mode === "group")
      && canSendElite
      && !offline
      && document.visibilityState !== "hidden"
      && navigator.onLine) {
      let shouldResume = false;
      try { shouldResume = localStorage.getItem(resumeKey) === "1"; } catch {}
      if (shouldResume) {
        resumePausedCampaign("automatic");
      }
    }
    lastGmailQuotaStatusRef.current = status;
  }, [gmailProjectQuota.status, gmailProjectQuota.resumeAt, signedIn, uid, mode, canSendElite, offline, autoResumePreferenceReady, autoResumeEnabled]);

  // Preserve the current campaign when the app is backgrounded, then retry
  // automatic resume while the workspace and Gmail profiles finish restoring.
  // Returning to an existing run must never require list validation or a new run.
  useEffect(() => {
    if (!ready || !signedIn || !uid) return;
    const key = campaignResumeKey(uid);
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const clearRetry = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    };
    const erasureDecisionIsDue = () => Boolean(eraseRequest && new Date(eraseRequest.expires_at).getTime() <= Date.now());
    const pauseForBackground = () => {
      // The Background Worker keeps sending when the app is hidden or closed.
      if (workerDrivenRef.current) return;
      if (engineRef.current !== "sending") return;
      try { localStorage.setItem(key, "1"); } catch {}
      // Do not rely on the 300ms React persistence debounce during pagehide.
      persistWorkspaceNow();
      setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
      log("Campaign paused while the app was inactive. Your existing queue is saved.", "campaignPaused");
    };
    const resumeOnReturn = () => {
      if (workerDrivenRef.current) { clearRetry(); return; }
      if (erasureDecisionIsDue()) {
        clearRetry();
        try { localStorage.removeItem(key); localStorage.removeItem("ec-engine-resume"); } catch {}
        setAutoResumePending(false); return;
      }
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      let requested = false;
      try { requested = localStorage.getItem(key) === "1"; } catch {}
      if (!requested) { clearRetry(); return; }
      if (!autoResumePreferenceReady || !autoResumeEnabled) { clearRetry(); return; }
      if (engineRef.current === "sending") { clearRetry(); return; }
      if (engineRef.current !== "paused") {
        // pagehide/visibilitychange can fire before React commits the paused
        // state. Give that state transition time to settle before retrying.
        if (attempts < 40) {
          attempts += 1;
          clearRetry();
          retryTimer = setTimeout(resumeOnReturn, 250);
        }
        return;
      }
      setOffline(false);
      const resumed = resumePausedCampaign("automatic");
      if (resumed) {
        clearRetry();
        attempts = 0;
        return;
      }
      // Gmail profile and quota queries can finish after focus/pageshow. Keep
      // checking readiness briefly instead of leaving a valid campaign stuck
      // paused until the user presses Execute or validates again.
      if (attempts < 40) {
        attempts += 1;
        clearRetry();
        retryTimer = setTimeout(resumeOnReturn, 500);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") pauseForBackground();
      else { attempts = 0; resumeOnReturn(); }
    };
    const onReturn = () => { attempts = 0; resumeOnReturn(); };
    resumeOnReturn();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", pauseForBackground);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      clearRetry();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", pauseForBackground);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [ready, signedIn, uid, mode, canSendElite, offline, eraseRequest?.expires_at, resumePausedCampaign, autoResumePreferenceReady, autoResumeEnabled]);

  // A full page reload destroys the running React state. Rehydrate the saved
  // execution ledger first, then resume only when the authenticated workspace
  // is ready and the device is back online/visible.
  useEffect(() => {
    if (!autoResumePending || !autoResumePreferenceReady || !autoResumeEnabled || !eraseStatusChecked || !ready || !signedIn || !uid) return;
    const key = campaignResumeKey(uid);
    if (eraseRequest && new Date(eraseRequest.expires_at).getTime() <= Date.now()) {
      setAutoResumePending(false);
      try {
        localStorage.removeItem(key);
        localStorage.removeItem("ec-engine-resume");
      } catch {}
      return;
    }
    const attemptResume = () => {
      if (workerDrivenRef.current) return;
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      try { if (localStorage.getItem(key) !== "1") return; } catch { return; }
      resumePausedCampaign("automatic");
    };
    attemptResume();
    document.addEventListener("visibilitychange", attemptResume);
    window.addEventListener("pageshow", attemptResume);
    window.addEventListener("online", attemptResume);
    return () => {
      document.removeEventListener("visibilitychange", attemptResume);
      window.removeEventListener("pageshow", attemptResume);
      window.removeEventListener("online", attemptResume);
    };
  }, [autoResumePending, autoResumePreferenceReady, autoResumeEnabled, eraseStatusChecked, eraseRequest?.expires_at, ready, signedIn, uid, mode, canSendElite, offline, resumePausedCampaign]);

  // Background Worker status (server-verified paid-plan entitlement + toggle).
  const refreshWorkerStatus = useCallback(async () => {
    try {
      const status = await getBackgroundWorkerStatus({ data: {} });
      setWorkerStatus(status);
      // Recover the campaign from the cloud ledger; localStorage is only a convenience,
      // never the authority for whether a worker campaign exists.
      const active = status.activeCampaign;
      if (active) {
        persistentWorkspaceCampaignIdRef.current = active.id;
        setWorkerDriven(true);
        workerDrivenRef.current = true;
        if (uid) { try { localStorage.setItem(workerCampaignKey(uid), active.id); } catch {} }
      }
    } catch { /* keep last known status; browser delivery remains available */ }
  }, [uid]);

  const refreshWorkerEvents = useCallback(async () => {
    try {
      const result = await getBackgroundWorkerEvents({ data: { limit: 50 } });
      const rows = result.events as Array<{ id: string; campaign_id: string | null; event_type: string; message: string; metadata: Record<string, unknown>; created_at: string }>;
      if (!workerEventsInitialisedRef.current) {
        rows.forEach((row) => workerEventIdsSeenRef.current.add(row.id));
        workerEventsInitialisedRef.current = true;
        return;
      }
      const fresh = rows.filter((row) => !workerEventIdsSeenRef.current.has(row.id)).reverse();
      for (const row of fresh) {
        workerEventIdsSeenRef.current.add(row.id);
        const kind: NotificationKind | undefined =
          ["worker_enabled", "worker_disabled", "worker_restarted"].includes(row.event_type) ? "backgroundWorker" :
          ["campaign_scheduled", "campaign_schedule_cancelled"].includes(row.event_type) ? "campaignScheduled" :
          ["scheduled_waiting_worker", "recoverable_error"].includes(row.event_type) ? "campaignIssue" :
          ["scheduled_campaign_started", "campaign_started"].includes(row.event_type) ? "campaignStarted" :
          row.event_type === "campaign_completed" ? "campaignCompleted" :
          ["campaign_paused", "campaign_cancelled"].includes(row.event_type) ? "campaignPaused" : undefined;
        if (kind) log(row.message || "Background Worker update", kind);
      }
    } catch { /* durable worker events are picked up by the next notification refresh */ }
  }, [log]);
  useEffect(() => {
    if (!signedIn || !uid) return;
    void refreshWorkerStatus();
  }, [signedIn, uid, entitlements?.backgroundWorker, refreshWorkerStatus]);
  useEffect(() => {
    if (!signedIn || !uid || menuView !== "backgroundWorker" || panel !== "menu") return;
    void refreshWorkerStatus();
    const timer = window.setInterval(() => { void refreshWorkerStatus(); }, 3_000);
    return () => { window.clearInterval(timer); };
  }, [signedIn, uid, menuView, panel, refreshWorkerStatus]);

  useEffect(() => {
    if (!signedIn || !uid) return;
    if (workerEventsOwnerRef.current !== uid) {
      workerEventsOwnerRef.current = uid;
      workerEventsInitialisedRef.current = false;
      workerEventIdsSeenRef.current.clear();
    }
    void refreshWorkerEvents();
    const channel = supabase.channel("worker-events-" + uid)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "workspace_worker_events", filter: "user_id=eq." + uid }, () => {
        void refreshWorkerEvents();
      })
      .subscribe();
    const timer = window.setInterval(() => { void refreshWorkerEvents(); }, 15_000);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [signedIn, uid, refreshWorkerEvents]);

  async function changeCampaignDelay(seconds: number, campaignIdOverride?: string) {
    const next = Math.max(3, Math.min(8, Math.floor(seconds)));
    const previous = delay;
    setDelay(next);
    delayRef.current = next;
    persistWorkspaceNow();
    const active = workerStatus?.activeCampaign;
    const campaignId = campaignIdOverride ?? active?.id ?? persistentWorkspaceCampaignIdRef.current;
    // Local-only drafts remember pace locally. Once a campaign has a canonical
    // ID, every change writes to that same cloud row whether scheduled or running.
    if (!campaignId) return;
    try {
      const result = await updateWorkspaceCampaignDelay({ data: { campaignId, delaySeconds: next } });
      setWorkerStatus((current) => {
        if (!current) return current;
        return {
          ...current,
          activeCampaign: current.activeCampaign?.id === campaignId ? { ...current.activeCampaign, delaySeconds: result.delaySeconds } : current.activeCampaign,
          scheduledCampaigns: current.scheduledCampaigns.map((campaign) => campaign.id === campaignId ? { ...campaign, delaySeconds: result.delaySeconds } : campaign),
        };
      });
      toast.success('Campaign interval updated to ' + result.delaySeconds + ' seconds.');
      void refreshWorkerStatus();
    } catch (error) {
      setDelay(previous);
      delayRef.current = previous;
      toast.error(error instanceof Error ? error.message : 'Could not update the cloud campaign interval.');
    }
  }

  // Rehydrate a worker-driven campaign after reload so this tab only monitors it.
  useEffect(() => {
    if (!ready || !signedIn || !uid) return;
    const saved = readWorkerCampaignId(uid);
    if (saved && saved === persistentWorkspaceCampaignIdRef.current) {
      setWorkerDriven(true);
      workerDrivenRef.current = true;
    }
  }, [ready, signedIn, uid]);

  async function toggleBackgroundWorker(next: boolean) {
    if (workerBusy) return;
    if (next && !entitlements?.backgroundWorker) {
      toast.info("Background Worker is included with every paid plan.");
      setSubscriptionReturnTo("settings");
      setMenuView("subscription");
      return;
    }
    setWorkerBusy(true);
    const handoffCampaignId = next && engineRef.current === "sending"
      ? persistentWorkspaceCampaignIdRef.current : null;
    let handoffCompleted = false;
    try {
      // If a browser campaign is already executing, freeze its local sender before
      // asking the server to take ownership. This prevents the browser and worker
      // from sending concurrently during the handoff.
      if (handoffCampaignId) {
        // Freeze the browser loop first. If Gmail is already processing a
        // recipient, let that exact request finish and write its result to the
        // shared ledger before the Railway worker is allowed to claim anything.
        // This prevents the two senders from overlapping during handoff.
        setWorkerDriven(true);
        workerDrivenRef.current = true;
        setNextInSec(null);
        const drainDeadline = Date.now() + 60_000;
        while (sendLockRef.current && Date.now() < drainDeadline) {
          await new Promise((resolve) => window.setTimeout(resolve, 100));
        }
        if (sendLockRef.current) {
          setWorkerDriven(false);
          workerDrivenRef.current = false;
          throw new Error("The current Gmail delivery is still in progress. The Background Worker handoff was not started; the browser will keep the campaign.");
        }
      }
      const result = await setBackgroundWorkerEnabled({ data: { enabled: next } });
      if (next && handoffCampaignId) {
        try {
          await startWorkspaceCampaign({ data: { campaignId: handoffCampaignId } });
          handoffCompleted = true;
          if (uid) { try { localStorage.setItem(workerCampaignKey(uid), handoffCampaignId); } catch {} }
          toast.success("Campaign handed over. The cloud worker is now sending.");
        } catch (handoffError) {
          setWorkerDriven(false);
          workerDrivenRef.current = false;
          // Do not leave a running worker campaign behind if ownership could
          // not be transferred. The browser remains the sole sender.
          try {
            await setBackgroundWorkerEnabled({ data: { enabled: false } });
          } catch { /* preserve the original handoff error */ }
          toast.error(handoffError instanceof Error ? handoffError.message : "The running campaign could not be handed to the Background Worker.");
          throw handoffError;
        }
      } else {
        toast.success(next ? "Background Worker is on. New campaigns will run in the cloud." : result.paused ? `Background Worker is off. ${result.paused} running campaign(s) paused safely.` : "Background Worker is off.");
      }
      await refreshWorkerStatus();
    } catch (error) {
      if (handoffCampaignId && !handoffCompleted) {
        setWorkerDriven(false);
        workerDrivenRef.current = false;
      }
      toast.error(error instanceof Error ? error.message : "Could not update the Background Worker.");
    } finally {
      setWorkerBusy(false);
    }
  }

  // Live progress for worker campaigns: Supabase Realtime + 5-second fallback polling.
  useEffect(() => {
    const campaignId = persistentWorkspaceCampaignIdRef.current;
    if (!workerDriven || !signedIn || !campaignId) return;
    let disposed = false;
    let inFlight = false;
    const pull = async () => {
      if (disposed || inFlight) return;
      inFlight = true;
      try {
        const state = await getWorkspaceCampaignState({ data: { campaignId } });
        if (disposed) return;
        const status = String(state.campaign.status);
        setWorkerCounts((current) => ({ campaignId, total: state.total, sent: state.sent, pending: state.pending, sending: state.sending, uncertain: state.uncertain, status, lastError: state.campaign.last_error ?? null, senderEmail: current?.senderEmail ?? null }));
        const serverSent = new Set(state.recipients.filter((r) => r.status === "sent").map((r) => r.email));
        const newly = generatedRef.current.filter((g) => !g.sent && serverSent.has(g.email.trim().toLowerCase()));
        if (newly.length) {
          const reconciled = generatedRef.current.map((g) => serverSent.has(g.email.trim().toLowerCase()) ? { ...g, sent: true } : g);
          generatedRef.current = reconciled;
          setGenerated(reconciled);
          for (const g of newly) sentRecipientEmailsRef.current.add(g.email.trim().toLowerCase());
          setSentRecipientEmails([...sentRecipientEmailsRef.current]);
        }
        if (status === "running" && engineRef.current !== "sending") {
          setEngine("sending"); setScout(true);
        } else if (status === "paused" && engineRef.current === "sending") {
          setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
          toast.info(state.campaign.last_error ? `Background Worker paused the campaign: ${state.campaign.last_error}` : "Campaign paused. Unsent recipients are kept.");
        } else if (status === "completed" || status === "cancelled") {
          setWorkerDriven(false);
          workerDrivenRef.current = false;
          try { if (uid) localStorage.removeItem(workerCampaignKey(uid)); } catch {}
          if (engineRef.current !== "idle") {
            setEngine("idle"); setScout(false);
            finishCampaignRun(status === "completed" ? "completed" : "stopped");
            if (status === "completed") toast.success(`Background campaign completed: ${state.sent} emails confirmed sent${state.uncertain ? `; ${state.uncertain} need review` : ""}.`);
          }
        }
      } catch { /* transient; next poll retries */ }
      finally { inFlight = false; }
    };
    void pull();
    const timer = window.setInterval(() => { void pull(); }, 5_000);
    const channel = supabase.channel(`worker-campaign-${campaignId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "workspace_campaigns", filter: `id=eq.${campaignId}` }, () => { void pull(); })
      .subscribe();
    return () => { disposed = true; window.clearInterval(timer); void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workerDriven, signedIn, uid]);

  async function scheduleCurrentCampaign(scheduledAt: string): Promise<boolean> {
    const due = new Date(scheduledAt);
    if (!Number.isFinite(due.getTime()) || due.getTime() < Date.now() + 30_000) {
      throw new Error("Choose a valid future date and time.");
    }
    if (!workerModeRef.current || !workerStatus?.enabled) {
      throw new Error("Turn on Background Worker before scheduling a campaign.");
    }
    if (mode === "standard") throw new Error("Standard Mode opens email drafts manually and cannot be scheduled for automatic sending.");
    if (engine === "sending" || engine === "paused") throw new Error("Pause or finish the current run before scheduling this campaign.");
    if (!validated || generatedRef.current.length === 0) throw new Error("Validate the recipient list and prepare the campaign before scheduling.");
    const eligibleRecipients = recipients.filter((row) => row.status !== "duplicate" && row.status !== "risky" && row.status !== "unverified");
    const sentKeys = new Set(generatedRef.current.filter((row) => row.sent).map(campaignMessageKey));
    const handedOffKeys = new Set(generatedRef.current.filter((row) => row.handedOff).map(campaignMessageKey));
    const blockedKeys = new Set(generatedRef.current.filter((row) => row.blocked).map(campaignMessageKey));
    const currentGenerated = buildGenerated(eligibleRecipients).map((row) => ({
      ...row,
      sent: sentKeys.has(campaignMessageKey(row)),
      handedOff: handedOffKeys.has(campaignMessageKey(row)),
      blocked: blockedKeys.has(campaignMessageKey(row)),
    }));
    const selected = currentGenerated.filter((row) => row.id >= from && row.id <= to && !row.sent && !row.handedOff && !row.blocked);
    if (!selected.length) throw new Error("There are no unsent eligible recipients in the selected campaign range.");
    if (selected.some((row) => !row.body.trim())) throw new Error("Every selected recipient needs a message body before this campaign can be scheduled.");
    const safetySubject = tplA?.subject || tplB?.subject || "";
    const safetyBody = tplA?.body || tplB?.body || selected[0]?.body || "";
    const safety = scanCampaignContent(safetySubject, safetyBody);
    if (safety.blocked) throw new Error(safetyBlockMessage(safety));
    if (!persistentWorkspaceCampaignInstanceKeyRef.current) {
      persistentWorkspaceCampaignInstanceKeyRef.current = crypto.randomUUID();
    }
    const first = selected[0]!;
    const shared = await createOrResumeWorkspaceCampaign({ data: {
      recipients: selected.map((row) => ({
        email: row.email, name: row.name || null, company: row.company || null,
        templateSlot: row.template, subject: row.subject, body: row.body,
      })),
      subject: first.subject,
      body: first.body,
      campaignInstanceKey: persistentWorkspaceCampaignInstanceKeyRef.current,
      campaignId: persistentWorkspaceCampaignIdRef.current,
      mode: mode === "group" ? "group" : "elite",
      delaySeconds: delay,
      groupVisibility: settings.groupVisibility === "cc" ? "cc" : "bcc",
      permanentSendProtection,
      preferredProfileId: activeProfileId,
    } });
    if (!shared.campaignId) throw new Error("The existing campaign could not be saved to the shared delivery ledger.");
    const scheduled = await scheduleWorkspaceCampaign({ data: {
      campaignId: shared.campaignId,
      scheduledAt: due.toISOString(),
    } });
    persistentWorkspaceCampaignIdRef.current = scheduled.campaignId;
    persistWorkspaceNow();
    setWorkerDriven(false);
    workerDrivenRef.current = false;
    try { if (uid) localStorage.removeItem(workerCampaignKey(uid)); } catch {}
    setScheduleDialogOpen(false);
    setScheduleAtInput("");
    await refreshWorkerStatus();
    await refreshWorkerEvents();
    return true;
  }

  async function startCampaign(skipPace = false): Promise<boolean> {
    // Prime Web Audio synchronously in the Execute/Approve tap, before any async work.
    unlockAudioFromGesture();
    if (engine === "paused") {
      const resumed = resumePausedCampaign("manual");
      if (resumed) return true;
      // Do not silently start a new campaign when a pause cannot be resumed.
      return false;
    }
    if ((mode === "elite" || mode === "group") && gmailProjectQuota.status !== "active") {
      toast.warning(gmailProjectQuota.status === "daily_limit"
        ? "Elite Engine is paused until Google's Gmail API daily project quota resets. Your unsent recipients are safe."
        : "Elite Engine is briefly paused by Google's Gmail API rate limit. Please wait for the cooldown.");
      return false;
    }
    if (engine === "sending") {
      toast.info("Elite Engine is already running; no second campaign was started.");
      return false;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("You're offline — reconnect to start a campaign.");
      return false;
    }
    if (mode === "standard") {
      toast.info("Standard Mode opens one email draft at a time when you tap a recipient. It does not run an automated campaign or count drafts as sent.");
      return false;
    }
    if (!validated || generated.length === 0) {
      guideTo("recipients", "Validate your list first — that is what builds the campaign.");
      return false;
    }

    // Auto-quarantine excluded rows before constructing the execution dataset.
    if (!cleanupHandled && (counts.duplicate > 0 || counts.risky > 0 || counts.unverified > 0)) {
      removeStatuses(["duplicate", "risky", "unverified"]);
      setCleanupHandled(true);
      toast.info(
        `Saved ${counts.risky + counts.unverified + counts.duplicate} risky/unverified/duplicate lead(s) to Vault. Sending safe contacts${mode === "group" ? " with Multi-Recipient Sending" : mode === "elite" ? " on Elite Engine" : " in Standard Mode"}…`,
      );
    }
    const effectiveRecipients = recipients.filter((r) => r.status !== "duplicate" && r.status !== "risky" && r.status !== "unverified");
    // Rebuild from current editor values using only eligible rows.
    const previouslySent = new Set(generatedRef.current.filter((g) => g.sent).map(campaignMessageKey));
    const previouslyHandedOff = new Set(generatedRef.current.filter((g) => g.handedOff).map(campaignMessageKey));
    const previouslyBlocked = new Set(generatedRef.current.filter((g) => g.blocked).map(campaignMessageKey));
    const currentGenerated = buildGenerated(effectiveRecipients).map((g) => ({
      ...g,
      sent: previouslySent.has(campaignMessageKey(g)),
      handedOff: previouslyHandedOff.has(campaignMessageKey(g)),
      blocked: previouslyBlocked.has(campaignMessageKey(g)),
    }));
    generatedRef.current = currentGenerated;
    setGenerated(currentGenerated);

    const selectedPreview = currentGenerated.filter((g) => g.id >= from && g.id <= to && !g.sent && !g.handedOff && !g.blocked);
    const incompleteMessages = selectedPreview.filter((g) => !g.body.trim());
    if (selectedPreview.length === 0) {
      toast.info("There are no unsent recipients in the selected range.");
      return false;
    }
    if (incompleteMessages.length > 0) {
      toast.error("Your campaign message isn't ready yet.", {
        description: "Write a message body or load a saved Snippet. A subject is optional; every selected recipient needs a message body before execution.",
        duration: 8000,
      });
      return false;
    }

    if (currentGenerated.length > to && !rangeConfirmedRef.current) {
      setRangeConfirmOpen(true);
      return false;
    }

    if (!skipPace && !oneSecOkRef.current) {
      setOneSecAsk(true);
      return false;
    }
    if ((mode === "elite" || mode === "group") && !canSendElite) {
      guideTo(
        "profiles",
        profiles.length === 0
          ? "Connect a Google profile — Elite Engine sends from your own Gmail."
          : "Every connected profile has reached its limit. Connect another to continue.",
      );
      return false;
    }
    // Clear reasons when campaign cannot start
    // Only the current generated list "sent" flags block a continue.
    // Lifetime history is for stats — Reset clears it. Server still dedupes exact same message.
    const doneEmails = new Set(
      generatedRef.current.filter((g) => g.sent).map((g) => g.email.trim().toLowerCase())
    );
    const inRange = currentGenerated.filter((g) => g.id >= from && g.id <= to);
    if (inRange.length === 0) {
      toast.error("No recipients found in selected range.");
      return false;
    }
    const unsentInRange = inRange.filter((g) => !doneEmails.has(g.email.trim().toLowerCase()) && !g.handedOff);
    if (unsentInRange.length === 0) {
      toast.info("This run already finished every row in the range. Tap Reset, rebuild the list, then Execute for a new campaign.");
      showErrorGuide({
        title: "This run is finished",
        body: "Every address in this range was already marked sent in the current list. Reset clears those marks so you can start a new campaign (new message is allowed; duplicate protection still prevents re-sending the exact same message to the same address).",
        steps: [
          "Tap Reset to clear your current list and progress.",
          "Paste or load your list again if the list was cleared.",
          "Update subject/body if this is a new outreach.",
          "Tap Execute Campaign.",
        ],
      });
      return false;
    }

    
    // Elite Engine content safety — block clear phishing / bank-fraud copy before Engine sends
    {
      const subj = (tplA?.subject || tplB?.subject || "").toString();
      const body = (tplA?.body || tplB?.body || "").toString();
      const hit = scanCampaignContent(subj, body);
      if (hit.blocked) {
        toast.error(safetyBlockMessage(hit));
        log(safetyBlockMessage(hit), "campaignPaused");
        return false;
      }
    }

    // Standard Mode keeps its existing mail-app handoff and does not require a Gmail ledger.
    if (mode === "elite" || mode === "group") {
      try {
        const firstMessage = inRange[0] ?? currentGenerated[0];
        if (!persistentWorkspaceCampaignInstanceKeyRef.current) {
          persistentWorkspaceCampaignInstanceKeyRef.current = crypto.randomUUID();
        }
        // Multi-Recipient mode sends one Gmail message per identical prepared-content group.
        // Different Elite Engine variants are queued as separate CC/BCC messages.
        const useWorker = workerModeRef.current;
        const sharedCampaign = await createOrResumeWorkspaceCampaign({ data: {
          // Full per-recipient payloads so the Background Worker can send the
          // exact prepared message without this tab staying open.
          recipients: inRange.map((g) => ({
            email: g.email, name: g.name || null, company: g.company || null,
            templateSlot: g.template, subject: g.subject, body: g.body,
          })),
          subject: firstMessage?.subject ?? "",
          body: firstMessage?.body ?? "",
          campaignInstanceKey: persistentWorkspaceCampaignInstanceKeyRef.current,
          campaignId: persistentWorkspaceCampaignIdRef.current,
          mode: mode === "group" ? "group" : "elite",
          delaySeconds: delay,
          groupVisibility: settings.groupVisibility === "cc" ? "cc" : "bcc",
          permanentSendProtection,
          preferredProfileId: activeProfileId,
        } });
        persistentWorkspaceCampaignIdRef.current = sharedCampaign.campaignId ?? null;
        if (sharedCampaign.status === "scheduled") {
          throw new Error("This campaign already has a scheduled start. Cancel or change that schedule in Background Worker before starting it immediately.");
        }
        // The campaign ID is returned asynchronously after the normal snapshot
        // may already have been written. Save it immediately so a quick app
        // close cannot lose the identity needed to continue this same campaign.
        persistWorkspaceNow();
        const serverSent = new Set<string>((sharedCampaign.sentRecipientEmails ?? []).filter((email: unknown): email is string => typeof email === "string"));
        if (serverSent.size) {
          const reconciled = currentGenerated.map((g) => serverSent.has(g.email.trim().toLowerCase()) ? { ...g, sent: true } : g);
          generatedRef.current = reconciled;
          setGenerated(reconciled);
          for (const email of serverSent) sentRecipientEmailsRef.current.add(email);
          setSentRecipientEmails((prev) => [...new Set([...prev, ...serverSent])]);
        }
        if (useWorker && sharedCampaign.campaignId) {
          // Hand delivery to the Railway worker (server re-verifies paid-plan access + toggle).
          await startWorkspaceCampaign({ data: { campaignId: sharedCampaign.campaignId } });
          setWorkerDriven(true);
          workerDrivenRef.current = true;
          try { if (uid) localStorage.setItem(workerCampaignKey(uid), sharedCampaign.campaignId); } catch {}
        } else {
          setWorkerDriven(false);
          workerDrivenRef.current = false;
          try { if (uid) localStorage.removeItem(workerCampaignKey(uid)); } catch {}
        }
      } catch (error) {
        console.error("Persistent workspace campaign could not be prepared", error);
        toast.error("Campaign could not be saved to the shared delivery ledger. No emails were sent.", { description: error instanceof Error ? error.message : "Please try again." });
        return false;
      }
  
    } else {
      persistentWorkspaceCampaignIdRef.current = null;
    }

    // Create an execution ledger only after readiness and safety checks pass.
    const riskyEmails = new Set(recipients.filter(r => (r.status === "risky" || r.status === "unverified")).map(r => r.email.trim().toLowerCase()));
    const runId = persistentWorkspaceCampaignIdRef.current ?? crypto.randomUUID();
    const runStartedAt = new Date().toISOString();
    const initialSkipped: CampaignRecipientResult[] = inRange
      .filter(g => doneEmails.has(g.email.trim().toLowerCase()) || riskyEmails.has(g.email.trim().toLowerCase()))
      .map(g => ({ email: g.email, ...(g.name ? { name: g.name } : {}), status: "skipped" as const,
        reason: doneEmails.has(g.email.trim().toLowerCase()) ? "Already marked sent in this workspace." : "Recipient is quarantined as risky.", at: runStartedAt }));
    const initialHandedOff: CampaignRecipientResult[] = inRange
      .filter(g => g.handedOff)
      .map(g => ({ email: g.email, ...(g.name ? { name: g.name } : {}), status: "handed_off" as const,
        reason: "Opened in the external mail app; delivery was not confirmed.", at: runStartedAt }));
    if (activeCampaignIdRef.current) {
      const resumeId = activeCampaignIdRef.current;
      setCampaignRuns(previous => previous.map(run => {
        if (run.id !== resumeId) return run;
        const nextRun = { ...run, status: "running" as const };
        delete nextRun.finishedAt;
        return nextRun;
      }));
    } else {
      activeCampaignIdRef.current = runId;
      setCampaignRuns(previous => [{ id: runId, startedAt: runStartedAt, mode: mode === "group" ? ("group" as const) : mode === "elite" ? ("elite" as const) : ("standard" as const), status: "running" as const,
        targetCount: inRange.length, sentCount: 0, skippedCount: initialSkipped.length, failedCount: 0,
        handedOffCount: initialHandedOff.length, recipients: [...initialSkipped, ...initialHandedOff] }, ...previous].slice(0, 5));
    }

    // Manual execution stays in Elite Engine. Rex approval is only for campaigns explicitly prepared in Rex.
    rangeConfirmedRef.current = false;
    setAutoResumePending(false);
    setEngine("sending");
    try {
      if (uid) { localStorage.setItem(campaignResumeKey(uid), "1"); localStorage.removeItem(campaignManualPauseKey(uid)); }
      localStorage.removeItem("ec-engine-resume");
    } catch {}
    setScout(true);
    log(workerDrivenRef.current
      ? "Campaign started on the Background Worker — it keeps sending even if you close the app."
      : mode === "group" ? "Campaign started — Multi-Recipient Sending is delivering through Gmail." : mode === "elite" ? "Campaign started — Elite Engine is now sending." : "Campaign started — Standard Mode is ready.", "campaignStarted");
    return true;
  }

  // each new campaign asks again about the 1-second pace
  useEffect(() => {
    if (engine !== "sending" && engine !== "paused") oneSecOkRef.current = false;
  }, [engine]);

  function pauseCampaign(): boolean {
    if (engine !== "sending" && !(workerDrivenRef.current && persistentWorkspaceCampaignIdRef.current)) return false;
    if (workerDrivenRef.current && persistentWorkspaceCampaignIdRef.current) {
      // Stops new worker claims/sends immediately; the worker re-checks status before every send.
      void pauseWorkspaceCampaign({ data: { campaignId: persistentWorkspaceCampaignIdRef.current } })
        .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Could not pause the campaign on the server."));
    }
    setAutoResumePending(false);
    if (uid) { try { localStorage.removeItem(campaignResumeKey(uid)); localStorage.setItem(campaignManualPauseKey(uid), "1"); } catch {} }
    setEngine("paused"); setScout(false); finishCampaignRun("paused", true);
    log("Campaign paused", "campaignPaused"); return true;
  }

  // When the 30-minute Personal Data Removal countdown expires, stop any live sending
  // and prevent a background/reload auto-resume until the owner chooses YES or NO.
  useEffect(() => {
    if (!eraseRequest || new Date(eraseRequest.expires_at).getTime() > eraseNow || engine !== "sending") return;
    if (workerDrivenRef.current && persistentWorkspaceCampaignIdRef.current) {
      void pauseWorkspaceCampaign({ data: { campaignId: persistentWorkspaceCampaignIdRef.current } }).catch(() => undefined);
    }
    setAutoResumePending(false);
    if (uid) {
      try { localStorage.removeItem(campaignResumeKey(uid)); } catch {}
    }
    try { localStorage.removeItem("ec-engine-resume"); } catch {}
    setEngine("paused");
    setScout(false);
    finishCampaignRun("paused", true);
    log("Campaign paused because the Personal Data Removal countdown reached its final decision.");
  }, [eraseRequest?.expires_at, eraseNow, engine, uid, log, finishCampaignRun]);

  function stopCampaign(): boolean {
    if (engine !== "sending" && engine !== "paused" && !(workerDrivenRef.current && persistentWorkspaceCampaignIdRef.current)) return false;
    if (workerDrivenRef.current && persistentWorkspaceCampaignIdRef.current) {
      void cancelWorkspaceCampaign({ data: { campaignId: persistentWorkspaceCampaignIdRef.current } })
        .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Could not cancel the campaign on the server."));
      setWorkerDriven(false);
      workerDrivenRef.current = false;
      try { if (uid) localStorage.removeItem(workerCampaignKey(uid)); } catch {}
    }
    setAutoResumePending(false);
    if (uid) { try { localStorage.removeItem(campaignResumeKey(uid)); } catch {} }
    setEngine("idle"); setScout(false); finishCampaignRun("stopped");
    log("Campaign stopped — remaining unsent rows stay available.", "campaignPaused"); return true;
  }

  const shownGenerated = generated.filter((g) =>
    genTab === "sent" ? g.sent : genTab === "pending" ? !g.sent && !g.handedOff && !g.blocked : !g.sent,
  );
  const tabList = recipients.filter((r) => r.status === tab);
  const current = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;
  // Rex uses the selected, currently active Gmail identity for email sign-offs.
  const currentGmailSenderFirstName = (current?.email.split("@")[0] ?? "")
    .split(/[._+-]/)[0] ?? ""
    .replace(/[^a-zA-ZÀ-ÿ'-]/g, "")
    .replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase());

  const duplicatePress = useLongPress(() => {
    if (counts.duplicate > 0) setConfirming({ kind: "duplicate", count: counts.duplicate });
  }, 2000);
  const riskyPress = useLongPress(() => {
    if (counts.risky + counts.unverified > 0) setConfirming({ kind: "risky", count: counts.risky + counts.unverified });
  }, 2000);
  const editListPress = useLongPress(() => {
    if (recipients.length === 0) return;
    // 24HR activity is only a suggested starting count. Removal is independent
    // of delivery status and always operates on the current validated list.
    const activityCount = entitlements?.sent24h ?? 0;
    const suggestedCount = Math.min(activityCount, recipients.length);
    const answer = window.prompt(
      `Current validated list: ${recipients.length.toLocaleString()} recipients. 24HR activity suggests ${suggestedCount.toLocaleString()} to remove. Enter how many recipients to remove (sent or unsent).`,
      String(Math.max(suggestedCount, 1)),
    );
    if (answer === null) return;
    const count = Number(answer.trim());
    if (!Number.isSafeInteger(count) || count < 1 || count > recipients.length) {
      toast.error(`Enter a whole number from 1 to ${recipients.length.toLocaleString()}.`);
      return;
    }
    // Remove the requested number from the current validated list in its
    // existing order, regardless of sent status or recipient classification.
    const removed = recipients.slice(0, count);
    const keep = recipients.slice(count);
    archiveToVault(removed);
    // Preserve existing validation and generated campaign records for every
    // remaining address. Do not rebuild, revalidate, or reopen the raw import.
    const keepKeys = new Set(keep.map((r) => r.email.trim().toLowerCase()));
    const nextGenerated = generatedRef.current.filter((g) => keepKeys.has(g.email.trim().toLowerCase()));
    setRecipients(keep);
    setRaw(keep.map((r) => r.email).join("\n"));
    setGenerated(nextGenerated);
    generatedRef.current = nextGenerated;
    setTo((currentTo) => Math.min(currentTo, Math.max(nextGenerated.length, 1)));
    // Leave validated and editing unchanged: this only cleans the current list.
    persistWorkspaceNow();
    toast.success(`Removed ${removed.length.toLocaleString()} recipient(s), whether sent or unsent. Remaining classifications were preserved; removed addresses were saved in Vault.`);
  }, 2500);


  useEffect(() => {
    if (accepted && authChecked && !signedIn) void navigate({ to: "/auth" });
  }, [accepted, authChecked, signedIn, navigate]);

  if (!accepted) {
    return (
      <Onboarding
        onAccept={() => {
          writeOnboarding(TERMS_VERSION);
          setAccepted(true);
        }}
      />
    );
  }

  // Master Login gate: the workspace never opens without a signed-in master account.
  if (!authChecked || !signedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-[13px] text-ink-soft">
        Checking your account…
      </div>
    );
  }

  function scrollRexDestination(selector?: string) {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const main = document.querySelector("[data-ec-main-scroll]") as HTMLElement | null;
      main?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      const menu = document.querySelector("[data-ec-menu-scroll]") as HTMLElement | null;
      menu?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      if (selector) {
        window.setTimeout(() => {
          document.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 80);
      }
    } catch {
      /* scroll optional */
    }
  }

  function handleRexNavigation(p: AssistPlace) {
            setRexReturnAvailable(true);
            scrollRexDestination();
            const activeRexId = (() => { try { return window.localStorage.getItem(`rex-last-conversation:${uidRef.current ?? ""}`); } catch { return null; } })();
            if (activeRexId) setRexResumeConversationId(activeRexId);
            if (p === "workspace") {
              setAssistOpen(false);
              setRexStudioOpen(false);
              setRexPersonalDestinationId(null);
              setFeatureStudio(null);
              setRadarOpen(false);
              setVaultOpen(false);
              setStudioOpen(false);
              setChatOpen(false);
              setChatSettingsOpen(false);
              setTeamOpen(false);
              setAdminOpen(false);
              setAppealsOpen(false);
              setPanel("none");
              setMenuView("root");
            } else if (p === "erase-data" || p === "clear-cache") {
              // Personal Data Removal + Clear Local Cache live under Settings, not the root menu.
              setAssistOpen(false);
              setFeatureStudio(null);
              setRadarOpen(false);
              setVaultOpen(false);
              setStudioOpen(false);
              setChatOpen(false);
              setChatSettingsOpen(false);
              setTeamOpen(false);
              setPanel("menu");
              setMenuView("settings");
              window.setTimeout(() => {
                const sel = p === "erase-data" ? "[data-ec-menu-erase]" : "[data-ec-menu-clear-cache]";
                const el = document.querySelector(sel);
                if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                else document.querySelector("[data-ec-menu-scroll]")?.scrollTo({ top: 9999, behavior: "smooth" });
              }, 100);
            } else if (p === "reset-workspace") {
              setAssistOpen(false);
              setFeatureStudio(null);
              setPanel("menu");
              setMenuView("root");
              window.setTimeout(() => {
                const el = document.querySelector("[data-ec-reset-workspace]");
                if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 100);
            
            } else if (p === "erase-data" || p === "settings-erase-data" || p === "clear-cache" || p === "settings-clear-cache" || p === "export-data" || p === "settings-export-data") {
              setAssistOpen(false);
              setFeatureStudio(null);
              setRadarOpen(false);
              setVaultOpen(false);
              setStudioOpen(false);
              setChatOpen(false);
              setChatSettingsOpen(false);
              setTeamOpen(false);
              setPanel("menu");
              setMenuView("settings");
              window.setTimeout(() => {
                const sel =
                  p === "clear-cache" || p === "settings-clear-cache" ? "[data-ec-menu-clear-cache]" :
                  p === "export-data" || p === "settings-export-data" ? "[data-ec-menu-export]" :
                  "[data-ec-menu-erase]";
                const el = document.querySelector(sel);
                if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                else document.querySelector("[data-ec-menu-scroll]")?.scrollTo({ top: 9999, behavior: "smooth" });
              }, 120);
            } else if (p === "settings-campaign-protection" || p === "protection") {
              setAssistOpen(false); setPanel("menu"); setMenuView("campaignProtection");
            } else if (p === "settings-smart-fill-history" || p === "history") {
              setAssistOpen(false); setPanel("menu"); setMenuView("history");
            } else if (p === "settings-notifications" || p === "notifications") {
              setAssistOpen(false); setPanel("menu"); setMenuView("notifications");
            } else if (p === "background-worker") {
              setAssistOpen(false);
              setPanel("menu");
              setMenuView("backgroundWorker");
            } else if (p === "settings-tools" || p === "tools") {
              setAssistOpen(false); setPanel("menu"); setMenuView("tools");
            } else if (p === "account-management" || p === "change-password" || p === "reset-password" || p === "delete-account" || p === "account-subscription") {
              setAssistOpen(false);
              setPanel("menu");
              if (p === "account-subscription") {
                setSubscriptionReturnTo("accountDetails");
                setMenuView("subscription");
              } else {
                setAccountInitialPage(p === "change-password" ? "changePassword" : p === "reset-password" ? "resetPassword" : "overview");
                setMenuView("accountDetails");
              }
            } else if (p === "settings-subscription" || p === "subscription") {
              setAssistOpen(false); setSubscriptionReturnTo("settings"); setPanel("menu"); setMenuView("subscription");
            } else if (p === "settings-night-mode-light" || p === "night-mode") {
              setAssistOpen(false);
              if (canCustomize) { openFeatureStudio("nightMode"); }
              else { setPanel("menu"); askUpgrade("Ambient Effects and interface customization require Elite Connectere ProMaxx.", true); }
            } else if (p === "settings-interface" || p === "appearance") {
              setAssistOpen(false); setStudioReturnToMenuView(rememberMenuView()); setStudioOpen(true); setPanel("none");
            } else if (p === "reset-workspace") {
              setAssistOpen(false); setPanel("menu"); setMenuView("root");
              window.setTimeout(() => document.querySelector("[data-ec-reset-workspace]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
} else if (p === "workspace-menu" || p === "logout" || p === "export-data" || p === "reset-workspace" || p === "erase-data" || p === "clear-cache") {
              setFeatureStudio(null);
              setRadarOpen(false);
              setVaultOpen(false);
              setStudioOpen(false);
              setChatOpen(false);
              setChatSettingsOpen(false);
              setTeamOpen(false);
              setPanel("menu");
              setMenuView("root");
              window.setTimeout(() => {
                const menu = document.querySelector("[data-ec-menu-scroll]");
                if (p === "erase-data") {
                  const el = document.querySelector("[data-ec-menu-erase]");
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                  else menu?.scrollTo({ top: menu.scrollHeight, behavior: "smooth" });
                } else if (p === "reset-workspace") {
                  const el = document.querySelector("[data-ec-reset-workspace]");
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                } else if ((p === "logout" || p === "export-data" || p === "clear-cache") && menu) menu.scrollTo({ top: menu.scrollHeight, behavior: "smooth" });
                else menu?.scrollTo({ top: 0, behavior: "instant" });
              }, 80);
            } else if (p === "account") {
              setAssistOpen(false);
              navigate({ to: "/account" });
            } else if (p === "recipients") {
              setPanel("none");
              setFeatureStudio(null);
              window.setTimeout(() => document.querySelector("[data-ec-recipients]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
            } else if (p === "recipient-valid" || p === "recipient-duplicate" || p === "recipient-risky") {
              setPanel("none");
              setFeatureStudio(null);
              setTab(p === "recipient-valid" ? "valid" : p === "recipient-duplicate" ? "duplicate" : "risky");
              window.setTimeout(() => document.querySelector("[data-ec-recipients]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
            } else if (p === "campaign-execution" || p === "campaign-progress") {
              setPanel("none");
              setFeatureStudio(null);
              const selector = p === "campaign-execution" ? '[data-tour="execute"]' : '[data-tour="progress"]';
              window.setTimeout(() => {
                const target = document.querySelector(selector);
                if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
                else document.querySelector("[data-ec-recipients]")?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 80);
            } else if (p === "connect-gmail") {
              if (mode !== "elite") {
                toast.info("Gmail profile connection is available in Elite Engine mode. Switch modes to open this section.");
              } else {
                setPanel("none");
                window.setTimeout(() => {
                  const target = document.querySelector('[data-tour="connect"]') ?? profilesRef.current;
                  target?.scrollIntoView({ behavior: "smooth", block: "center" });
                }, 80);
              }
            } else if (p === "appearance") {
              setMenuView("appearance");
              setPanel("menu");
              window.setTimeout(() => document.querySelector("[data-ec-menu-scroll]")?.scrollTo({ top: 0, behavior: "instant" }), 0);
            } else if (p.startsWith("rex-feature-")) {
              const id = p.slice("rex-feature-".length);
              if (/^[0-9a-f-]{36}$/i.test(id)) window.location.assign("/rex/" + id);
              else toast.error("That dynamic feature route is invalid.");
            } else if (p.startsWith("rex-destination-")) {
              const id = p.slice("rex-destination-".length);
              if (/^[0-9a-f-]{36}$/i.test(id)) setRexPersonalDestinationId(id);
              else toast.error("That personal workspace destination is invalid.");
            } else if (p === "snippets-add") {
              setRadarTab("snippets");
              setRadarOpen(true);
              showPanelTip("radar");
              window.setTimeout(() => { try { window.dispatchEvent(new CustomEvent("ec-snippets-add-open")); } catch {} }, 120);
            } else if (p === "rex-monitor" || p === "campaign-monitor") {
              setRexStudioOpen(true);
              window.setTimeout(() => document.querySelector("[data-rex-monitor]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
            } else if (p === "radar" || p === "vault" || p === "snippets" || p === "monitor") {
              setRadarTab(p);
              setRadarOpen(true); showPanelTip("radar");
            } else if (p === "settings") {
              setMenuView("settings");
              setPanel("menu");
              window.setTimeout(() => document.querySelector("[data-ec-menu-scroll]")?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }), 0);
            } else if (p === "chat") {
              if (chatEligible) setChatOpen(true);
              else askUpgrade("Private Chat is a Premium and Elite Connectere ProMaxx feature.", true);
            } else if (p === "upgrade") {
              askUpgrade("Choose the plan that fits you.");
            } else if (p === "support-contact") {
              setAssistOpen(false);
              navigate({ to: "/support" });
            } else if (p === "support" || p === "appeals") {
              setAppealsOpen(true);
            } else if (p === "admin") {
              if (companyAdminAccess) setAdminOpen(true);
              else setAppealsOpen(true);
            } else if (p.startsWith("tracker-run-")) {
              setFeatureStudioFilter({ runId: p.slice("tracker-run-".length) });
              openFeatureStudio("tracker");
            } else if (p === "tracker-today") {
              setFeatureStudioFilter({ campaign: "today" });
              openFeatureStudio("tracker");
            } else if (p === "tracker-skipped" || p === "tracker-failed" || p === "tracker-completed" || p === "tracker-paused" || p === "tracker-running") {
              setFeatureStudioFilter({ campaign: p.replace("tracker-", "") });
              openFeatureStudio("tracker");
            } else if (p === "activity-campaign" || p === "activity-system") {
              setFeatureStudioFilter({ activity: p === "activity-campaign" ? "campaign" : "system" });
              openFeatureStudio("activity");
            } else if (p === "activity" || p === "planner" || p === "tracker" || p === "smartfill" || p === "sending") {
              setFeatureStudioFilter({});
              openFeatureStudio(p === "smartfill" ? "smartFill" : p as "tracker" | "planner" | "activity" | "sending");
            } else if (p === "rex-studio" || p === "rex-memory") {
              setRexStudioInitialSection(p === "rex-memory" ? "memory" : undefined);
              setRexStudioOpen(true);
              if (p === "rex-memory") {
                window.setTimeout(() => document.querySelector("[data-rex-memory]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
              }
            } else if (p === "studio") {
              setStudioOpen(true);
            } else if (p === "night-mode") {
              if (canCustomize) { openFeatureStudio("nightMode"); }
              else askUpgrade("Ambient Effects and Appearance Studio require Elite Connectere ProMaxx.", true);
            } else if (p === "hotspot") {
              setTeamOpen(true);
            } else if (p === "quarantine") {
              setVaultOpen(true);
            } else if (p === "protection" || p === "notifications" || p === "subscription" || p === "scope" || p === "history" || p === "tools") {
              setMenuView(p === "protection" ? "campaignProtection" : p);
              setPanel("menu");
            } else if (p === "gmail-profiles") {
              if (mode !== "elite") {
                toast.info("Connected Gmail profiles are shown in Elite Engine mode. Switch modes in the workspace to open that section.");
              } else {
                setPanel("none");
                window.setTimeout(() => profilesRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
              }
            } else if (p === "delay-settings") {
              setPanel("none");
              window.setTimeout(() => document.querySelector('[data-tour="pace"]')?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
            } else if (p === "chat-settings") {
              if (chatEligible) { setChatOpen(true); setChatSettingsOpen(true); }
              else askUpgrade("Private Chat is a Premium and Elite Connectere ProMaxx feature.", true);
            } else if (p === "templates") {
              // Focus the main workspace template editors
              setPanel("none");
              window.setTimeout(() => document.querySelector('[data-tour="templates"]')?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
            } else if (p === "notifications-bell") {
              setPanel("bell");
            } else if (p === "inbox-cleanup") {
              setAssistOpen(false);
              setPanel("menu");
              setMenuView("inboxCleanup");
            } else if (p === "professional-inbox" || p === "mailbox") {
              // Rex navigation to the real Gmail mailbox. Close Rex/studios
              // first, then open the Professional Inbox (Gmail folders).
              setAssistOpen(false);
              setRexStudioOpen(false);
              setFeatureStudio(null);
              setRadarOpen(false);
              setVaultOpen(false);
              setStudioOpen(false);
              setChatOpen(false);
              setChatSettingsOpen(false);
              setTeamOpen(false);
              setPanel("none");
              setInboxOpen(true);
            } else if (p === "learn-more") {
              navigate({ to: "/learn-more" });
            } else if (p === "privacy") {
              navigate({ to: "/privacy" });
            } else if (p === "terms") {
              navigate({ to: "/terms" });
            } else if (p === "tour" || p === "settings-walkthrough") {
              // Both registered walkthrough destinations start the existing guided tour.
              resetTour();
              setTipsOff(false);
            }

  }

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-white pb-6">
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-2.5 px-4 py-2.5">
          <div className="flex size-8 items-center justify-center rounded-full bg-ink">
            <div className="flex size-5 items-center justify-center rounded-[6px] bg-brand">
              <Mail className="size-3 text-white" />
            </div>
          </div>
          <h1 className="text-[16px] font-bold tracking-tight">
            <span className="text-ink">Elite </span><span className="text-brand">Connectere</span>
          </h1>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              aria-label="Notifications" data-ec-notifications-bell=""
              data-tour="bell"
              onClick={() => setPanel((p) => (p === "bell" ? "none" : "bell"))}
              className={`relative flex size-8 items-center justify-center rounded-full border border-line ${
                panel === "bell" ? "bg-soft text-brand" : "text-ink"
              }`}
            >
              <Bell className="size-4" />
              {notes.length > 1 && (
                <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brand" />
              )}
            </button>
            <button
              aria-label="Menu"
              data-tour="menu"
              onClick={openMenu}
              className={`relative z-30 flex size-8 items-center justify-center rounded-full border border-line ${
                panel === "menu" ? "bg-soft text-brand" : "text-ink"
              }`}
            >
              <Menu className="size-4" />
            </button>
          </div>
        </div>

        {panel === "bell" && (
          <div className="mx-auto max-w-xl animate-fade-in px-4 pb-3">
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="label-caps">Notifications</span>
                <button onClick={() => setPanel("none")} aria-label="Close">
                  <X className="size-3.5 text-ink-soft" />
                </button>
              </div>
              <ul className="mt-1.5 max-h-48 space-y-1.5 overflow-y-auto">
                {notes.map((n, i) => (
                  <li key={`${n}-${i}`} className="text-[12px] leading-snug text-ink-soft">
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {panel === "menu" && (
          <>
            <button
              aria-label="Close menu"
              onClick={() => setPanel("none")}
              className="fixed inset-0 z-10 cursor-default bg-ink/5"
            />
            <div className={`pointer-events-none fixed z-20 mx-auto ${menuView === "accountDetails" || menuView === "subscription" || menuView === "backgroundWorker" || menuView === "inboxCleanup" ? "inset-0 z-50 max-w-none px-0" : "inset-x-0 top-[54px] max-w-xl px-4"}`}>
              <div data-ec-menu-scroll="true" className={`pointer-events-auto overflow-y-auto overscroll-contain bg-white ${menuView === "accountDetails" || menuView === "subscription" || menuView === "backgroundWorker" || menuView === "inboxCleanup" ? "h-[100dvh] w-screen max-w-none max-h-[100dvh] overflow-x-hidden rounded-none border-0 shadow-none" : "ml-auto max-h-[calc(100dvh-70px)] w-[74%] origin-top-right animate-scale-in rounded-2xl border border-line shadow-[0_18px_44px_-26px_oklch(0.31_0.128_268/28%)]"}`}>
                                {menuView === "root" && (
                  <div className="animate-fade-in">
                    <p className="label-caps px-3.5 py-2.5">Workspace menu</p>
                    <div className="divide-y divide-line border-t border-line">
                      {settings.sendingMode === "both" && (
                        <MenuToggle
                          icon={Zap}
                          label="Elite Engine mode"
                          on={mode === "elite"}
                          onClick={() => switchMode(mode === "elite" ? "standard" : "elite")}
                        />
                      )}
                      <MenuToggle
                        icon={Shuffle}
                        label="2-Way rotation"
                        on={twoWay}
                        onClick={() => updateTwoWayRotation(!twoWay)}
                      />
                      <MenuRow
                        icon={Database}
                        label="Recipient Quarantine"
                        sub={`${quarantineVault.length} excluded/risky leads saved`}
                        onClick={() => { setVaultOpen(true); setPanel("none"); }}
                      />
                      <MenuRow
                        icon={ScrollText}
                        label="Activity History"
                        sub={`${notes.length} recorded events`}
                        onClick={() => { openFeatureStudio("activity"); setPanel("none"); }}
                      />
                      <MenuRow
                        icon={NotebookPen}
                        label="Planner & Notes"
                        sub={`${planner.length} saved notes & plans`}
                        onClick={() => openFeatureStudio("planner")}
                      />
                      <MenuRow
                        icon={RotateCcw}
                        label="Reset workspace"
                        dataAttr="data-ec-reset-workspace"
                        danger
                        onClick={() => {
                          if (!window.confirm("Reset this workspace? The current campaign will be stopped and unsent recipients will remain saved in campaign history.")) return;
                          resetWorkspace();
                          setPanel("none");
                          setNotes(["Workspace reset"]);
                        }}
                      />
                    </div>
                    <div className="border-t border-line">
                      <MenuRow
                        icon={Settings}
                        label="Settings"
                        dataAttr="data-tour" dataAttrValue="settings-entry"
                        sub="Customization, sounds, protection, hotspot & account"
                        onClick={() => setMenuView("settings")}
                      />
                      <MenuRow
                        icon={LogOut}
                        label="Logout"
                        danger
                        onClick={() => {
                          setAutoResumePending(false);
                          setEngine("idle");
                          setScout(false);
                          if (uid) { try { localStorage.removeItem(campaignResumeKey(uid)); } catch {} }
                          finishCampaignRun("stopped");
                          activeCampaignIdRef.current = null;
                          setPanel("none");
                          setChatOpen(false);
                          setActiveChat(null);
                          setEntitlements(null);
                          setSettings(DEFAULT_SETTINGS);
                          setNotes(["Workspace ready — no campaign running"]);
                          applyAppearance(DEFAULT_SETTINGS, false);
                          toast.dismiss();
                          void supabase.auth.signOut();
                        }}
                      />
                    </div>
                  </div>
                )}

                {menuView === "settings" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("root")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Settings" size={30} />
                      <span className="label-caps">Settings</span>
                    </button>
                    <div className="border-t border-line">
                      <div className="p-3">
                        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3">
                          <Search className="size-4 text-ink-soft" />
                          <input
                            value={settingsSearch}
                            onChange={(event) => setSettingsSearch(event.target.value)}
                            placeholder="Search anywhere in Elite Connectere"
                            className="min-w-0 flex-1 bg-transparent text-base outline-none"
                            aria-label="Search anywhere in Elite Connectere"
                          />
                        </label>
                      </div>
                      {settingsSearch.trim() && (
                        <div className="border-b border-line px-3 pb-3">
                          {applicationSearchResults.map((result) => (
                            <button
                              key={result.place}
                              type="button"
                              onClick={() => {
                                setSettingsSearch("");
                                if (result.place.startsWith("settings-search-")) {
                                  const match = settingsSearchItems.find(([label]) => result.place.endsWith(label.toLowerCase().replace(/[^a-z0-9]+/g, "-")));
                                  if (match) {
                                    if (match[2] === "accountDetails") {
                                      setAccountInitialPage(match[0] === "Change Password" ? "changePassword" : match[0] === "Reset Password" ? "resetPassword" : "overview");
                                    }
                                    if (match[2] === "subscription") setSubscriptionReturnTo("settings");
                                    if (match[0] === "Ambient Effects") {
                                      openFeatureStudio("nightMode");
                                      return;
                                    }
                                    if (match[0] === "Appearance Studio") {
                                      setStudioReturnToMenuView(rememberMenuView());
                                      setStudioOpen(true);
                                      setPanel("none");
                                      return;
                                    }
                                    setMenuView(match[2]);
                                  }
                                  return;
                                }
                                handleRexNavigation(result.place as AssistPlace);
                              }}
                              className="flex min-h-14 w-full items-center gap-2 rounded-lg px-2 text-left active:bg-soft"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-semibold text-ink">{result.label}</span>
                                <span className="block truncate text-[11px] text-ink-soft">{result.purpose}</span>
                              </span>
                              <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wide text-ink-soft">{result.kind}</span>
                            </button>
                          ))}
                          {applicationSearchResults.length === 0 && <p className="px-2 py-2 text-[12px] text-ink-soft">No matching destinations. Try describing what you want to do, or ask Rex in your own words.</p>}
                        </div>
                      )}
                      <section className="mx-3 my-3 rounded-2xl border border-line bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.05)]">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-ink">Inbox Cleanup Mode</p>
                            <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">Reserve selected Gmail profiles for scheduled inbox monitoring and keep them out of bulk campaigns.</p>
                          </div>
                          <Toggle on={settings.inboxCleanup.enabled} onClick={() => {
                            const previous = settings.inboxCleanup;
                            const enabled = !previous.enabled;
                            const next = { ...previous, enabled };
                            updateSettings({ inboxCleanup: next });
                            void syncInboxCleanupProfiles({ data: {
                              enabled, profileIds: next.profileIds,
                              schedule: { activeDays: next.activeDays, startHour: next.startHour, endHour: next.endHour, dailyStart: next.dailyStart, dailyIncrease: next.dailyIncrease, dailyMaximum: next.dailyMaximum, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" },
                            } }).catch((error) => {
                              updateSettings({ inboxCleanup: previous });
                              toast.error(error instanceof Error ? error.message : "Inbox Cleanup profile locks could not be saved.");
                            });
                            if (enabled) setMenuView("inboxCleanup");
                          }} />
                        </div>
                        <button type="button" onClick={() => setMenuView("inboxCleanup")} className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-brand/25 bg-brand-soft px-3.5 text-left text-[12px] font-bold text-brand hover:bg-brand/10">
                          <span>Open Inbox Cleanup Studio</span><span aria-hidden="true">→</span>
                        </button>
                      </section>
                      <MenuRow
                        icon={ShieldCheck}
                        label="Duplicate-Send Protection"
                        sub="Permanent duplicate protection and Gmail rotation"
                        onClick={() => setMenuView("campaignProtection")}
                      />
                      <MenuRow
                        icon={Server}
                        label="Background Worker"
                        sub="Keep campaigns sending while the app is closed"
                        badge={!entitlements?.backgroundWorker ? "Paid plan" : workerStatus?.enabled ? "Active" : "Off"}
                        onClick={() => setMenuView("backgroundWorker")}
                      />
                      <MenuRow
                        icon={ClipboardList}
                        label="Saved Recipient Lists"
                        sub={`${smartFillHistory.length}/3 saved email sets`}
                        onClick={() => setMenuView("history")}
                      />
                      <MenuRow
                        icon={BellRing}
                        label="Notifications & Sounds"
                        sub="Choose which system events notify you"
                        onClick={() => setMenuView("notifications")}
                      />
                      <MenuRow
                        icon={Waves}
                        label="Ambient Effects"
                        sub="Colours, speed and edge coverage"
                        onClick={() => {
                          if (!canCustomize) {
                            askUpgrade("Ambient Effects is a Elite Connectere ProMaxx feature.", true);
                            return;
                          }
                          openFeatureStudio("nightMode");
                        }}
                      />
                      {rexEligible && (
                      <MenuRow
                        icon={Bot}
                        label="Rex Studio"
                        sub="Rex automation and device-local conversation memory"
                        onClick={() => {
                          setRexStudioReturnToMenuView(rememberMenuView());
                          setRexStudioOpen(true);
                          setPanel("none");
                        }}
                      />
                      )}
                      <MenuRow
                        icon={MessageCircle}
                        label="Chat Settings"
                        sub={
                          chatEligible
                            ? "Chat username, chat sounds and message options"
                            : "Private Chat is Premium and ProMaxx"
                        }
                        onClick={() => {
                          if (!chatEligible) {
                            askUpgrade("Private Chat is a Premium and Elite Connectere ProMaxx feature.", true);
                            return;
                          }
                          setChatSettingsReturnToMenuView(rememberMenuView());
                          setChatSettingsOpen(true);
                          setPanel("none");
                        }}
                      />
<MenuRow
                        icon={Share2}
                        label="Hotspot"
                        sub="Share subscription benefits; Gmail slots and Chat Energy are shared"
                        onClick={() => {
                          setTeamReturnToMenuView(rememberMenuView());
                          setTeamOpen(true);
                          setPanel("none");
                        }}
                      />
                      <MenuToggle
                        icon={RouteIcon}
                        label="Guided Tour"
                        on={!tipsOff}
                        onClick={() => {
                          const turnOn = tipsOff;
                          setTourEnabled(turnOn);
                          setTipsOff(!turnOn);
                          toast.info(turnOn ? "Guided Tour turned on" : "Guided Tour turned off");
                        }}
                      />
                      <MenuRow
                        icon={Target}
                        label="Campaign Range Size"
                        sub={`Default campaign range: ${defaultScope} recipients`}
                        onClick={() => setMenuView("scope")}
                      />
                      <MenuRow
                        icon={MessageSquareWarning}
                        label="Support & Appeals"
                        sub="Send a complaint, question or appeal to Elite Connectere support"
                        onClick={() => { setAppealsReturnToMenuView(rememberMenuView()); setAppealsOpen(true); setPanel("none"); }}
                      />
                      <MenuRow
                        icon={Wrench}
                        label="Feature Controls"
                        sub="Smart Fill, tracker, planner and sending modes"
                        onClick={() => setMenuView("tools")}
                      />
                      <MenuRow
                        icon={Sparkles}
                        label="App Tips & Shortcuts"
                        sub="Learn how to use gestures, quick actions and useful app features"
                        onClick={() => setMenuView("shortcuts")}
                      />
                      <MenuRow
                        icon={PanelsTopLeft}
                        label="Appearance Studio"
                        sub={canCustomize ? "Colours, type, shape and density" : "Elite Connectere ProMaxx"}
                        onClick={() => {
                          setStudioReturnToMenuView(rememberMenuView());
                          setStudioOpen(true);
                          setPanel("none");
                        }}
                      />
                      {!GOOGLE_REVIEW_MODE && (
                        <MenuRow
                          icon={WalletCards}
                          label="Subscription"
                          sub={
                            entitlements?.plan && entitlements.plan !== "free"
                              ? (entitlements.plan === "promaxx" ? "Elite Connectere ProMaxx active" : entitlements.plan.charAt(0).toUpperCase() + entitlements.plan.slice(1) + " active")
                              : entitlements?.trialActive
                                ? "Free trial running"
                                : "Free plan"
                          }
                          onClick={() => { setSubscriptionReturnTo("settings"); setMenuView("subscription"); }}
                        />
                      )}
                      <MenuRow
                        icon={FileDown}
                        label="Export Campaign Data"
                        dataAttr="data-ec-menu-export"
                        sub="Download campaign logs"
                        onClick={exportCsv}
                      />
                      <MenuRow
                        icon={Brush}
                        label="Clear Activity History"
                        sub="Clear recorded workspace activity without changing campaigns"
                        onClick={() => {
                          setNotes([]);
                          toast.success("Activity history cleared");
                        }}
                      />
                      <MenuRow
                        icon={Trash2}
                        label="Erase Data"
                        dataAttr="data-ec-menu-erase"
                        sub="30-minute delay, cancel option, then full personal-data decision"
                        danger
                        onClick={() => setEraseWarningOpen(true)}
                      />
                      <MenuRow
                        icon={UserRoundCog}
                        label="Account Management"
                        sub="Login email, password security and account removal"
                        onClick={() => { setAccountInitialPage("overview"); setMenuView("accountDetails"); }}
                      />
                    </div>
                  </div>
                )}

                {menuView === "inboxCleanup" && (
                  <InboxCleanupStudio
                    profiles={profiles.map((profile) => ({ id: profile.id, email: profile.email }))}
                    enabled={settings.inboxCleanup.enabled}
                    profileIds={settings.inboxCleanup.profileIds}
                    schedule={{
                      activeDays: settings.inboxCleanup.activeDays,
                      startHour: settings.inboxCleanup.startHour,
                      endHour: settings.inboxCleanup.endHour,
                      dailyStart: settings.inboxCleanup.dailyStart,
                      dailyIncrease: settings.inboxCleanup.dailyIncrease,
                      dailyMaximum: settings.inboxCleanup.dailyMaximum,
                    }}
                    onClose={() => setMenuView("settings")}
                    onEnabledChange={(enabled) => {
                      const previous = settings.inboxCleanup;
                      const next = { ...previous, enabled };
                      updateSettings({ inboxCleanup: next });
                      void syncInboxCleanupProfiles({ data: {
                        enabled, profileIds: next.profileIds,
                        schedule: { activeDays: next.activeDays, startHour: next.startHour, endHour: next.endHour, dailyStart: next.dailyStart, dailyIncrease: next.dailyIncrease, dailyMaximum: next.dailyMaximum, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" },
                      } }).catch((error) => {
                        updateSettings({ inboxCleanup: previous });
                        toast.error(error instanceof Error ? error.message : "Inbox Cleanup setting could not be saved.");
                      });
                    }}
                    onProfileIdsChange={(profileIds) => {
                      const previous = settings.inboxCleanup;
                      const next = { ...previous, profileIds };
                      updateSettings({ inboxCleanup: next });
                      void syncInboxCleanupProfiles({ data: {
                        enabled: next.enabled, profileIds,
                        schedule: { activeDays: next.activeDays, startHour: next.startHour, endHour: next.endHour, dailyStart: next.dailyStart, dailyIncrease: next.dailyIncrease, dailyMaximum: next.dailyMaximum, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" },
                      } }).catch((error) => {
                        updateSettings({ inboxCleanup: previous });
                        toast.error(error instanceof Error ? error.message : "Inbox Cleanup profile selection could not be saved.");
                      });
                    }}
                    onScheduleChange={(schedule) => {
                      const next = { ...settings.inboxCleanup, ...schedule };
                      updateSettings({ inboxCleanup: next });
                      persistInboxCleanupSchedule(next);
                    }}
                  />
                )}

                {menuView === "shortcuts" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <span className="grid size-[30px] shrink-0 place-items-center rounded-lg border border-brand/20 bg-brand-soft text-brand"><MousePointerClick className="size-4" /></span>
                      <span className="label-caps">App Tips & Shortcuts</span>
                    </button>
                    <div className="space-y-3 border-t border-line p-3">
                      <p className="text-[11.5px] leading-relaxed text-ink-soft">
                        Learn how to use helpful app actions that may not be obvious. Each tip tells you where to go, which gesture or action to use, and what it does. These instructions explain the feature; they do not run it for you.
                      </p>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Recipient list — remove recipients</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Workspace → Recipients → Edit list.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Press and hold Edit list for about 2.5 seconds.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Enter a number to remove from the current validated recipient list. This can include sent or unsent recipients. Removed addresses are saved to Vault; the remaining recipient classifications are preserved.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Duplicate recipients — review and remove</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Workspace → Recipients → Duplicate.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Press and hold Duplicate for 2 seconds.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Opens the confirmation step for removing duplicate entries.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Risky recipients — review and remove</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Workspace → Recipients → Risky.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Press and hold Risky for 2 seconds.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Opens the confirmation step for removing risky entries.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Gmail profiles — disconnect a profile</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Workspace → Gmail profiles → open the profile selector.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Press and hold the profile row for 2 seconds.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Opens the confirmation step to disconnect that Gmail profile. A normal tap still selects the profile.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Gmail daily target — edit the sending target</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Workspace → Gmail profiles → a profile's used/target number.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Press and hold the target number for about half a second.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: ProMaxx users can edit that profile's daily target (1–420). Other plans are shown the upgrade prompt.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Private Chat — conversation actions</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Private Chat → Conversations or Connections.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Open the conversation row's context menu (right-click on desktop or press-and-hold where the device exposes a context menu).
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Opens actions for Delete chat, Unfriend or Cancel. A normal tap still opens the conversation.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Private Chat — message actions and quick reply</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: Inside a Private Chat conversation, on a message bubble.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Press and hold a message for about half a second to open its action menu; swipe the message sideways to reveal Reply, then release after the reply indicator appears.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: The hold opens message actions; the swipe starts a reply to that message.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Shortcut wheel — automatic spin</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: The floating crown shortcut button, after opening the shortcut wheel.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: With the wheel open, press and hold the crown for about 2.4 seconds; release to slow the spin.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Starts an automatic wheel spin with sound and celebration effects. The spin slows after release.
                        </p>
                      </section>
                      <section className="rounded-xl border border-line p-3">
                        <p className="text-[12.5px] font-semibold text-ink">Shortcut wheel — rotate manually</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Where: The open floating shortcut wheel.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          Gesture: Drag around the wheel to rotate the shortcuts.
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                          What happens: Repositions the shortcut wheel items without opening the selected shortcut while you're dragging.
                        </p>
                      </section>
                      <p className="text-[10.5px] leading-relaxed text-ink-soft">
                        Only interactions verified in the app code are listed here. Double-tap shortcuts are not currently listed because this code inspection did not find an implemented double-tap action.
                      </p>
                    </div>
                  </div>
                )}

                {menuView === "accountDetails" && (
                  <AccountDetailsPanel
                    email={userEmail ?? ""}
                    profileName={googleProfile.name}
                    profileAvatarUrl={googleProfile.avatarUrl}
                    entitlements={entitlements}
                    onBack={() => setMenuView("settings")}
                    onOpenSubscription={() => { setSubscriptionReturnTo("accountDetails"); setMenuView("subscription"); }}
                    initialPage={accountInitialPage}
                    onDeleteAccount={() => setAccountDeleteWarningOpen(true)}
                  />
                )}

                {menuView === "scope" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Campaign Range Size" size={30} />
                      <span className="label-caps">Campaign Range Size</span>
                    </button>
                    <div className="space-y-2 border-t border-line p-3">
                      <p className="text-[11.5px] leading-snug text-ink-soft">
                        Sets the recipient-count limit for a campaign. New campaigns start from
                        the default. You can set a different limit for the current campaign. This is separate from the workspace range, which selects starting and ending recipient positions.
                      </p>
                      <label className="block text-[11.5px] font-semibold text-ink">
                        Default campaign range size
                        <input
                          type="number"
                          min={1}
                          value={defaultScope}
                          onChange={(e) => setDefaultScope(Math.max(1, Number(e.target.value) || 1))}
                          className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-[12.5px] outline-none"
                        />
                      </label>
                      <label className="block text-[11.5px] font-semibold text-ink">
                        Current campaign range size
                        <input
                          type="number"
                          min={1}
                          value={scope}
                          onChange={(e) => {
                            const n = Math.max(1, Number(e.target.value) || 1);
                            setScope(n);
                            setTo(n);
                          }}
                          className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-[12.5px] outline-none"
                        />
                      </label>
                      <button
                        onClick={() => {
                          setScope(defaultScope);
                          setTo(defaultScope);
                        }}
                        className="w-full rounded-full border border-line py-2 text-[12.5px] font-semibold text-ink"
                      >
                        Use the default for this campaign
                      </button>
                    </div>
                  </div>
                )}

                {menuView === "history" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Saved recipient lists" size={30} />
                      <span className="label-caps">Saved recipient lists</span>
                    </button>
                    <div className="border-t border-line">
                      {smartFillHistory.length === 0 ? (
                        <p className="px-3.5 py-4 text-center text-[12px] text-ink-soft">
                          No saved email sets yet. The last three lists you validate are kept here.
                        </p>
                      ) : (
                        smartFillHistory.map((s) => (
                          <button
                            key={s.savedAt}
                            onClick={() => {
                              const savedEmails = s.emails.split(/\\r?\\n/).map((email) => email.trim().toLowerCase()).filter(Boolean);
                              const currentEmails = recipients.map((recipient) => recipient.email.trim().toLowerCase());
                              const sameValidatedList = validated && currentEmails.length === savedEmails.length && currentEmails.every((email, index) => email === savedEmails[index]);
                              setRaw(s.emails);
                              if (!sameValidatedList) {
                                clearValidatedMarker(uid);
                                setRecipients([]);
                                setValidated(false);
                                setGenerated([]);
                              }
                              setEditing(!sameValidatedList);
                              setPanel("none");
                            }}
                            className="flex w-full items-center gap-2 border-b border-line px-3.5 py-2.5 text-left last:border-b-0"
                          >
                            <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">
                              {s.name}
                            </span>
                            <span className="shrink-0 text-[11.5px] text-ink-soft">
                              {s.count.toLocaleString()}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}


                {menuView === "notifications" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Notifications & Sounds" size={30} />
                      <span className="label-caps">Notifications & Sounds</span>
                    </button>
                    <div className="max-h-[420px] overflow-y-auto border-t border-line">
                      <div className="border-b border-line bg-brand-soft px-3.5 py-3">
                        <div className="flex items-start gap-2.5">
                          <Bell className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold text-ink">Set up phone alerts</span>
                            <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-soft">
                              Tap Enable, choose Allow, then keep notifications enabled for the installed app in iPhone Settings.
                            </span>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  const permission = await requestNotificationPermission();
                                  setAlertPermission(permission);
                                  if (permission === "granted") {
                                    void showSystemNotification("Elite Connectere", "Phone alerts are enabled.");
                                    toast.success("Phone alerts enabled");
                                  } else if (permission === "denied") {
                                    toast.error("Open iPhone Settings → Notifications → Elite Connectere and allow alerts.");
                                  }
                                }}
                                disabled={alertPermission === "granted" || alertPermission === "unsupported"}
                                className="min-h-11 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white disabled:opacity-50"
                              >
                                {alertPermission === "granted" ? "Enabled" : alertPermission === "unsupported" ? "Not supported here" : "Enable phone alerts"}
                              </button>
                              {alertPermission === "denied" && (
                                <span className="text-[10.5px] font-semibold text-brand">Settings must be opened manually on iPhone.</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="min-w-0 pr-2">
                          <span className="block text-[12.5px] font-semibold text-ink">Phone alerts</span>
                          <span className="block text-[11px] text-ink-soft">
                            Show an iPhone system alert for important events
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold text-ink-soft">
                          {alertPermission === "granted" ? "ALLOWED" : alertPermission === "denied" ? "BLOCKED" : alertPermission === "unsupported" ? "UNAVAILABLE" : "NOT SET UP"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <Volume2 className="size-4 shrink-0 text-brand" aria-hidden="true" />
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Notification sound</span>
                            <span className="block text-[11px] text-ink-soft">Choose the alert tone used for important events</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              playSound(settings.notificationSound, settings.sounds);
                              vibrate([45, 35, 45], settings.vibration);
                            }}
                            className="min-h-11 rounded-full border border-line px-3 text-[11px] font-semibold text-ink"
                            aria-label="Test notification sound"
                          >
                            Test
                          </button>
                          <Toggle
                            on={settings.sounds}
                            onClick={() => settings.sounds ? requestSettingOff("sounds") : updateSettings({ sounds: true })}
                          />
                        </span>
                      </div>
                      <div className="border-b border-line px-3.5 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Alert tone</span>
                            <span className="block text-[11px] text-ink-soft">Note, Bell, or Popcorn</span>
                          </span>
                          <select
                            aria-label="Alert tone"
                            value={settings.notificationSound}
                            onChange={(event) => updateSettings({ notificationSound: event.target.value as AppSettings["notificationSound"] })}
                            className="min-h-11 rounded-lg border border-line bg-white px-2 text-[16px] font-semibold text-ink"
                          >
                            <option value="note">Note</option>
                            <option value="bell">Bell</option>
                            <option value="popcorn">Popcorn</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <Send className="size-4 shrink-0 text-brand" aria-hidden="true" />
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Sending sound</span>
                            <span className="block text-[11px] text-ink-soft">Play one short sound after each email sends</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              unlockAudioFromGesture();
                              const audioStarted = await playSendSound(settings.sendingSoundVariant, true);
                              if (!audioStarted) {
                                toast.warning("Sound playback is blocked on this device. Keep Elite Connectere open, tap Test again, and check your phone's silent mode and media volume.");
                              }
                            }}
                            className="min-h-11 rounded-full border border-line px-3 text-[11px] font-semibold text-ink"
                            aria-label="Test sending sound"
                          >
                            Test
                          </button>
                          <Toggle
                            on={settings.sendingSound}
                            onClick={() => {
                              if (settings.sendingSound) {
                                requestSettingOff("sendingSound");
                              } else {
                                unlockAudioFromGesture();
                                updateSettings({ sendingSound: true });
                                void playSendSound(settings.sendingSoundVariant, true).then((audioStarted) => {
                                  if (!audioStarted) toast.warning("Sound playback is blocked on this device. Tap Sending sound → Test after allowing audio.");
                                });
                              }
                            }}
                          />
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex size-4 shrink-0 items-center justify-center text-brand" aria-hidden="true">◌</span>
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Vibration</span>
                            <span className="block text-[11px] text-ink-soft">Add haptic feedback where supported</span>
                          </span>
                        </span>
                          <Toggle
                            on={settings.vibration}
                            onClick={() => updateSettings({ vibration: !settings.vibration })}
                          />
                      </div>
                      
                      <div className="border-b border-line px-3.5 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm("Clear all activity notifications shown under the bell?")) return;
                            setNotes([]);
                            toast.success("Notifications cleared");
                          }}
                          className="w-full rounded-xl border border-line bg-soft py-2.5 text-[12.5px] font-semibold text-ink"
                        >
                          Clear activity notifications
                        </button>
                        <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
                          Removes the in-app notification list. Does not change sound or alert toggles.
                        </p>
                      </div>
                      {NOTIFICATION_KINDS.map(([key, label]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <span className="text-[12.5px] font-semibold text-ink">{label}</span>
                          <Toggle
                            on={settings.notifications[key]}
                            onClick={() =>
                              updateSettings({
                                notifications: {
                                  ...settings.notifications,
                                  [key]: !settings.notifications[key],
                                },
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {menuView === "campaignProtection" && (
                  <div className="animate-fade-in">
<button onClick={() => setMenuView("settings")} className="flex w-full items-center gap-2 px-3.5 py-2.5">
  <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Settings / Duplicate-Send Protection" size={30} />
                      <span className="label-caps">Settings / Duplicate-Send Protection</span>
  </button>
                    <div className="border-t border-line p-4 sm:p-6">
                      <div className="mx-auto max-w-2xl rounded-[2rem] border border-brand/30 bg-brand/5 p-5 shadow-[0_18px_50px_rgba(39,64,180,0.12)] sm:p-8">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[18px] font-bold leading-tight text-ink sm:text-[22px]">Permanent duplicate protection</span>
                          <span className="rounded-full border border-brand/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Active</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">Prevents the same recipient, subject, and message from being sent again across Gmail rotation, refreshing, and revalidation. Validating again keeps protected sends marked as sent and resumes from the first pending recipient.</p>
                        <label className="mt-3 flex min-h-11 items-center gap-3 text-[12px] font-semibold text-ink">
                          <input type="checkbox" checked={permanentSendProtection} disabled readOnly className="size-4 accent-brand" />
                          Enable permanent protection
                        </label>
                        <button type="button" onClick={() => setShowProtectionDetails((value) => !value)} className="mt-2 min-h-11 text-[11px] font-semibold text-brand underline underline-offset-2">{showProtectionDetails ? "Hide details" : "Learn more"}</button>
                        {showProtectionDetails && <div className="mt-2 rounded-lg bg-background/70 p-2.5 text-[11px] leading-relaxed text-ink-soft">The protection stores a unique record of the recipient, subject, and message. If one Gmail account is exhausted, sending rotates to the next eligible account, but the unique record remains shared across the whole campaign so another account cannot duplicate it.</div>}
                      </div>
                    </div>
                  </div>
                )}

                {menuView === "backgroundWorker" && (
                  <div className="animate-fade-in">
                    <button onClick={() => setMenuView("settings")} className="flex w-full items-center gap-2 px-3.5 py-2.5">
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Background Worker" size={30} />
                      <span className="label-caps">Settings / Background Worker</span>
                    </button>
                    <div className="space-y-3 border-t border-line p-4 sm:p-6">
                      <div className="mx-auto max-w-2xl rounded-[2rem] border border-brand/30 bg-brand/5 p-5 shadow-[0_18px_50px_rgba(39,64,180,0.12)] sm:p-8">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-[18px] font-bold leading-tight text-ink sm:text-[22px]">
                            <FeatureAvatar label="Background Worker" size={36} /> Background Worker
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            !entitlements?.backgroundWorker ? "border border-brand/40 text-brand" : workerStatus?.enabled ? "bg-emerald-600 text-white" : "bg-soft text-ink-soft"
                          }`}>{!entitlements?.backgroundWorker ? "Paid plan" : workerStatus?.enabled ? "Active" : "Off"}</span>
                        </div>
                        <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
                          Send your campaigns and get on with your day. Once your campaign has been started with the Background Worker, you are free to leave Elite Connectere, close your browser, go offline, or even switch off your phone. Your campaign keeps sending while you focus on other things — no need to stay online or keep your device running. Come back whenever you like to see how many emails have been sent and what is still pending, or pause, continue, or stop the campaign. Your work keeps moving even when you step away.
                        </p>
                        {entitlements?.backgroundWorker ? (
                          <button
                            type="button"
                            disabled={workerBusy}
                            onClick={() => void toggleBackgroundWorker(!workerStatus?.enabled)}
                            className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-line bg-background px-3 text-[13px] font-semibold text-ink disabled:opacity-60"
                          >
                            <span>{workerBusy ? "Updating…" : "Send while the app is closed"}</span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${workerStatus?.enabled ? "bg-brand text-white" : "bg-soft text-ink-soft"}`}>{workerStatus?.enabled ? "ON" : "OFF"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setSubscriptionReturnTo("settings"); setMenuView("subscription"); }}
                            className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-[13px] font-semibold text-white"
                          >
                            <Lock className="size-3.5" /> Choose a paid plan to unlock
                          </button>
                        )}
                        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-ink-soft">
                          <div className="rounded-xl bg-background/70 p-2.5">
                            <span className="block font-semibold text-ink">Worker connection</span>
                            <span className="capitalize">{workerStatus?.liveStatus ?? "unknown"}</span>
                            <span className="block text-[10px]">{workerStatus?.lastSeenAt ? `Updated ${new Date(workerStatus.lastSeenAt).toLocaleTimeString()}` : "Waiting for worker heartbeat"}</span>
                          </div>
                          <div className="rounded-xl bg-background/70 p-2.5">
                            <span className="block font-semibold text-ink">Running campaigns</span>
                            {workerStatus?.runningCampaigns ?? 0}
                          </div>
                        </div>
                        {workerStatus?.activeCampaign && (
                          <div className="mt-3 rounded-2xl border border-brand/25 bg-background p-3">
                            <div className="flex items-center gap-2">
                              <FeatureAvatar label="Campaign execution" size={34} />
                              <div className="min-w-0 flex-1">
                                <span className="block text-[12px] font-bold text-ink">Campaign execution</span>
                                <span className="block truncate text-[10px] text-ink-soft">{workerStatus.activeCampaign.subject || "Active email campaign"}</span>
                              </div>
                              <span className="rounded-full bg-brand/10 px-2 py-1 text-[10px] font-bold capitalize text-brand">{workerStatus.activeCampaign.status}</span>
                            </div>
                            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                              <div className="rounded-lg bg-soft/60 p-2"><strong className="block text-[15px] text-ink">{workerStatus.activeCampaign.sentCount}</strong><span className="text-[9px] text-ink-soft">Sent</span></div>
                              <div className="rounded-lg bg-soft/60 p-2"><strong className="block text-[15px] text-ink">{Math.max(0, workerStatus.activeCampaign.recipientCount-workerStatus.activeCampaign.sentCount)}</strong><span className="text-[9px] text-ink-soft">Remaining</span></div>
                              <div className="rounded-lg bg-soft/60 p-2"><strong className="block text-[15px] text-ink">{workerStatus.activeCampaign.delaySeconds}s</strong><span className="text-[9px] text-ink-soft">Send interval</span></div>
                            </div>
                            <p className="mt-2 rounded-lg bg-brand/5 px-3 py-2 text-[10.5px] leading-relaxed text-ink-soft">
                              Estimated completion: <strong className="text-ink">{new Date(Date.now() + Math.max(0, workerStatus.activeCampaign.recipientCount-workerStatus.activeCampaign.sentCount-1) * workerStatus.activeCampaign.delaySeconds * 1000).toLocaleString()}</strong>
                              <span className="block">Based on the remaining recipients and {workerStatus.activeCampaign.delaySeconds}-second send interval; actual completion can vary with Gmail response times, retries or pauses.</span>
                            </p>
                            <p className="mt-2 text-[10px] text-ink-soft">Live cloud campaign. Change the interval here or in the campaign pace controls; the worker applies the new pace without creating another campaign.</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {[3, 4, 5, 6, 7, 8].map((seconds) => (
                                <button key={seconds} type="button" onClick={() => {
                                    if ((seconds === 3 || seconds === 4) && !premium && !entitlements?.communityPromo) {
                                      askUpgrade("3s and 4s delays require Premium or Elite Connectere ProMaxx.");
                                      return;
                                    }
                                    void changeCampaignDelay(seconds);
                                  }}
                                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${workerStatus.activeCampaign?.delaySeconds === seconds ? "border-brand bg-brand text-white" : "border-line text-ink"}`}>
                                  {seconds}s
                                </button>
                              ))}
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              {workerStatus.activeCampaign.status === "running" ? (
                                <button type="button" onClick={() => pauseCampaign()} className="min-h-10 rounded-lg border border-line px-3 text-[11px] font-semibold text-ink">Pause campaign</button>
                              ) : (
                                <button type="button" onClick={() => resumePausedCampaign("manual")} className="min-h-10 rounded-lg bg-brand px-3 text-[11px] font-semibold text-white">Resume campaign</button>
                              )}
                              <button type="button" onClick={() => stopCampaign()} className="min-h-10 rounded-lg border border-red-300 px-3 text-[11px] font-semibold text-red-600">Stop campaign</button>
                            </div>
                          </div>
                        )}
                        {workerCounts && (
                          <div className="mt-3 rounded-xl bg-background/70 p-2.5 text-[11px] text-ink-soft">
                            <span className="block font-semibold text-ink">Email delivery tracker · current campaign</span>
                            <span className="mt-1 block text-ink"><strong>{workerCounts.sent}</strong> confirmed sent of <strong>{workerCounts.total}</strong> total</span>
                            <span className="mt-0.5 block">{workerCounts.pending} pending · {workerCounts.sending} in progress · {workerCounts.uncertain} need review</span>{workerCounts.senderEmail && <span className="mt-1 block">Sent through: <strong className="text-ink">{workerCounts.senderEmail}</strong></span>}
                            {workerCounts.lastError && <span className="mt-1 block text-brand">{workerCounts.lastError}</span>}
                          </div>
                        )}
                        <p className="mt-2 text-[10.5px] leading-relaxed text-ink-soft">Campaign totals and recipient outcomes stay in your online campaign history. This browser cache is only an offline fallback.</p>
                      </div>
                      {workerMode && (
                      <div className="mx-auto max-w-2xl rounded-xl border border-line bg-background/70 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="label-caps">Scheduled Campaigns</span>
                          <span className="rounded-full bg-brand/10 px-2 py-1 text-[10px] font-bold text-brand">{workerStatus?.scheduledCampaigns?.length ?? 0}</span>
                        </div>
                        {workerStatus?.scheduledCampaigns?.length ? (
                          <div className="mt-2 space-y-2">
                            {workerStatus.scheduledCampaigns.map((campaign) => {
                              const localValue = new Date(new Date(campaign.scheduledAt).getTime() - new Date(campaign.scheduledAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
                              const value = scheduledTimeDrafts[campaign.id] ?? localValue;
                              const scheduledFinishAt = new Date(new Date(value).getTime() + Math.max(0, campaign.recipientCount - 1) * campaign.delaySeconds * 1000);
                              return (
                                <div key={campaign.id} className="rounded-xl border border-line bg-background p-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate text-[12px] font-semibold text-ink">{campaign.subject || "Workspace campaign"}</p>
                                      <p className="mt-0.5 text-[10px] text-ink-soft">{campaign.recipientCount.toLocaleString()} recipients · Starts {new Date(campaign.scheduledAt).toLocaleString()}</p>
                                      <p className="mt-1 text-[10.5px] font-semibold text-brand">Estimated finish: {scheduledFinishAt.toLocaleString()}</p>
                                      <p className="text-[9.5px] text-ink-soft">Calculated using the saved {campaign.delaySeconds}-second send interval. Actual finish may vary with Gmail response times, retries or pauses.</p>
                                    </div>
                                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[9px] font-bold text-amber-800">SCHEDULED</span>
                                  </div>
                                  <div className="mt-3">
                                    <p className="mb-1.5 text-[10px] font-semibold text-ink-soft">Sending speed · shared with workspace</p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {[3, 4, 5, 6, 7, 8].map((seconds) => (
                                        <button key={seconds} type="button" onClick={() => {
                                          if ((seconds === 3 || seconds === 4) && !premium && !entitlements?.communityPromo) { askUpgrade("3s and 4s delays require Premium or Elite Connectere ProMaxx."); return; }
                                          void changeCampaignDelay(seconds, campaign.id);
                                        }} className={`min-h-8 rounded-full border px-3 text-[10px] font-semibold ${campaign.delaySeconds === seconds ? "border-brand bg-brand text-white" : "border-line text-ink"}`}>{seconds}s</button>
                                      ))}
                                    </div>
                                  </div>
                                  <label className="mt-3 block text-[10px] font-semibold text-ink-soft" htmlFor={"reschedule-" + campaign.id}>Change start time</label>
                                  <input
                                    id={"reschedule-" + campaign.id}
                                    type="datetime-local"
                                    min={new Date(Date.now() + 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)}
                                    value={value}
                                    onChange={(event) => setScheduledTimeDrafts((current) => ({ ...current, [campaign.id]: event.target.value }))}
                                    className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2.5 text-[11px] text-ink"
                                  />
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void scheduleWorkspaceCampaign({ data: { campaignId: campaign.id, scheduledAt: new Date(value).toISOString() } })
                                        .then(async () => { toast.success("Campaign schedule updated."); await refreshWorkerStatus(); await refreshWorkerEvents(); })
                                        .catch((error) => toast.error(error instanceof Error ? error.message : "Schedule could not be updated."))}
                                      className="min-h-9 rounded-full bg-brand px-3 text-[10px] font-bold text-white"
                                    >Reschedule</button>
                                    <button
                                      type="button"
                                      onClick={() => void cancelScheduledWorkspaceCampaign({ data: { campaignId: campaign.id } })
                                        .then(async () => { toast.success("Scheduled start cancelled. The campaign remains saved."); await refreshWorkerStatus(); await refreshWorkerEvents(); })
                                        .catch((error) => toast.error(error instanceof Error ? error.message : "Schedule could not be cancelled."))}
                                      className="min-h-9 rounded-full border border-line px-3 text-[10px] font-semibold text-ink"
                                    >Cancel Schedule</button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="mt-2 text-[11px] text-ink-soft">No scheduled campaigns. Schedule an existing campaign from the workspace or ask Rex to schedule it.</p>
                        )}
                      </div>
                      )}
                      {settingsSearch.trim() && (
                        <div className="border-b border-line px-3 pb-3">
                          {applicationSearchResults.map((result) => (
                            <button
                              key={result.place}
                              type="button"
                              onClick={() => {
                                setSettingsSearch("");
                                if (result.place.startsWith("settings-search-")) {
                                  const match = settingsSearchItems.find(([label]) => result.place.endsWith(label.toLowerCase().replace(/[^a-z0-9]+/g, "-")));
                                  if (match) {
                                    if (match[2] === "accountDetails") {
                                      setAccountInitialPage(match[0] === "Change Password" ? "changePassword" : match[0] === "Reset Password" ? "resetPassword" : "overview");
                                    }
                                    if (match[2] === "subscription") setSubscriptionReturnTo("settings");
                                    if (match[0] === "Ambient Effects") {
                                      openFeatureStudio("nightMode");
                                      return;
                                    }
                                    if (match[0] === "Appearance Studio") {
                                      setStudioReturnToMenuView(rememberMenuView());
                                      setStudioOpen(true);
                                      setPanel("none");
                                      return;
                                    }
                                    setMenuView(match[2]);
                                  }
                                  return;
                                }
                                handleRexNavigation(result.place as AssistPlace);
                              }}
                              className="flex min-h-14 w-full items-center gap-2 rounded-lg px-2 text-left active:bg-soft"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-semibold text-ink">{result.label}</span>
                                <span className="block truncate text-[11px] text-ink-soft">{result.purpose}</span>
                              </span>
                              <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wide text-ink-soft">{result.kind}</span>
                            </button>
                          ))}
                          {applicationSearchResults.length === 0 && <p className="px-2 py-2 text-[12px] text-ink-soft">No matching destinations. Try describing what you want to do, or ask Rex in your own words.</p>}
                        </div>
                      )}
                      <MenuRow
                        icon={ShieldCheck}
                        label="Duplicate-Send Protection"
                        sub="Permanent duplicate protection and Gmail rotation"
                        onClick={() => setMenuView("campaignProtection")}
                      />
                      <MenuRow
                        icon={Server}
                        label="Background Worker"
                        sub="Keep campaigns sending while the app is closed"
                        badge={!entitlements?.backgroundWorker ? "Paid plan" : workerStatus?.enabled ? "Active" : "Off"}
                        onClick={() => setMenuView("backgroundWorker")}
                      />
                      <MenuRow
                        icon={ClipboardList}
                        label="Saved Recipient Lists"
                        sub={`${smartFillHistory.length}/3 saved email sets`}
                        onClick={() => setMenuView("history")}
                      />
                      <MenuRow
                        icon={BellRing}
                        label="Notifications & Sounds"
                        sub="Choose which system events notify you"
                        onClick={() => setMenuView("notifications")}
                      />
                      <MenuRow
                        icon={Waves}
                        label="Ambient Effects"
                        sub="Colours, speed and edge coverage"
                        onClick={() => {
                          if (!canCustomize) {
                            askUpgrade("Ambient Effects is a Elite Connectere ProMaxx feature.", true);
                            return;
                          }
                          openFeatureStudio("nightMode");
                        }}
                      />
                      {rexEligible && (
                      <MenuRow
                        icon={Bot}
                        label="Rex Studio"
                        sub="Rex automation and device-local conversation memory"
                        onClick={() => {
                          setRexStudioReturnToMenuView(rememberMenuView());
                          setRexStudioOpen(true);
                          setPanel("none");
                        }}
                      />
                      )}
                      <MenuRow
                        icon={MessageCircle}
                        label="Chat Settings"
                        sub={
                          chatEligible
                            ? "Chat username, chat sounds and message options"
                            : "Private Chat is Premium and ProMaxx"
                        }
                        onClick={() => {
                          if (!chatEligible) {
                            askUpgrade("Private Chat is a Premium and Elite Connectere ProMaxx feature.", true);
                            return;
                          }
                          setChatSettingsReturnToMenuView(rememberMenuView());
                          setChatSettingsOpen(true);
                          setPanel("none");
                        }}
                      />
<MenuRow
                        icon={Share2}
                        label="Hotspot"
                        sub="Share subscription benefits; Gmail slots and Chat Energy are shared"
                        onClick={() => {
                          setTeamReturnToMenuView(rememberMenuView());
                          setTeamOpen(true);
                          setPanel("none");
                        }}
                      />
                      <MenuToggle
                        icon={RouteIcon}
                        label="Guided Tour"
                        on={!tipsOff}
                        onClick={() => {
                          const turnOn = tipsOff;
                          setTourEnabled(turnOn);
                          setTipsOff(!turnOn);
                          toast.info(turnOn ? "Guided Tour turned on" : "Guided Tour turned off");
                        }}
                      />
                      <MenuRow
                        icon={Target}
                        label="Campaign Range Size"
                        sub={`Default campaign range: ${defaultScope} recipients`}
                        onClick={() => setMenuView("scope")}
                      />
                      <MenuRow
                        icon={MessageSquareWarning}
                        label="Support & Appeals"
                        sub="Send a complaint, question or appeal to Elite Connectere support"
                        onClick={() => { setAppealsReturnToMenuView(rememberMenuView()); setAppealsOpen(true); setPanel("none"); }}
                      />
                      <MenuRow
                        icon={Wrench}
                        label="Feature Controls"
                        sub="Smart Fill, tracker, planner and sending modes"
                        onClick={() => setMenuView("tools")}
                      />
                      <MenuRow
                        icon={PanelsTopLeft}
                        label="Appearance Studio"
                        sub={canCustomize ? "Colours, type, shape and density" : "Elite Connectere ProMaxx"}
                        onClick={() => {
                          setStudioReturnToMenuView(rememberMenuView());
                          setStudioOpen(true);
                          setPanel("none");
                        }}
                      />
                      {!GOOGLE_REVIEW_MODE && (
                        <MenuRow
                          icon={WalletCards}
                          label="Subscription"
                          sub={
                            entitlements?.plan && entitlements.plan !== "free"
                              ? (entitlements.plan === "promaxx" ? "Elite Connectere ProMaxx active" : entitlements.plan.charAt(0).toUpperCase() + entitlements.plan.slice(1) + " active")
                              : entitlements?.trialActive
                                ? "Free trial running"
                                : "Free plan"
                          }
                          onClick={() => { setSubscriptionReturnTo("settings"); setMenuView("subscription"); }}
                        />
                      )}
                      <MenuRow
                        icon={FileDown}
                        label="Export Campaign Data"
                        dataAttr="data-ec-menu-export"
                        sub="Download campaign logs"
                        onClick={exportCsv}
                      />
                      <MenuRow
                        icon={Brush}
                        label="Clear Activity History"
                        sub="Clear recorded workspace activity without changing campaigns"
                        onClick={() => {
                          setNotes([]);
                          toast.success("Activity history cleared");
                        }}
                      />
                      <MenuRow
                        icon={Trash2}
                        label="Erase Data"
                        dataAttr="data-ec-menu-erase"
                        sub="30-minute delay, cancel option, then full personal-data decision"
                        danger
                        onClick={() => setEraseWarningOpen(true)}
                      />
                      <MenuRow
                        icon={UserRoundCog}
                        label="Account Management"
                        sub="Login email, password security and account removal"
                        onClick={() => { setAccountInitialPage("overview"); setMenuView("accountDetails"); }}
                      />
                    </div>
                  </div>
                )}

                {menuView === "accountDetails" && (
                  <AccountDetailsPanel
                    email={userEmail ?? ""}
                    profileName={googleProfile.name}
                    profileAvatarUrl={googleProfile.avatarUrl}
                    entitlements={entitlements}
                    onBack={() => setMenuView("settings")}
                    onOpenSubscription={() => { setSubscriptionReturnTo("accountDetails"); setMenuView("subscription"); }}
                    initialPage={accountInitialPage}
                    onDeleteAccount={() => setAccountDeleteWarningOpen(true)}
                  />
                )}

                {menuView === "scope" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Campaign Range Size" size={30} />
                      <span className="label-caps">Campaign Range Size</span>
                    </button>
                    <div className="space-y-2 border-t border-line p-3">
                      <p className="text-[11.5px] leading-snug text-ink-soft">
                        Sets the recipient-count limit for a campaign. New campaigns start from
                        the default. You can set a different limit for the current campaign. This is separate from the workspace range, which selects starting and ending recipient positions.
                      </p>
                      <label className="block text-[11.5px] font-semibold text-ink">
                        Default campaign range size
                        <input
                          type="number"
                          min={1}
                          value={defaultScope}
                          onChange={(e) => setDefaultScope(Math.max(1, Number(e.target.value) || 1))}
                          className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-[12.5px] outline-none"
                        />
                      </label>
                      <label className="block text-[11.5px] font-semibold text-ink">
                        Current campaign range size
                        <input
                          type="number"
                          min={1}
                          value={scope}
                          onChange={(e) => {
                            const n = Math.max(1, Number(e.target.value) || 1);
                            setScope(n);
                            setTo(n);
                          }}
                          className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-[12.5px] outline-none"
                        />
                      </label>
                      <button
                        onClick={() => {
                          setScope(defaultScope);
                          setTo(defaultScope);
                        }}
                        className="w-full rounded-full border border-line py-2 text-[12.5px] font-semibold text-ink"
                      >
                        Use the default for this campaign
                      </button>
                    </div>
                  </div>
                )}

                {menuView === "history" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Saved recipient lists" size={30} />
                      <span className="label-caps">Saved recipient lists</span>
                    </button>
                    <div className="border-t border-line">
                      {smartFillHistory.length === 0 ? (
                        <p className="px-3.5 py-4 text-center text-[12px] text-ink-soft">
                          No saved email sets yet. The last three lists you validate are kept here.
                        </p>
                      ) : (
                        smartFillHistory.map((s) => (
                          <button
                            key={s.savedAt}
                            onClick={() => {
                              const savedEmails = s.emails.split(/\\r?\\n/).map((email) => email.trim().toLowerCase()).filter(Boolean);
                              const currentEmails = recipients.map((recipient) => recipient.email.trim().toLowerCase());
                              const sameValidatedList = validated && currentEmails.length === savedEmails.length && currentEmails.every((email, index) => email === savedEmails[index]);
                              setRaw(s.emails);
                              if (!sameValidatedList) {
                                clearValidatedMarker(uid);
                                setRecipients([]);
                                setValidated(false);
                                setGenerated([]);
                              }
                              setEditing(!sameValidatedList);
                              setPanel("none");
                            }}
                            className="flex w-full items-center gap-2 border-b border-line px-3.5 py-2.5 text-left last:border-b-0"
                          >
                            <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">
                              {s.name}
                            </span>
                            <span className="shrink-0 text-[11.5px] text-ink-soft">
                              {s.count.toLocaleString()}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}


                {menuView === "notifications" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Notifications & Sounds" size={30} />
                      <span className="label-caps">Notifications & Sounds</span>
                    </button>
                    <div className="max-h-[420px] overflow-y-auto border-t border-line">
                      <div className="border-b border-line bg-brand-soft px-3.5 py-3">
                        <div className="flex items-start gap-2.5">
                          <Bell className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold text-ink">Set up phone alerts</span>
                            <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-soft">
                              Tap Enable, choose Allow, then keep notifications enabled for the installed app in iPhone Settings.
                            </span>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  const permission = await requestNotificationPermission();
                                  setAlertPermission(permission);
                                  if (permission === "granted") {
                                    void showSystemNotification("Elite Connectere", "Phone alerts are enabled.");
                                    toast.success("Phone alerts enabled");
                                  } else if (permission === "denied") {
                                    toast.error("Open iPhone Settings → Notifications → Elite Connectere and allow alerts.");
                                  }
                                }}
                                disabled={alertPermission === "granted" || alertPermission === "unsupported"}
                                className="min-h-11 rounded-full bg-brand px-3.5 text-[11px] font-bold text-white disabled:opacity-50"
                              >
                                {alertPermission === "granted" ? "Enabled" : alertPermission === "unsupported" ? "Not supported here" : "Enable phone alerts"}
                              </button>
                              {alertPermission === "denied" && (
                                <span className="text-[10.5px] font-semibold text-brand">Settings must be opened manually on iPhone.</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="min-w-0 pr-2">
                          <span className="block text-[12.5px] font-semibold text-ink">Phone alerts</span>
                          <span className="block text-[11px] text-ink-soft">
                            Show an iPhone system alert for important events
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold text-ink-soft">
                          {alertPermission === "granted" ? "ALLOWED" : alertPermission === "denied" ? "BLOCKED" : alertPermission === "unsupported" ? "UNAVAILABLE" : "NOT SET UP"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <Volume2 className="size-4 shrink-0 text-brand" aria-hidden="true" />
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Notification sound</span>
                            <span className="block text-[11px] text-ink-soft">Choose the alert tone used for important events</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              playSound(settings.notificationSound, settings.sounds);
                              vibrate([45, 35, 45], settings.vibration);
                            }}
                            className="min-h-11 rounded-full border border-line px-3 text-[11px] font-semibold text-ink"
                            aria-label="Test notification sound"
                          >
                            Test
                          </button>
                          <Toggle
                            on={settings.sounds}
                            onClick={() => settings.sounds ? requestSettingOff("sounds") : updateSettings({ sounds: true })}
                          />
                        </span>
                      </div>
                      <div className="border-b border-line px-3.5 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Alert tone</span>
                            <span className="block text-[11px] text-ink-soft">Note, Bell, or Popcorn</span>
                          </span>
                          <select
                            aria-label="Alert tone"
                            value={settings.notificationSound}
                            onChange={(event) => updateSettings({ notificationSound: event.target.value as AppSettings["notificationSound"] })}
                            className="min-h-11 rounded-lg border border-line bg-white px-2 text-[16px] font-semibold text-ink"
                          >
                            <option value="note">Note</option>
                            <option value="bell">Bell</option>
                            <option value="popcorn">Popcorn</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <Send className="size-4 shrink-0 text-brand" aria-hidden="true" />
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Sending sound</span>
                            <span className="block text-[11px] text-ink-soft">Play one short sound after each email sends</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              unlockAudioFromGesture();
                              const audioStarted = await playSendSound(settings.sendingSoundVariant, true);
                              if (!audioStarted) {
                                toast.warning("Sound playback is blocked on this device. Keep Elite Connectere open, tap Test again, and check your phone's silent mode and media volume.");
                              }
                            }}
                            className="min-h-11 rounded-full border border-line px-3 text-[11px] font-semibold text-ink"
                            aria-label="Test sending sound"
                          >
                            Test
                          </button>
                          <Toggle
                            on={settings.sendingSound}
                            onClick={() => {
                              if (settings.sendingSound) {
                                requestSettingOff("sendingSound");
                              } else {
                                unlockAudioFromGesture();
                                updateSettings({ sendingSound: true });
                                void playSendSound(settings.sendingSoundVariant, true).then((audioStarted) => {
                                  if (!audioStarted) toast.warning("Sound playback is blocked on this device. Tap Sending sound → Test after allowing audio.");
                                });
                              }
                            }}
                          />
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex size-4 shrink-0 items-center justify-center text-brand" aria-hidden="true">◌</span>
                          <span>
                            <span className="block text-[12.5px] font-semibold text-ink">Vibration</span>
                            <span className="block text-[11px] text-ink-soft">Add haptic feedback where supported</span>
                          </span>
                        </span>
                          <Toggle
                            on={settings.vibration}
                            onClick={() => updateSettings({ vibration: !settings.vibration })}
                          />
                      </div>
                      
                      <div className="border-b border-line px-3.5 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm("Clear all activity notifications shown under the bell?")) return;
                            setNotes([]);
                            toast.success("Notifications cleared");
                          }}
                          className="w-full rounded-xl border border-line bg-soft py-2.5 text-[12.5px] font-semibold text-ink"
                        >
                          Clear activity notifications
                        </button>
                        <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
                          Removes the in-app notification list. Does not change sound or alert toggles.
                        </p>
                      </div>
                      {NOTIFICATION_KINDS.map(([key, label]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <span className="text-[12.5px] font-semibold text-ink">{label}</span>
                          <Toggle
                            on={settings.notifications[key]}
                            onClick={() =>
                              updateSettings({
                                notifications: {
                                  ...settings.notifications,
                                  [key]: !settings.notifications[key],
                                },
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {menuView === "campaignProtection" && (
                  <div className="animate-fade-in">
<button onClick={() => setMenuView("settings")} className="flex w-full items-center gap-2 px-3.5 py-2.5">
  <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Settings / Duplicate-Send Protection" size={30} />
                      <span className="label-caps">Settings / Duplicate-Send Protection</span>
  </button>
                    <div className="border-t border-line p-4 sm:p-6">
                      <div className="mx-auto max-w-2xl rounded-[2rem] border border-brand/30 bg-brand/5 p-5 shadow-[0_18px_50px_rgba(39,64,180,0.12)] sm:p-8">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[18px] font-bold leading-tight text-ink sm:text-[22px]">Permanent duplicate protection</span>
                          <span className="rounded-full border border-brand/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Active</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">Prevents the same recipient, subject, and message from being sent again across Gmail rotation, refreshing, and revalidation. Validating again keeps protected sends marked as sent and resumes from the first pending recipient.</p>
                        <label className="mt-3 flex min-h-11 items-center gap-3 text-[12px] font-semibold text-ink">
                          <input type="checkbox" checked={permanentSendProtection} disabled readOnly className="size-4 accent-brand" />
                          Enable permanent protection
                        </label>
                        <button type="button" onClick={() => setShowProtectionDetails((value) => !value)} className="mt-2 min-h-11 text-[11px] font-semibold text-brand underline underline-offset-2">{showProtectionDetails ? "Hide details" : "Learn more"}</button>
                        {showProtectionDetails && <div className="mt-2 rounded-lg bg-background/70 p-2.5 text-[11px] leading-relaxed text-ink-soft">The protection stores a unique record of the recipient, subject, and message. If one Gmail account is exhausted, sending rotates to the next eligible account, but the unique record remains shared across the whole campaign so another account cannot duplicate it.</div>}
                      </div>
                    </div>
                  </div>
                )}

                {menuView === "backgroundWorker" && (
                  <div className="animate-fade-in">
                    <button onClick={() => setMenuView("settings")} className="flex w-full items-center gap-2 px-3.5 py-2.5">
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Background Worker" size={30} />
                      <span className="label-caps">Settings / Background Worker</span>
                    </button>
                    <div className="space-y-3 border-t border-line p-4 sm:p-6">
                      <div className="mx-auto max-w-2xl rounded-[2rem] border border-brand/30 bg-brand/5 p-5 shadow-[0_18px_50px_rgba(39,64,180,0.12)] sm:p-8">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-[18px] font-bold leading-tight text-ink sm:text-[22px]">
                            <FeatureAvatar label="Background Worker" size={36} /> Background Worker
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            !entitlements?.backgroundWorker ? "border border-brand/40 text-brand" : workerStatus?.enabled ? "bg-emerald-600 text-white" : "bg-soft text-ink-soft"
                          }`}>{!entitlements?.backgroundWorker ? "Paid plan" : workerStatus?.enabled ? "Active" : "Off"}</span>
                        </div>
                        <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
                          Send your campaigns and get on with your day. Once your campaign has been started with the Background Worker, you are free to leave Elite Connectere, close your browser, go offline, or even switch off your phone. Your campaign keeps sending while you focus on other things — no need to stay online or keep your device running. Come back whenever you like to see how many emails have been sent and what is still pending, or pause, continue, or stop the campaign. Your work keeps moving even when you step away.
                        </p>
                        {entitlements?.backgroundWorker ? (
                          <button
                            type="button"
                            disabled={workerBusy}
                            onClick={() => void toggleBackgroundWorker(!workerStatus?.enabled)}
                            className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-line bg-background px-3 text-[13px] font-semibold text-ink disabled:opacity-60"
                          >
                            <span>{workerBusy ? "Updating…" : "Send while the app is closed"}</span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${workerStatus?.enabled ? "bg-brand text-white" : "bg-soft text-ink-soft"}`}>{workerStatus?.enabled ? "ON" : "OFF"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setSubscriptionReturnTo("settings"); setMenuView("subscription"); }}
                            className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-[13px] font-semibold text-white"
                          >
                            <Lock className="size-3.5" /> Choose a paid plan to unlock
                          </button>
                        )}
                        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-ink-soft">
                          <div className="rounded-xl bg-background/70 p-2.5">
                            <span className="block font-semibold text-ink">Worker connection</span>
                            <span className="capitalize">{workerStatus?.liveStatus ?? "unknown"}</span>
                            <span className="block text-[10px]">{workerStatus?.lastSeenAt ? `Updated ${new Date(workerStatus.lastSeenAt).toLocaleTimeString()}` : "Waiting for worker heartbeat"}</span>
                          </div>
                          <div className="rounded-xl bg-background/70 p-2.5">
                            <span className="block font-semibold text-ink">Running campaigns</span>
                            {workerStatus?.runningCampaigns ?? 0}
                          </div>
                        </div>
                        {workerStatus?.activeCampaign && (
                          <div className="mt-3 rounded-2xl border border-brand/25 bg-background p-3">
                            <div className="flex items-center gap-2">
                              <FeatureAvatar label="Campaign execution" size={34} />
                              <div className="min-w-0 flex-1">
                                <span className="block text-[12px] font-bold text-ink">Campaign execution</span>
                                <span className="block truncate text-[10px] text-ink-soft">{workerStatus.activeCampaign.subject || "Active email campaign"}</span>
                              </div>
                              <span className="rounded-full bg-brand/10 px-2 py-1 text-[10px] font-bold capitalize text-brand">{workerStatus.activeCampaign.status}</span>
                            </div>
                            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                              <div className="rounded-lg bg-soft/60 p-2"><strong className="block text-[15px] text-ink">{workerStatus.activeCampaign.sentCount}</strong><span className="text-[9px] text-ink-soft">Sent</span></div>
                              <div className="rounded-lg bg-soft/60 p-2"><strong className="block text-[15px] text-ink">{Math.max(0, workerStatus.activeCampaign.recipientCount-workerStatus.activeCampaign.sentCount)}</strong><span className="text-[9px] text-ink-soft">Remaining</span></div>
                              <div className="rounded-lg bg-soft/60 p-2"><strong className="block text-[15px] text-ink">{workerStatus.activeCampaign.delaySeconds}s</strong><span className="text-[9px] text-ink-soft">Send interval</span></div>
                            </div>
                            <p className="mt-2 rounded-lg bg-brand/5 px-3 py-2 text-[10.5px] leading-relaxed text-ink-soft">
                              Estimated completion: <strong className="text-ink">{new Date(Date.now() + Math.max(0, workerStatus.activeCampaign.recipientCount-workerStatus.activeCampaign.sentCount-1) * workerStatus.activeCampaign.delaySeconds * 1000).toLocaleString()}</strong>
                              <span className="block">Based on the remaining recipients and {workerStatus.activeCampaign.delaySeconds}-second send interval; actual completion can vary with Gmail response times, retries or pauses.</span>
                            </p>
                            <p className="mt-2 text-[10px] text-ink-soft">Live cloud campaign. Change the interval here or in the campaign pace controls; the worker applies the new pace without creating another campaign.</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {[3, 4, 5, 6, 7, 8].map((seconds) => (
                                <button key={seconds} type="button" onClick={() => {
                                    if ((seconds === 3 || seconds === 4) && !premium && !entitlements?.communityPromo) {
                                      askUpgrade("3s and 4s delays require Premium or Elite Connectere ProMaxx.");
                                      return;
                                    }
                                    void changeCampaignDelay(seconds);
                                  }}
                                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${workerStatus.activeCampaign?.delaySeconds === seconds ? "border-brand bg-brand text-white" : "border-line text-ink"}`}>
                                  {seconds}s
                                </button>
                              ))}
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              {workerStatus.activeCampaign.status === "running" ? (
                                <button type="button" onClick={() => pauseCampaign()} className="min-h-10 rounded-lg border border-line px-3 text-[11px] font-semibold text-ink">Pause campaign</button>
                              ) : (
                                <button type="button" onClick={() => resumePausedCampaign("manual")} className="min-h-10 rounded-lg bg-brand px-3 text-[11px] font-semibold text-white">Resume campaign</button>
                              )}
                              <button type="button" onClick={() => stopCampaign()} className="min-h-10 rounded-lg border border-red-300 px-3 text-[11px] font-semibold text-red-600">Stop campaign</button>
                            </div>
                          </div>
                        )}
                        {workerCounts && (
                          <div className="mt-3 rounded-xl bg-background/70 p-2.5 text-[11px] text-ink-soft">
                            <span className="block font-semibold text-ink">Email delivery tracker · current campaign</span>
                            <span className="mt-1 block text-ink"><strong>{workerCounts.sent}</strong> confirmed sent of <strong>{workerCounts.total}</strong> total</span>
                            <span className="mt-0.5 block">{workerCounts.pending} pending · {workerCounts.sending} in progress · {workerCounts.uncertain} need review</span>{workerCounts.senderEmail && <span className="mt-1 block">Sent through: <strong className="text-ink">{workerCounts.senderEmail}</strong></span>}
                            {workerCounts.lastError && <span className="mt-1 block text-brand">{workerCounts.lastError}</span>}
                          </div>
                        )}
                        <p className="mt-2 text-[10.5px] leading-relaxed text-ink-soft">Campaign totals and recipient outcomes stay in your online campaign history. This browser cache is only an offline fallback.</p>
                      </div>
                      <div className="mx-auto max-w-2xl rounded-xl border border-line bg-background/70 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="label-caps">Scheduled Campaigns</span>
                          <span className="rounded-full bg-brand/10 px-2 py-1 text-[10px] font-bold text-brand">{workerStatus?.scheduledCampaigns?.length ?? 0}</span>
                        </div>
                        {workerStatus?.scheduledCampaigns?.length ? (
                          <div className="mt-2 space-y-2">
                            {workerStatus.scheduledCampaigns.map((campaign) => {
                              const localValue = new Date(new Date(campaign.scheduledAt).getTime() - new Date(campaign.scheduledAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
                              const value = scheduledTimeDrafts[campaign.id] ?? localValue;
                              const scheduledFinishAt = new Date(new Date(value).getTime() + Math.max(0, campaign.recipientCount - 1) * campaign.delaySeconds * 1000);
                              return (
                                <div key={campaign.id} className="rounded-xl border border-line bg-background p-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate text-[12px] font-semibold text-ink">{campaign.subject || "Workspace campaign"}</p>
                                      <p className="mt-0.5 text-[10px] text-ink-soft">{campaign.recipientCount.toLocaleString()} recipients · Starts {new Date(campaign.scheduledAt).toLocaleString()}</p>
                                      <p className="mt-1 text-[10.5px] font-semibold text-brand">Estimated finish: {scheduledFinishAt.toLocaleString()}</p>
                                      <p className="text-[9.5px] text-ink-soft">Calculated using the saved {campaign.delaySeconds}-second send interval. Actual finish may vary with Gmail response times, retries or pauses.</p>
                                    </div>
                                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[9px] font-bold text-amber-800">SCHEDULED</span>
                                  </div>
                                  <div className="mt-3">
                                    <p className="mb-1.5 text-[10px] font-semibold text-ink-soft">Sending speed · shared with workspace</p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {[3, 4, 5, 6, 7, 8].map((seconds) => (
                                        <button key={seconds} type="button" onClick={() => {
                                          if ((seconds === 3 || seconds === 4) && !premium && !entitlements?.communityPromo) { askUpgrade("3s and 4s delays require Premium or Elite Connectere ProMaxx."); return; }
                                          void changeCampaignDelay(seconds, campaign.id);
                                        }} className={`min-h-8 rounded-full border px-3 text-[10px] font-semibold ${campaign.delaySeconds === seconds ? "border-brand bg-brand text-white" : "border-line text-ink"}`}>{seconds}s</button>
                                      ))}
                                    </div>
                                  </div>
                                  <label className="mt-3 block text-[10px] font-semibold text-ink-soft" htmlFor={"reschedule-" + campaign.id}>Change start time</label>
                                  <input
                                    id={"reschedule-" + campaign.id}
                                    type="datetime-local"
                                    min={new Date(Date.now() + 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)}
                                    value={value}
                                    onChange={(event) => setScheduledTimeDrafts((current) => ({ ...current, [campaign.id]: event.target.value }))}
                                    className="mt-1 min-h-10 w-full rounded-lg border border-line bg-background px-2.5 text-[11px] text-ink"
                                  />
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void scheduleWorkspaceCampaign({ data: { campaignId: campaign.id, scheduledAt: new Date(value).toISOString() } })
                                        .then(async () => { toast.success("Campaign schedule updated."); await refreshWorkerStatus(); await refreshWorkerEvents(); })
                                        .catch((error) => toast.error(error instanceof Error ? error.message : "Schedule could not be updated."))}
                                      className="min-h-9 rounded-full bg-brand px-3 text-[10px] font-bold text-white"
                                    >Reschedule</button>
                                    <button
                                      type="button"
                                      onClick={() => void cancelScheduledWorkspaceCampaign({ data: { campaignId: campaign.id } })
                                        .then(async () => { toast.success("Scheduled start cancelled. The campaign remains saved."); await refreshWorkerStatus(); await refreshWorkerEvents(); })
                                        .catch((error) => toast.error(error instanceof Error ? error.message : "Schedule could not be cancelled."))}
                                      className="min-h-9 rounded-full border border-line px-3 text-[10px] font-semibold text-ink"
                                    >Cancel Schedule</button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="mt-2 text-[11px] text-ink-soft">No scheduled campaigns. Schedule an existing campaign from the workspace or ask Rex to schedule it.</p>
                        )}
                      </div>
                      <div className="mx-auto max-w-2xl rounded-xl border border-line bg-background/70 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="label-caps">Live worker update</span>
                          <button type="button" onClick={() => void refreshWorkerStatus()} className="min-h-9 text-[11px] font-semibold text-brand">Refresh</button>
                        </div>
                        <p className="mt-1.5 text-[12px] font-semibold capitalize text-ink">{workerStatus?.liveStatus?.replace(/_/g, " ") ?? "Connecting"}</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{workerStatus?.liveMessage ?? "Waiting for the Railway worker to report its current state."}</p>
                        <p className="mt-2 text-[10px] text-ink-soft">This shows the worker's current state, not a saved activity history. Campaign history and confirmed email records remain in their existing sections.</p>
                      </div>
                    </div>
                  </div>
                )}

                {menuView === "tools" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Feature Controls" size={30} />
                      <span className="label-caps">Feature Controls</span>
                    </button>
                    <div className="divide-y divide-line border-t border-line">
                      {([
                        ["smartFill", "Smart Fill", "Saved email lists and memory"],
                        ["tracker", "Campaign Tracker", "Five-day campaign history"],
                        ["planner", "Planner & Notes", "Manage up to five saved notes"],
                        ["activity", "Activity Recording", "Review recorded workspace events"],
                        ["sending", "Sending Modes Shown", "Choose which workspace modes are visible"],
                        ["nightMode", "Ambient Effects", "Animated colours, motion and visual effects"],
                      ] as const).map(([id, label, sub]) => (
                        <MenuRow key={id} icon={id === "planner" ? NotebookPen : id === "activity" ? ScrollText : id === "sending" ? Send : id === "nightMode" ? Waves : Gauge} label={label} sub={sub} onClick={() => openFeatureStudio(id)} />
                      ))}
                    </div>
                  </div>
                )}

                {menuView === "appearance" && (
                  <div className="animate-fade-in">
                    <button
                      onClick={() => setMenuView("settings")}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5"
                    >
                      <ChevronLeft className="size-3.5 text-brand" />
                      <FeatureAvatar label="Appearance Studio" size={30} />
                      <span className="label-caps">Appearance Studio</span>
                    </button>
                    <div className="space-y-3 border-t border-line px-3.5 py-3">
                      {!canCustomize && (
                        <p className="flex items-start gap-1.5 rounded-xl border border-brand/25 bg-brand-soft px-2.5 py-2 text-[11.5px] leading-snug text-brand">
                          <Lock className="mt-0.5 size-3.5 shrink-0" />
                          Appearance Studio is a premium feature. The workspace stays at its
                          default size until you subscribe.
                        </p>
                      )}
                      <div>
                        <p className="label-caps">Interface density</p>
                        <input
                          type="range"
                          min={0.85}
                          max={1.15}
                          step={0.05}
                          value={settings.uiDensity}
                          disabled={!canCustomize}
                          onChange={(e) => updateSettings({ uiDensity: Number(e.target.value) })}
                          className="mt-1.5 w-full accent-brand disabled:opacity-40"
                        />
                      </div>
                      <div>
                        <p className="label-caps">Text size</p>
                        <input
                          type="range"
                          min={0.9}
                          max={1.1}
                          step={0.05}
                          value={settings.textDensity}
                          disabled={!canCustomize}
                          onChange={(e) => updateSettings({ textDensity: Number(e.target.value) })}
                          className="mt-1.5 w-full accent-brand disabled:opacity-40"
                        />
                      </div>
                      <div>
                        <p className="label-caps">Accent colour</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {[null, { h: 4, s: 74, l: 49 }, { h: 220, s: 70, l: 45 }, { h: 160, s: 60, l: 36 }, { h: 268, s: 60, l: 50 }].map(
                            (accent, i) => (
                              <button
                                key={i}
                                disabled={!canCustomize}
                                onClick={() => updateSettings({ accent })}
                                style={
                                  accent
                                    ? { background: `hsl(${accent.h} ${accent.s}% ${accent.l}%)` }
                                    : undefined
                                }
                                className={`size-7 rounded-full border-2 disabled:opacity-40 ${
                                  accent ? "" : "bg-white"
                                } ${
                                  JSON.stringify(settings.accent) === JSON.stringify(accent)
                                    ? "border-ink"
                                    : "border-line"
                                }`}
                                aria-label={accent ? `Accent ${i}` : "Default accent"}
                              />
                            ),
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {menuView === "subscription" && (
                  <div className="min-h-full animate-fade-in bg-white">
                    <button
                      onClick={() => setMenuView(subscriptionReturnTo)}
                      className="flex min-h-14 w-full items-center gap-3 border-b border-line px-4 py-3 text-left"
                    >
                      <ChevronLeft className="size-5 text-brand" />
                      <span className="text-base font-bold text-ink">Subscription Details</span>
                    </button>
                    <div className="mx-auto w-full max-w-xl space-y-4 p-4">
                      {(() => {
                        const plan = entitlements?.plan ?? "free";
                        const labels: Record<string, string> = { starter: "Starter", standard: "Standard", premium: "Premium", promaxx: "Elite Connectere ProMaxx", company: "Company", free: entitlements?.trialActive ? "Free Trial" : "Free Plan" };
                        const end = entitlements?.planEndsAt ? new Date(entitlements.planEndsAt) : null;
                        const active = plan !== "free" && (!end || end.getTime() > Date.now());
                        const remainingDays = end ? Math.max(0, Math.ceil((end.getTime() - Date.now()) / 86400000)) : null;
                        return (
                          <>
                            <section className="rounded-2xl border border-line bg-soft/40 p-4">
                              <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Current plan</p>
                              <p className="mt-2 text-xl font-extrabold text-ink">{labels[plan] ?? plan}</p>
                              <span className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-bold ${active ? "bg-emerald-50 text-emerald-700" : entitlements?.trialActive ? "bg-amber-50 text-amber-700" : "bg-soft text-ink-soft"}`}>
                                {active ? "Active" : entitlements?.trialActive ? "Trial Active" : plan === "free" ? "Free Plan" : "Expired"}
                              </span>
                            </section>
                            <section className="rounded-2xl border border-line p-4">
                              <p className="text-sm font-bold text-ink">Subscription period</p>
                              {end ? (
                                <>
                                  <p className="mt-3 text-xs text-ink-soft">{active ? "Your current plan ends on" : "This plan ended on"}</p>
                                  <p className="mt-1 text-base font-bold text-ink">{end.toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}</p>
                                  {active && <p className="mt-2 text-sm font-semibold text-brand">{remainingDays} day{remainingDays === 1 ? "" : "s"} remaining</p>}
                                </>
                              ) : entitlements?.trialActive && entitlements.trialEndsAt ? (
                                <>
                                  <p className="mt-3 text-xs text-ink-soft">Your free trial ends on</p>
                                  <p className="mt-1 text-base font-bold text-ink">{new Date(entitlements.trialEndsAt).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}</p>
                                </>
                              ) : (
                                <p className="mt-2 text-sm text-ink-soft">{plan === "free" ? "There is no active paid subscription on this account." : "No subscription end date is recorded for this plan."}</p>
                              )}
                            </section>
                            {entitlements && !active && (
                              <section className="rounded-2xl border border-line p-4">
                                <p className="text-sm font-semibold text-ink">Explore available plans</p>
                                <p className="mt-1 text-xs leading-relaxed text-ink-soft">Choose a plan to unlock the features and sending allowance that fit your workspace.</p>
                                {entitlements.promoActive && <div className="mt-3"><Countdown endsAt={entitlements.promoEndsAt} /></div>}
                                <button
                                  onClick={() => setPremiumReason("Unlock the full Elite Connectere workspace.")}
                                  className="mt-3 w-full rounded-full bg-brand py-3 text-sm font-semibold text-white"
                                >View Subscription Plans</button>
                              </section>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </header>

      {accountDeletePending && new Date(accountDeletePending.scheduled_delete_at).getTime() > accountDeleteNow && (
        <div className="mx-auto mt-3 flex max-w-xl items-center gap-3 rounded-2xl border border-brand/40 bg-brand-soft px-4 py-3 text-ink shadow-sm" role="status" aria-live="polite">
          <ShieldAlert className="size-5 shrink-0 text-brand" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-extrabold text-brand">Account deletion is pending</p>
            <p className="text-[11px] leading-snug text-ink">You can keep using your workspace. Permanent deletion in {(() => { const ms = Math.max(0, new Date(accountDeletePending.scheduled_delete_at).getTime() - accountDeleteNow); const days = Math.floor(ms / 86400000); const hours = Math.floor((ms % 86400000) / 3600000); const minutes = Math.floor((ms % 3600000) / 60000); const seconds = Math.floor((ms % 60000) / 1000); return days + "d " + hours + "h " + minutes + "m " + seconds + "s"; })()}.</p>
            <p className="mt-1 text-[10.5px] font-semibold text-ink-soft">Signing in does not cancel this request.</p>
          </div>
          <button type="button" disabled={accountDeleteBusy} onClick={() => setConfirmAccountDeleteCancelOpen(true)} className="min-h-10 shrink-0 rounded-full border border-brand bg-brand px-3 text-[11px] font-extrabold text-white disabled:opacity-50">Keep My Account</button>
        </div>
      )}

      <main
        className={`mx-auto max-w-xl space-y-3 px-4 py-4 ${
          phase === "out" ? "mode-out" : phase === "in" ? "mode-in" : ""
        }`}
      >
        {/* hero */}
        <Card className="!py-2.5">
          <div className="animate-fade-in">
            <h2 className="text-[17px] font-bold leading-tight text-ink">
              {mode === "standard" ? "Fast Mail Send" : mode === "group" ? "Multi-Recipient Sending Workspace" : "Elite Engine Workspace"}
            </h2>
            <p className="mt-0.5 text-[12px] leading-snug text-ink-soft">
              {mode === "standard"
                ? "Compile personalised mailto batches straight into your device mail client."
                : mode === "group"
                  ? "Send one shared message to multiple recipients through the selected Gmail CC or private BCC delivery."
                  : "Automated in-app delivery across your connected Google profiles."}
            </p>
          </div>

          <div className={`mt-2 flex w-full ${settings.sendingMode === "both" ? "justify-center" : "justify-center"}`}>
            <div className={`inline-flex max-w-full rounded-full border border-line bg-soft p-0.5 ${settings.sendingMode === "both" ? "gap-0" : "min-w-[min(100%,15rem)]"}`}>
              {(settings.sendingMode === "both" || settings.sendingMode === "standard" || settings.sendingMode === "all") && (
                <button
                  type="button"
                  onClick={() => switchMode("standard")}
                  className={`flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold transition-all duration-300 ${settings.sendingMode === "standard" ? "w-full" : ""} ${
                    mode === "standard" ? "bg-ink text-white" : "text-ink-soft"
                  }`}
                >
                  <Send className="size-3.5" /> Standard
                </button>
              )}
              {(settings.sendingMode === "both" || settings.sendingMode === "elite" || settings.sendingMode === "all") && (
                <button data-tour="engine"
                  type="button"
                  onClick={() => switchMode("elite")}
                  className={`flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold transition-all duration-300 ${settings.sendingMode === "elite" ? "w-full" : ""} ${
                    mode === "elite" ? "bg-brand text-white" : "text-ink-soft"
                  }`}
                >
                  <Zap className="size-3.5" /> Elite Engine
                </button>
              )}
              {(settings.sendingMode === "group" || settings.sendingMode === "all") && (
                <button type="button" onClick={() => switchMode("group")}
                  className={mode === "group" ? "flex items-center justify-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[12.5px] font-semibold text-white" : "flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold text-ink-soft"}>
                  <Mail className="size-3.5" /> Multi-Recipient
                </button>
              )}
              <button type="button" onClick={() => setInboxOpen(true)} aria-label={inboxNoticeCount > 0 ? "Inbox, " + inboxNoticeCount + " new notifications" : "Inbox"}
                className="relative flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold text-ink-soft transition-colors hover:bg-white">
                <Inbox className="size-3.5" /> Inbox
                {inboxNoticeCount > 0 && (
                  <span role="status" aria-label={inboxNoticeCount + " new notifications"}
                    className={`absolute -right-1 -top-1 flex min-w-5 items-center justify-center rounded-full px-1 py-0.5 text-[10px] font-bold leading-none text-white ${inboxNewArrival ? "animate-bounce bg-red-600" : "bg-brand"}`}>
                    {inboxNoticeCount > 99 ? "99+" : inboxNoticeCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <Stat
              value={displayedSentCount.toLocaleString()}
              label="SENT"
              red
              badge={entitlements ? (entitlements.sent24h).toLocaleString() : undefined}
            />
            <Stat value={displayedPendingCount.toLocaleString()} label="PENDING" />
            <Stat value={displayedPendingCount.toLocaleString()} label="QUEUED" red />
          </div>

          {planAlert && (
            <div className="mt-2.5 rounded-xl border border-brand/25 bg-brand-soft px-3 py-2 text-[11.5px] font-semibold text-brand">
              {planAlert}
            </div>
          )}

          {offline && (
            <button
              onClick={() => void refreshProfiles()}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-brand/25 bg-brand-soft px-3 py-2 text-[11.5px] font-semibold text-brand"
            >
              <RotateCcw className="size-3.5" /> Connection lost — your campaign is safe. Tap to
              retry.
            </button>
          )}

          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-medium text-brand">
            <li className="flex items-center gap-1.5">
              <Lock className="size-3" /> Encrypted
            </li>
            <li className="flex items-center gap-1.5">
              <ShieldCheck className="size-3" /> Replies go to your Gmail
            </li>
            <li className="flex items-center gap-1.5">
              <MailCheck className="size-3" />
              {mode === "standard" ? "Sends from your mail app" : "Internal engine delivery"}
            </li>
          </ul>
        </Card>

        {/* recipients */}
        <Card innerRef={recipientsRef} highlight={guide?.target === "recipients"}>
          <div className="flex items-center justify-between gap-2">
            <h2 data-tour="recipients" data-ec-recipients className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
              <label
                htmlFor="recipient-email-list-file"
                aria-label="Tap the envelope to choose an email list file"
                title="Tap the envelope to upload an email list"
                className="inline-flex cursor-pointer rounded-md p-0.5 text-brand active:opacity-70"
              >
                <Mail className="size-4" />
              </label> Recipients Email
            </h2>
            <div className="flex items-center gap-1.5">
              {!validated && (
                <button
                  type="button"
                  onClick={handleSmartFillClick}
                      
                      data-tour="smartfill"
                  className="flex items-center gap-1.5 rounded-full bg-brand px-3 py-1.5 text-[12px] font-semibold text-white"
                >
                  <Sparkles className="size-3.5" /> Smart Fill
                </button>
              )}
            </div>
          </div>

          {validated && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onPointerDown={editListPress.onPointerDown}
                onPointerUp={editListPress.onPointerUp}
                onPointerLeave={editListPress.onPointerLeave}
                onPointerCancel={editListPress.onPointerCancel}
                onContextMenu={editListPress.onContextMenu}
                onClick={() => {
                  if (editListPress.consumed()) return;
                  setEditing((e) => !e);
                }}
                className="flex select-none items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold text-ink"
                title="Tap to edit the list. Press and hold for 2.5 seconds to remove a number of addresses."
              >
                <Pencil className="size-3.5" /> Edit list
              </button>
              <button
                onClick={handleSmartFillClick}
                className="flex items-center gap-1.5 rounded-full bg-brand px-3 py-1.5 text-[12px] font-semibold text-white"
              >
                <Sparkles className="size-3.5" /> Smart Fill
              </button>
              <button data-tour="validate"
                onClick={() => { void validate(); }}
                disabled={validating}
                className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-50"
              >
                <ListChecks className="size-3.5" /> {validating ? "Validating…" : "Re-validate"}
              </button>
              <button
                onClick={() => {
                  if (!window.confirm("Clear this workspace list and stop its current campaign? Sent delivery history will remain saved.")) return;
                  resetWorkspace();
                }}
                className="flex items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-1.5 text-[12.5px] font-semibold text-brand"
              >
                <Eraser className="size-3.5" /> Clear
              </button>
              <span className="text-[12px] text-ink-soft">
                {recipients.length.toLocaleString()} extracted
              </span>
            </div>
          )}

          <input
            id="recipient-email-list-file"
            ref={recipientFileInputRef}
            type="file"
            accept=".txt,.text,.csv,.tsv,text/plain,text/csv,text/tab-separated-values,application/csv,application/vnd.ms-excel,application/vnd.msexcel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroenabled.12,text/comma-separated-values,text/*,application/*,*/*"
            className="pointer-events-none absolute h-px w-px opacity-0"
            onChange={handleRecipientFileSelected}
            aria-label="Upload recipient email list file"
          />

          {validating && validationProgress && (
            <div role="status" aria-live="polite" className="mt-3 rounded-xl border border-line bg-soft p-3">
              <div className="mb-2 flex items-center justify-between gap-3 text-[11px] font-semibold text-ink">
                <span>{validationProgress.label}</span><span className="tabular-nums">{validationProgress.percent}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white" role="progressbar" aria-label="Recipient validation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={validationProgress.percent}>
                <div className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out" style={{ width: validationProgress.percent + "%" }} />
              </div>
            </div>
          )}

          {(editing || !validated) && (
            <>
            <div className="relative mt-2.5">
              <textarea
                value={raw}
                rows={5}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="Enter each email on a new line or paste mixed content for smart extraction"
                className="w-full resize-none rounded-xl border border-line px-3 pb-6 pt-2 font-mono text-[12px] leading-snug text-ink outline-none placeholder:text-ink-soft/60 focus:border-ink/30"
              />
              {!raw.trim() && recipients.length === 0 && (
                <p className="pointer-events-none absolute bottom-2 left-3 right-3 text-[10px] font-semibold leading-tight text-red-600">
                  Tap the envelope icon beside “Recipients Email” to choose an email list file.
                </p>
              )}
            </div>
            </>
          )}

          {!validated && (
            <>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button data-tour="validate"
                  onClick={() => { void validate(); }}
                  disabled={validating || (!raw.trim() && recipients.length === 0)}
                  className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-40"
                >
                  <ListChecks className="size-3.5" /> {validating ? "Validating…" : "Validate & Clean List"}
                </button>
                <button
                  onClick={resetWorkspace}
                  className="flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand-soft px-3.5 py-2 text-[12.5px] font-semibold text-brand"
                >
                  <Eraser className="size-3.5" /> Clear
                </button>
              </div>
              <p className="mt-1.5 text-right text-[12px] text-ink-soft">
                {recipients.length.toLocaleString()} extracted
              </p>
            </>
          )}

          <div className="mt-2.5 animate-fade-in">
            <div className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-soft p-1 sm:grid-cols-4">
              {(
                [
                  ["valid", counts.valid, ShieldCheck],
                  ["duplicate", counts.duplicate, XCircle],
                  ["risky", counts.risky, AlertTriangle],
                  ["unverified", counts.unverified, Info],
                ] as [Status, number, typeof ShieldCheck][]
              ).map(([key, n, Icon]) => {
                const press =
                  key === "duplicate" ? duplicatePress : key === "risky" ? riskyPress : null;
                return (
                  <button
                    key={key}
                    onPointerDown={press?.onPointerDown}
                    onPointerUp={press?.onPointerUp}
                    onPointerLeave={press?.onPointerLeave}
                    onPointerCancel={press?.onPointerCancel}
                    onContextMenu={press?.onContextMenu}
                    onClick={() => {
                      if (press?.consumed()) return;
                      setTab(key);
                    }}
                    className={`flex min-w-0 select-none items-center justify-center gap-1 rounded-full px-2 py-2 text-[11.5px] font-medium capitalize transition-colors ${
                      tab === key ? "bg-brand text-white" : "text-ink"
                    }`}
                  >
                    <Icon className="size-3.5 shrink-0" /> {key}
                    <span
                      className={`rounded-full px-1 py-px text-[10px] ${
                        tab === key ? "bg-white/20" : "bg-white"
                      }`}
                    >
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 max-h-[168px] divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {tabList.slice(0, 400).map((r, i) => (
                <div key={`${r.email}-${i}`} className="flex items-center gap-2 px-3 py-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[12px] text-ink">{r.email}</p>
                    <p className="truncate text-[11px] text-ink-soft">
                      {r.name} · {r.company}
                    </p>
                    {r.website && (
                      <p className="truncate text-[10px] text-brand">
                        Website candidate: {r.website}
                      </p>
                    )}
                  </div>
                  <p className="max-w-[46%] shrink-0 truncate text-[11px] text-ink-soft">
                    {r.reason}
                  </p>
                </div>
              ))}
              {tabList.length === 0 && (
                <p className="px-3 py-4 text-center text-[12.5px] text-ink-soft">
                  {tab === "valid"
                    ? "No valid addresses yet."
                    : `No ${tab} addresses — nothing to clean up here.`}
                </p>
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
              Total {recipients.length.toLocaleString()} · Valid {counts.valid.toLocaleString()} · Duplicate{" "}
              {counts.duplicate.toLocaleString()} · Risky {counts.risky.toLocaleString()} · Unverified {counts.unverified.toLocaleString()} — nothing is removed
              unless you choose to.
            </p>
            {(counts.duplicate > 0 || counts.risky > 0 || counts.unverified > 0) && (
              <p className="mt-1 text-[11px] leading-snug text-ink-soft">
                Press and hold Duplicate or Risky to remove those groups. Unverified results remain excluded until checked again.
              </p>
            )}
            {(counts.risky > 0 || counts.unverified > 0 || quarantineVault.length > 0) && (
              <div className="mt-2 flex min-w-0 flex-col gap-2 rounded-xl border border-brand/30 bg-brand-soft p-2.5 text-[11.5px] text-ink sm:flex-row sm:items-center sm:justify-between">
                <span className="leading-tight">
                  <strong>{counts.risky + counts.unverified > 0 ? `${counts.risky} Risky · ${counts.unverified} Unverified` : `${quarantineVault.length} Quarantined`}</strong>: saved safely in Vault to protect your Gmail reputation.
                </span>
                <div className="flex w-full min-w-0 flex-wrap gap-1.5 sm:w-auto sm:shrink-0">
                  <button
                    type="button"
                    onClick={() => setVaultOpen(true)}
                    className="min-w-0 flex-1 rounded-lg border border-brand/40 bg-white px-2 py-2 text-[11px] font-semibold text-ink hover:bg-brand-soft sm:flex-none"
                  >
                    Open Quarantine
                  </button>
                  {counts.risky > 0 && (
                    <button
                      type="button"
                      onClick={sendRiskyViaStandard}
                      className="min-w-0 flex-1 rounded-lg bg-brand px-2 py-2 text-[11px] font-semibold text-white hover:bg-brand sm:flex-none"
                    >
                      Send Standard
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* templates */}
        <Card className="space-y-2.5" tourId="templates">
          <div className="rounded-[14px] border border-line bg-soft p-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                <Shuffle className="size-4 text-brand" /> {twoWay ? (templateCount > 2 ? `${templateCount}-Template Rotation` : "2-Way Rotation") : "Message Templates"}
              </h3>
              {mode === "group" ? <span className="rounded-full border border-line px-2 py-1 text-[10px] font-semibold text-ink-soft">ONE SHARED MESSAGE</span> : <Toggle on={twoWay} onClick={() => updateTwoWayRotation(!twoWay)} />}
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-soft">
              {mode === "group"
                ? "Multi-Recipient messages use one identical subject and body for every recipient. Per-recipient name/company substitutions and 2-way rotation are not applied."
                : twoWay
                  ? `Alternate across ${templateCount} saved templates in order. Add up to five; each recipient gets the next complete message.`
                  : "Turn on rotation to alternate between two or more message templates. Your saved drafts stay here when rotation is off."}
            </p>
          </div>

          <TemplateEditor title="Template A" value={tplA} onChange={setTplA} rotating={twoWay && mode !== "group"} />
          {twoWay && mode !== "group" && <>
            <TemplateEditor title="Template B" value={tplB} onChange={setTplB} rotating />
            {templateCount >= 3 && <TemplateEditor title="Template C" value={tplC} onChange={setTplC} rotating />}
            {templateCount >= 4 && <TemplateEditor title="Template D" value={tplD} onChange={setTplD} rotating />}
            {templateCount >= 5 && <TemplateEditor title="Template E" value={tplE} onChange={setTplE} rotating />}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-ink-soft">{templateCount} of 5 templates active</span>
              <div className="flex items-center gap-2">
                {templateCount > 2 && <button type="button" onClick={() => setTemplateCount((count) => Math.max(2, count - 1))} aria-label="Remove the last active template" className="rounded-lg border border-line px-3 py-2 text-[11.5px] font-semibold text-ink-soft">Remove last</button>}
                {templateCount < 5 && <button type="button" onClick={() => setTemplateCount((count) => Math.min(5, count + 1))} className="inline-flex items-center gap-1.5 rounded-lg border border-brand/30 bg-brand/5 px-3 py-2 text-[11.5px] font-semibold text-brand"><Plus className="size-3.5" /> Add template</button>}
              </div>
            </div>
          </>}
        </Card>

        {/* elite-only: profiles + execute */}
        {(mode === "elite" || mode === "group") && (
          <>
            <Card innerRef={profilesRef} highlight={guide?.target === "profiles"} className="animate-fade-in">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink">
                  <Server data-tour="profiles" className="size-4 text-brand" /> Connected Gmail Profiles
                </h2>
                <span className="text-[11px] text-ink-soft">{profiles.length}/25 connected</span>
              </div>
              {entitlements?.communityPromo && (
                <p className="mt-2 rounded-xl border border-brand/25 bg-brand/5 px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
                  December Bloodline privilege: enjoy the full workspace for 15 days from your account registration, connect up to 25 Gmail accounts, and use Elite Engine campaign features. Night Mode and interface customization remain locked.
                </p>
              )}

              {profiles.length === 0 ? (
                <>
                  <button data-tour="connect"
                    onClick={() => {
                      if (!signedIn) {
                        void connectGmail();
                        return;
                      }
                      setConnectMethodOpen(true);
                    }}
                    disabled={gmailBusy}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-semibold text-brand disabled:opacity-50"
                  >
                    <Plus className="size-4" />{" "}
                    {gmailBusy
                      ? "Opening Google…"
                      : signedIn
                        ? "Connect Gmail profile"
                        : "Sign in to connect Gmail profile"}
                  </button>
                  <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
                    No Gmail account linked yet. Emails are sent from your own Gmail address, with a
                    360–420 daily cap tracked against that account.
                  </p>
                </>
              ) : (
                <>
                  <button
      data-tour={current && !current.exhausted ? "active-profile" : "profile-row"}
                    onClick={() => setSelectorOpen((o) => !o)}
                    aria-expanded={selectorOpen}
                    className="mt-2 flex w-full items-center gap-2 rounded-2xl bg-soft px-3 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">
                        {current?.email.split("@")[0]}
                      </span>
                      <span className="block truncate font-mono text-[11.5px] text-ink-soft">
                        {current?.email}
                      </span>
                    </span>
                    {selectorOpen ? (
                      <ChevronUp className="size-4 shrink-0 text-brand" />
                    ) : (
                      <ChevronDown className="size-4 shrink-0 text-brand" />
                    )}
                  </button>

                  {selectorOpen && (
                    <div className="mt-1.5 animate-fade-in overflow-hidden rounded-2xl border border-line">
                      {/* four rows visible; the rest scroll inside */}
                      <div className="max-h-[184px] divide-y divide-line overflow-y-auto">
                        {profiles.map((p) => (
                          <ProfileRow
                            key={p.id}
                            profile={p}
                            status={statusOf(p)}
                            locked={settings.inboxCleanup.enabled && settings.inboxCleanup.profileIds.includes(p.id)}
                            onSelect={() => {
                              if (settings.inboxCleanup.enabled && settings.inboxCleanup.profileIds.includes(p.id)) {
                                toast.error("Locked — In Inbox Cleanup. Uncheck this profile in Settings or turn Inbox Cleanup Mode off.");
                                setSelectorOpen(false);
                                return;
                              }
                              if (!p.exhausted) setActiveProfileId(p.id);
                              setSelectorOpen(false);
                            }}
                            onLongPress={() =>
                              setConfirming({ kind: "profile", id: p.id, email: p.email })
                            }
                          />
                        ))}
                      </div>
                      <button
                        onClick={() => setConnectMethodOpen(true)}
                        disabled={gmailBusy}
                        className="flex w-full items-center gap-1.5 border-t border-line px-3 py-2 text-[12.5px] font-semibold text-brand disabled:opacity-40"
                      >
                        <Plus className="size-4" /> Connect Gmail profile
                      </button>
                      <p className="border-t border-line px-3 py-1.5 text-[10.5px] leading-snug text-ink-soft">
                        Press and hold a profile for 2 seconds to disconnect it.
                      </p>
                    </div>
                  )}

                  <div className="mt-1.5 max-h-[156px] space-y-1.5 overflow-y-auto">
                    {profiles.map((p) => {
                      const s = statusOf(p);
                      const pct = Math.min((p.used / Math.max(p.limit, 1)) * 100, 100);
                      return (
                        <div key={p.id} className="rounded-xl border border-line px-3 py-1.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`size-2 shrink-0 rounded-full ${
                                s === "ACTIVE"
                                  ? "bg-brand"
                                  : s === "EXHAUSTED"
                                    ? "bg-ink-soft"
                                    : "bg-ink"
                              }`}
                            />
                            <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink">
                              {p.email}
                            </span>
                            <TargetValue
                              used={p.used}
                              limit={p.limit}
                              editable={canEditTarget}
                              onLocked={() =>
                                askUpgrade("Custom daily targets up to 420 per profile are a Elite Connectere ProMaxx feature.", true)
                              }
                              onSave={async (n) => {
                                try {
                                  await setGmailTarget({ data: { profileId: p.id, target: n } });
                                  toast.success(`Daily target set to ${n}`);
                                  void refreshProfiles();
                                } catch (e) {
                                  toast.error(e instanceof Error ? e.message : "Could not update the target");
                                }
                              }}
                            />
                          </div>
                          <div
                            className={`mt-1 w-full overflow-hidden rounded-full bg-line ${
                              pct >= 100 ? "h-2" : "h-1.5"
                            }`}
                          >
                            <div
                              className={`h-full rounded-full transition-all ${
                                pct >= 100 ? "bg-ink" : "bg-brand"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="mt-1 flex items-center justify-end gap-3 text-[10.5px] font-semibold">
                            <span className={`mr-auto ${needsReconnect[p.id] ? "text-brand" : "text-ink-soft"}`}>
                              {needsReconnect[p.id] ? "● Access expired — tap Reconnect" : "● Connected"}
                            </span>
                            <button
                              type="button"
                              disabled={gmailBusy}
                              onClick={() => void testProfile(p.id, p.email)}
                              className="text-ink-soft disabled:opacity-40"
                            >
                              Test send
                            </button>
                            <button
                              type="button"
                              disabled={gmailBusy}
                              onClick={() => void connectGmail()}
                              className="text-brand disabled:opacity-40"
                            >
                              Reconnect
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="mt-1.5 rounded-xl border border-brand/20 bg-brand-soft px-3 py-2 text-[11.5px] leading-snug text-brand">
                    Session {current?.used ?? 0}/{current?.limit ?? 0} sent today from this account
                    {GOOGLE_REVIEW_MODE
                      ? "."
                      : " · at its limit the engine moves to the next connected profile and keeps the same campaign going from the next recipient."}
                  </p>
                </>
              )}

              {Object.values(needsReconnect).some(Boolean) && (
                <button
                  type="button"
                  onClick={() => void connectGmail()}
                  disabled={gmailBusy}
                  className="mt-2 w-full rounded-xl bg-brand px-3 py-2.5 text-[12.5px] font-semibold text-primary-foreground disabled:opacity-50"
                >
                  Google access expired — Reconnect now
                </button>
              )}
              {connectNote && (
                <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">{connectNote}</p>
              )}
            </Card>

            {validated && (
              <Card className="animate-fade-in" tourId="execute">
                {gmailProjectQuota.status !== "active" && (
                  <div role="status" aria-live="polite" className="mb-3 rounded-xl border border-brand/30 bg-brand-soft p-3 text-[12px] text-ink">
                    <p className="font-bold text-brand">
                      {gmailProjectQuota.status === "daily_limit" ? "Elite Engine paused — daily Google quota" : "Elite Engine paused — Google rate limit"}
                    </p>
                    <p className="mt-1 leading-relaxed">
                      {gmailProjectQuota.status === "daily_limit"
                        ? "The shared Gmail API project has reached its daily quota. Your unsent recipients remain in this workspace. Automated sending resumes after midnight Pacific Time."
                        : "Google has temporarily limited requests from the shared Gmail API project. Your current recipient is still pending; Elite Engine will resume after the cooldown."}
                    </p>
                    <button
                      type="button"
                      className="mt-2 rounded-full border border-brand/40 bg-card px-3 py-1.5 font-semibold text-brand"
                      onClick={() => {
                        const riskyEmails = new Set(recipients.filter((r) => (r.status === "risky" || r.status === "unverified")).map((r) => r.email.trim().toLowerCase()));
                        const next = generatedRef.current.find((g) =>
                          !g.sent && !g.handedOff && !g.blocked && g.id >= from && g.id <= to && !riskyEmails.has(g.email.trim().toLowerCase()));
                        switchMode("standard");
                        if (next) openMail(next);
                        else toast.info("No pending recipient is available in the selected range.");
                      }}
                    >
                      Continue with Standard Mode (opens email draft)
                    </button>
                    <p className="mt-1 text-[10.5px] text-ink-soft">Standard Mode opens your mail app; you still review and press Send.</p>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                    <Zap className="size-4 text-brand" /> Execute Campaign In-App
                  </h2>
                  <span className="flex items-center gap-1.5 rounded-full border border-line bg-soft px-2.5 py-1 text-[10px] font-bold tracking-widest text-ink">
                    <span
                      className={`size-1.5 rounded-full ${
                        engine === "sending" ? "bg-brand" : "bg-ink"
                      }`}
                    />
                    {engine === "sending"
                      ? nextInSec != null && nextInSec > 0 ? `SENDING · Next in ${nextInSec}s` : "SENDING"
                      : engine === "paused" ? "PAUSED" : "IDLE"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-ink-soft">
                  Outbound only — deliveries are handled by your connected Gmail profiles. Replies
                  land directly in your own inbox.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setFirstMessageReviewOpen(true)}
                    disabled={!validated || generated.length === 0}
                    className="flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/5 px-3.5 py-2 text-[12.5px] font-semibold text-brand disabled:opacity-40"
                  >
                    <MailCheck className="size-3.5" /> Review First Email
                  </button>
                  <button
                    onClick={() => {
                      if (engine === "paused") resumePausedCampaign("manual");
                      else void startCampaign();
                    }}
                    disabled={engine === "sending" || ((mode === "elite" || mode === "group") && gmailProjectQuota.status !== "active")}
                    className="flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-40"
                  >
                    <Rocket className="size-3.5" />{" "}
                    {engine === "paused" ? "Resume Campaign" : "Execute Campaign"}
                  </button>
                  {workerMode && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!workerStatus?.enabled) {
                        toast.info("Turn on Background Worker before scheduling this campaign.");
                        setPanel("menu");
                        setMenuView("backgroundWorker");
                        return;
                      }
                      setScheduleDialogOpen((open) => !open);
                    }}
                    disabled={engine === "sending" || engine === "paused" || !validated || generated.length === 0}
                    className="flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/5 px-3.5 py-2 text-[12.5px] font-semibold text-brand disabled:opacity-40"
                  >
                    <Timer className="size-3.5" /> Schedule
                  </button>
                  )}
                  <button
                    onClick={() => { void pauseCampaign(); }}
                    disabled={engine !== "sending"}
                    className="flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink disabled:opacity-40"
                  >
                    <Pause className="size-3.5" /> Pause
                  </button>
                  <button
                    onClick={() => {
                      if (!window.confirm("Reset this workspace view? Saved campaign records and delivery history will remain in your account.")) return;
                      resetWorkspace();
                      log("Workspace view reset. Saved campaign delivery history remains protected.", "campaignPaused");
                      toast.success("Workspace reset");
                    }}
                    className="flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink"
                  >
                    <RotateCcw className="size-3.5" /> Reset
                  </button>
                </div>
                {workerMode && scheduleDialogOpen && (
                  <div className="mt-3 rounded-xl border border-brand/30 bg-brand/5 p-3">
                    <p className="text-[12px] font-semibold text-ink">Schedule this existing campaign</p>
                    <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">The same campaign and recipient records will be kept. Nothing is sent before the selected time.</p>
                    <label className="mt-2 block text-[10px] font-semibold text-ink-soft" htmlFor="workspace-campaign-scheduled-at">Start date and time</label>
                    <input
                      id="workspace-campaign-scheduled-at"
                      type="datetime-local"
                      min={new Date(Date.now() + 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)}
                      value={scheduleAtInput}
                      onChange={(event) => setScheduleAtInput(event.target.value)}
                      className="mt-1 min-h-11 w-full rounded-lg border border-line bg-background px-3 text-[12px] text-ink"
                    />
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={scheduleSaving || !scheduleAtInput}
                        onClick={() => {
                          setScheduleSaving(true);
                          void scheduleCurrentCampaign(new Date(scheduleAtInput).toISOString())
                            .then(() => toast.success("Campaign scheduled in Background Worker. No emails have been sent yet."))
                            .catch((error) => toast.error(error instanceof Error ? error.message : "Campaign could not be scheduled."))
                            .finally(() => setScheduleSaving(false));
                        }}
                        className="min-h-10 rounded-full bg-brand px-4 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        {scheduleSaving ? "Scheduling…" : "Confirm Schedule"}
                      </button>
                      <button type="button" onClick={() => setScheduleDialogOpen(false)} className="min-h-10 rounded-full border border-line px-4 text-[11px] font-semibold text-ink">Cancel</button>
                    </div>
                  </div>
                )}
              </Card>
            )}
          </>
        )}

        {/* generated emails */}
        {validated && generated.length > 0 && (
          <Card className="animate-fade-in" tourId="progress">
            <h2 className="text-[15px] font-semibold text-ink">Generated Emails</h2>
            <p className="mt-0.5 text-[11.5px] leading-snug text-ink-soft">
              {mode === "standard"
                ? "Tap an email to open it in your mail app. Sent rows leave the queue instantly — a sent address is locked."
                : "Delivered from your connected Gmail profiles. A row is marked Sent only once Gmail confirms it."}
            </p>

            <div className="mt-2.5 flex items-center gap-1 rounded-full border border-line bg-soft p-0.5">
              {(
                [
                  ["all", generated.length - sentCount],
                  ["sent", sentCount],
                  ["pending", generated.length - sentCount],
                ] as ["all" | "sent" | "pending", number][]
              ).map(([key, n]) => (
                <button
                  key={key}
                  onClick={() => setGenTab(key)}
                  className={`flex-1 rounded-full px-2 py-1.5 text-[12px] font-semibold capitalize transition-colors ${
                    genTab === key ? "bg-brand text-white" : "text-ink"
                  }`}
                >
                  {key} ({n})
                </button>
              ))}
            </div>

            <div className="mt-2 rounded-xl border border-line bg-soft p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Toggle
                    on={autoResumeEnabled}
                    onClick={() => updateAutoResumePreference(!autoResumeEnabled)}
                  />
                  <span className="text-[13px] font-semibold text-ink">Auto-Resume</span>
                </div>
                <span className="rounded-full border border-line bg-white px-2.5 py-1 text-[10px] font-bold tracking-widest text-ink">
                  {autoResumeEnabled ? "ON" : "OFF"}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
                Continues an existing unfinished campaign after an interruption. It never starts a new campaign — use Execute Campaign to begin.
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span data-tour="pace" className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                  <Timer className="size-3.5 text-brand" /> {mode === "group" ? "Message delay:" : "Delay:"}
                </span>
                {/* WALL_CLOCK_DELAY: values are seconds; wait uses *1000 ms */ [3, 4, 5, 6, 7, 8].map((d) => {
                  const locked = (d === 3 || d === 4) && !premium && !entitlements?.communityPromo;
                  return (
                    <button
                      key={d}
                      onClick={() =>
                        locked
                          ? askUpgrade(
                              "3s and 4s delays require Premium or Elite Connectere ProMaxx.",
                            )
                          : void changeCampaignDelay(d)
                      }
                      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                        delay === d
                          ? "border-brand bg-brand text-white"
                          : locked
                            ? "border-line bg-white text-ink-soft"
                            : "border-line bg-white text-ink"
                      }`}
                    >
                      {locked && <Lock className="size-3" />}
                      {d}s
                    </button>
                  );
                })}
              </div>

              <div id="campaign-protection" data-tour="campaign-protection" className="mt-3 rounded-xl border border-brand/30 bg-brand/5 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">Duplicate-send protection</span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Active</span>
                </div>
                <label className="flex min-h-11 items-start gap-3 text-left">
                  <input
                    type="checkbox"
                    checked={permanentSendProtection}
                    disabled
                    readOnly
                    className="mt-1 size-4 accent-brand"
                  />
                  <span>
                    <span className="block text-[12px] font-bold text-ink">Permanent Send Protection</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-ink-soft">Blocks the exact same recipient, subject, and message permanently across Gmail rotation and revalidation.</span>
                    <button type="button" onClick={() => setShowProtectionDetails((value) => !value)} className="mt-1 min-h-11 text-[11px] font-semibold text-brand underline underline-offset-2">{showProtectionDetails ? "Hide details" : "Learn more"}</button>
                  </span>
                </label>
              {showProtectionDetails && (
                <div className="mt-2 rounded-lg bg-background/70 p-2.5 text-[11px] leading-relaxed text-ink-soft">
                  <p className="font-semibold text-ink">How it protects your list</p>
                  <p className="mt-1">The system saves a permanent unique record of the recipient, subject, and message. If Gmail is revalidated, refreshed, or rotated, the same message is skipped instead of being sent again.</p>
                  <p className="mt-1">When a Gmail account reaches its sending limit, the engine moves to the next eligible account. The duplicate record stays with the message, not with one Gmail account, so changing accounts cannot create a duplicate.</p>
                </div>
              )}
              </div>

              <div data-tour="campaign-range" className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-semibold text-ink">Recipient selection range:</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, generated.length)}
                  value={from}
                  onChange={(e) => setFrom(Math.max(1, Math.min(generated.length || 1, Number(e.target.value) || 1)))}
                  className="w-16 rounded-full border border-line bg-white px-2 py-1 text-center text-[12px] text-ink outline-none"
                />
                <span className="text-[12px] text-ink">to</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, generated.length)}
                  value={to}
                  onChange={(e) => setTo(Math.max(1, Math.min(generated.length || 1, Number(e.target.value) || 1)))}
                  className="w-20 rounded-full border border-line bg-white px-2 py-1 text-center text-[12px] text-ink outline-none"
                />
                <span className="text-[12px] text-ink-soft">of {generated.length}</span>
              </div>

              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-ink">
                <Info className="mt-px size-3 shrink-0 text-brand" /> Not working? Check if pop-ups
                are allowed in your browser.
              </p>
            </div>

            <div className="mt-2 max-h-[228px] divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {shownGenerated.slice(0, 400).map((g) => (
                <button
                  key={g.id}
                  onClick={() => mode === "standard" && openMail(g)}
                  disabled={g.sent || Boolean(g.handedOff) || Boolean(g.blocked)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left ${
                    g.sent ? "bg-brand-soft/60" : g.blocked ? "bg-red-50" : g.handedOff ? "bg-soft" : ""
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate font-mono text-[12px] ${
                        g.sent ? "text-brand line-through decoration-brand" : g.blocked ? "text-red-700" : g.handedOff ? "text-ink-soft" : "text-ink"
                      }`}
                    >
                      {g.id}. {g.email}
                    </span>
                    <span className="block truncate text-[11px] text-ink-soft">{g.subject}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-brand">
                    {g.sent ? (
                      <>
                        <span className="text-[11.5px] font-semibold">Sent</span>
                        <Lock className="size-3.5" />
                        <CheckCircle2 className="size-3.5" />
                      </>
                    ) : g.blocked ? (
                      <><span className="text-[11.5px] font-semibold text-red-700">Review</span><Lock className="size-3.5 text-red-700" /></>
                    ) : g.handedOff ? (
                      <span className="text-[11px] font-semibold text-ink-soft">Handed off · not confirmed</span>
                    ) : (
                      <>
                        <span className="text-[12px] font-semibold">{g.template}</span>
                        <ExternalLink className="size-3.5" />
                      </>
                    )}
                  </span>
                </button>
              ))}
              {shownGenerated.length === 0 && (
                <p className="px-3 py-4 text-center text-[12.5px] text-ink-soft">
                  {genTab === "sent" ? "Nothing sent yet." : "Queue is empty."}
                </p>
              )}
            </div>
          </Card>
        )}
      </main>

      {guide && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex justify-center px-6">
          <p className="pointer-events-auto max-w-[340px] animate-fade-in rounded-2xl bg-ink px-4 py-2.5 text-center text-[12.5px] font-medium leading-snug text-white">
            {guide.msg}
          </p>
        </div>
      )}

      {confirming?.kind === "profile" && (
        <Confirm
          title="Disconnect this Gmail profile?"
          body={`${confirming.email} will stop sending for you. Its sending history stays with the Google account.`}
          confirmLabel="Disconnect"
          onCancel={() => setConfirming(null)}
          onConfirm={() => void disconnectProfile(confirming.id, confirming.email)}
        />
      )}
      {(confirming?.kind === "duplicate" || confirming?.kind === "risky") && (
        <Confirm
          title={`Remove all ${confirming.count} ${confirming.kind} recipients?`}
          confirmLabel="Remove"
          onCancel={() => setConfirming(null)}
          onConfirm={() => removeCategory(confirming.kind)}
        />
      )}
      {confirming?.kind === "cleanup" && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/25 px-6">
          <div className="w-full max-w-[340px] animate-scale-in rounded-2xl border border-line bg-white p-5 shadow-[0_18px_44px_-26px_oklch(0.31_0.128_268/40%)]">
            <p className="text-[14px] font-semibold text-ink">List Hygiene & Reputation</p>
            <p className="mt-1.5 text-[12px] leading-snug text-ink-soft">
              Found {confirming.duplicate > 0 ? `${confirming.duplicate} duplicate(s)` : ""}{confirming.duplicate > 0 && confirming.risky > 0 ? " and " : ""}{confirming.risky > 0 ? `${confirming.risky} unverified/risky domain(s)` : ""}.
            </p>
            <p className="mt-2 text-[11px] leading-snug text-brand bg-brand-soft p-2.5 rounded-xl border border-brand/30">
              Sending risky emails through Elite Engine can hurt your connected Gmail sender score. Excluded leads are automatically saved to your Recipient Quarantine!
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {confirming.risky > 0 && (
                <button
                  type="button"
                  onClick={sendRiskyViaStandard}
                  className="w-full rounded-full bg-brand py-2 text-[12px] font-semibold text-white shadow-xs hover:opacity-90"
                >
                  Send Risky in Standard Mode ({confirming.risky})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  removeStatuses(["duplicate", "risky", "unverified"]);
                  setCleanupHandled(true);
                  setConfirming(null);
                  log("Saved unverified leads to Recipient Quarantine — sending safe contacts with Elite Engine");
                  setEngine("sending"); try { if (uid) { localStorage.setItem(campaignResumeKey(uid), "1"); localStorage.removeItem(campaignManualPauseKey(uid)); } localStorage.removeItem("ec-engine-resume"); } catch {} /* EC_RESUME_SENDING_ON_RETURN */;
                  setScout(true);
                }}
                className="w-full rounded-full border border-line bg-soft py-2 text-[12px] font-semibold text-ink hover:bg-neutral-100"
              >
                Send Safe with Elite Engine (Save to Vault)
              </button>
              <button
                type="button"
                onClick={() => setConfirming(null)}
                className="w-full py-1 text-[11.5px] font-medium text-ink-soft hover:text-ink"
              >
                Review List First
              </button>
            </div>
          </div>
        </div>
      )}
            {vaultOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-xs">
          <div className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-[0_24px_50px_-20px_oklch(0.31_0.128_268/45%)] animate-scale-in">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Database className="size-5" />
                </span>
                <div>
                  <h3 className="text-[15px] font-bold text-ink">Quarantine Leads Vault</h3>
                  <p className="text-[11.5px] text-ink-soft">
                    {quarantineVault.length} unverified & excluded leads preserved safely
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVaultOpen(false)}
                className="flex size-8 items-center justify-center rounded-full text-ink-soft hover:bg-neutral-100 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 overflow-y-auto p-5">
              <div className="rounded-2xl border border-brand/30 bg-brand-soft p-3 text-[12px] leading-relaxed text-ink">
                <strong>Why are these here?</strong> Elite Engine excludes these addresses to protect your Google account reputation from hard bounces. They are preserved here so your leads are never thrown away.
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={quarantineVault.length === 0}
                  onClick={() => {
                    const emails = quarantineVault.map((r) => r.email).join("\n");
                    navigator.clipboard.writeText(emails);
                    toast.success("Copied all emails to clipboard!");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-soft px-3.5 py-1.5 text-[12px] font-semibold text-ink hover:bg-neutral-100 disabled:opacity-40"
                >
                  <Copy className="size-3.5" /> Copy Emails
                </button>
                <button
                  type="button"
                  disabled={quarantineVault.length === 0}
                  onClick={() => {
                    const rows = [
                      ["email", "name", "company", "website", "status", "reason"],
                      ...quarantineVault.map((r) => [r.email, r.name, r.company, r.website ?? "", r.status, r.reason]),
                    ];
                    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
                    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `quarantine_leads_${Date.now()}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                    toast.success("Downloaded Quarantine CSV!");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-soft px-3.5 py-1.5 text-[12px] font-semibold text-ink hover:bg-neutral-100 disabled:opacity-40"
                >
                  <Download className="size-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  disabled={quarantineVault.length === 0}
                  onClick={() => {
                    switchMode("standard");
                    setRecipients(quarantineVault);
                    const nextGen = buildGenerated(quarantineVault);
                    setGenerated(nextGen);
                    generatedRef.current = nextGen;
                    setFrom(1);
                    setTo(quarantineVault.length);
                    setTab("valid");
                    setCleanupHandled(true);
                    setVaultOpen(false);
                    log(`Loaded ${quarantineVault.length} quarantined leads into Standard Mode (Mailto)`);
                    toast.success("Loaded into Standard Mode", {
                      description: "Send safely via your device's native mail app without using Elite Engine.",
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-40"
                >
                  <Send className="size-3.5" /> Load into Standard Mode
                </button>
              </div>

              <div className="mt-2 rounded-2xl border border-line bg-soft/50 p-2 max-h-60 overflow-y-auto divide-y divide-line/60">
                {quarantineVault.length === 0 ? (
                  <p className="py-6 text-center text-[12.5px] text-ink-soft">
                    No leads in quarantine. Valid lists pass directly to Elite Engine.
                  </p>
                ) : (
                  quarantineVault.map((item, idx) => (
                    <div key={`${item.email}-${idx}`} className="flex items-center justify-between py-2 px-2 text-[12px]">
                      <div className="min-w-0 pr-2">
                        <p className="font-semibold text-ink truncate">{item.email}</p>
                        <p className="text-[11px] text-ink-soft truncate">{item.reason || "Excluded by list hygiene"}</p>
                      </div>
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium bg-neutral-200 text-neutral-800">
                        {item.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line bg-neutral-50 px-5 py-3 text-[12px]">
              {quarantineVault.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("Clear all leads from the Recipient Quarantine?")) {
                      setQuarantineVault([]);
                      toast.info("Recipient Quarantine cleared");
                    }
                  }}
                  className="text-rose-600 hover:underline"
                >
                  Clear Vault
                </button>
              ) : <div />}
              <button
                type="button"
                onClick={() => setVaultOpen(false)}
                className="rounded-full bg-ink px-4 py-1.5 text-[12px] font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {confirming?.kind === "setting" && (
        <Confirm
          title={confirming.title}
          body={confirming.body}
          confirmLabel="Turn off"
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            updateSettings({ [confirming.setting]: false } as Partial<AppSettings>);
            setConfirming(null);
          }}
        />
      )}

      {accountDeleteWarningOpen && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center overflow-y-auto bg-red-950/85 p-4 backdrop-blur-md">
          <section role="alertdialog" aria-modal="true" aria-labelledby="account-delete-title" className="my-auto w-full max-w-md overflow-hidden rounded-3xl border-2 border-red-500 bg-white shadow-2xl">
            <div className="bg-gradient-to-br from-red-950 via-red-800 to-red-700 px-5 py-6 text-white">
              <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full border border-red-200/70 bg-red-500/25">
                <ShieldAlert className="size-8" />
              </div>
              <p className="text-center text-[10px] font-extrabold uppercase tracking-[0.25em] text-red-100">Permanent account removal</p>
              <h2 id="account-delete-title" className="mt-2 text-center text-2xl font-black">Delete Account</h2>
            </div>
            <div className="space-y-3 p-5 text-[12px] leading-relaxed text-red-950">
              <p className="font-extrabold">This is NOT Personal Data Removal.</p>
              <p>Delete Account requests complete removal from Elite Connectere. Your account, personal information, workspace data, billing and subscription access will be permanently removed when the 15-day waiting period ends.</p>
              <p>We will email a 6-digit code to <strong>{userEmail ?? "your registered email"}</strong>. Enter it to schedule deletion. You will remain signed in and can continue using your workspace during the 15-day countdown. Signing in again does not cancel it.</p>
              <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-bold text-amber-950">A countdown will remain visible above your workspace. If you change your mind, tap “Keep My Account” to cancel the request before the deadline.</p>
              <p className="rounded-xl border border-red-300 bg-red-50 p-3 font-bold">After day 15, deletion is irreversible. Registering again with the same Gmail will create a new account; your old account and data cannot be restored.</p>
              <div className="grid gap-2 pt-1">
                <button type="button" disabled={accountDeleteBusy} onClick={() => void sendAccountDeletionCode()} className="min-h-12 rounded-xl border-2 border-red-950 bg-red-700 px-4 text-[12px] font-black uppercase tracking-wide text-white disabled:opacity-50">
                  {accountDeleteBusy ? "Sending code…" : "Send 6-digit verification code"}
                </button>
                <button type="button" disabled={accountDeleteBusy} onClick={() => setAccountDeleteWarningOpen(false)} className="min-h-12 rounded-xl border-2 border-slate-300 bg-white px-4 text-[12px] font-bold text-slate-800 disabled:opacity-50">
                  Cancel — keep my account
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
      {accountDeleteCodeOpen && (
        <div className="fixed inset-0 z-[225] flex items-center justify-center bg-ink/65 p-4 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="account-delete-code-title" className="w-full max-w-sm rounded-3xl border border-line bg-white p-5 shadow-2xl">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Mail className="size-6" /></div>
            <h2 id="account-delete-code-title" className="mt-3 text-center text-lg font-black text-ink">Verify account deletion</h2>
            <p className="mt-1 text-center text-[12px] leading-relaxed text-ink-soft">Enter the 6-digit code sent to <strong>{userEmail}</strong>. Only a correct code schedules the 15-day deletion countdown.</p>
            <input
              type="text" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" name="one-time-code" maxLength={6}
              value={accountDeleteCode} onChange={(event) => setAccountDeleteCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              aria-label="6-digit email verification code"
              className="mt-4 w-full rounded-xl border border-line bg-soft px-4 py-3 text-center font-mono text-2xl tracking-[0.45em] text-ink outline-none focus:border-brand"
            />
            <button type="button" disabled={accountDeleteBusy || !/^\d{6}$/.test(accountDeleteCode)} onClick={() => void requestPermanentAccountDeletion()} className="mt-3 min-h-12 w-full rounded-xl bg-red-700 px-4 text-[12px] font-black uppercase tracking-wide text-white disabled:opacity-40">
              {accountDeleteBusy ? "Verifying…" : "Verify code & schedule deletion"}
            </button>
            <button type="button" disabled={accountDeleteBusy} onClick={() => { setAccountDeleteCodeOpen(false); setAccountDeleteCode(""); }} className="mt-2 min-h-11 w-full rounded-xl border border-line px-4 text-[12px] font-bold text-ink">Cancel — keep my account</button>
          </section>
        </div>
      )}

      {eraseWarningOpen && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center overflow-y-auto bg-red-950/85 p-4 backdrop-blur-md">
          <section role="alertdialog" aria-modal="true" aria-labelledby="erase-warning-title" aria-describedby="erase-warning-description" className="my-auto w-full max-w-lg overflow-hidden rounded-3xl border-2 border-red-500 bg-white shadow-[0_28px_90px_rgba(69,10,10,0.75)]">
            <div className="bg-gradient-to-br from-red-950 via-red-800 to-red-700 px-5 py-6 text-center text-white">
              <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-full border-2 border-red-200/70 bg-red-500/25 shadow-[0_0_32px_rgba(248,113,113,0.55)]">
                <AlertTriangle className="size-9 text-white" strokeWidth={2.6} />
              </div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.28em] text-red-100">Danger zone · read before continuing</p>
              <h2 id="erase-warning-title" className="mt-2 text-2xl font-black tracking-tight">Request complete data erasure?</h2>
              <p className="mt-2 text-[13px] font-semibold leading-relaxed text-red-100">This starts a 30-minute waiting period. It does not erase anything immediately.</p>
            </div>
            <div id="erase-warning-description" className="space-y-3 p-4 text-red-950">
              <div className="rounded-2xl border-2 border-red-500 bg-red-50 p-3.5">
                <p className="text-[12px] font-black uppercase tracking-wider text-red-900">Severe and permanent consequences</p>
                <p className="mt-2 text-[12px] font-bold leading-relaxed text-red-950">This is not a logout, cache clear, or ordinary reset. If you eventually choose YES, Elite Connectere will destroy the personal workspace history and working material attached to this account. You may lose months of conversations, plans, records, saved work and personal configuration. There is no undo button and support may not be able to recover it.</p>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[12px] font-semibold leading-relaxed text-red-950">
                  <li><strong>Rex is reset:</strong> conversation history, saved memories, remembered context, personal preferences, personal destinations, custom features, action history and saved Rex settings are removed.</li>
                  <li><strong>Private Chat is affected:</strong> your sent messages, chat profile and requests are deleted; incoming messages are hidden from your account. Other participants' own copies remain.</li>
                  <li><strong>Your campaign workspace is cleared:</strong> campaign drafts, recipient records, campaign content and personal delivery-history records are deleted. Already-sent email cannot be recalled.</li>
                  <li><strong>Connected work is removed:</strong> saved Gmail connection credentials/profile records, connection attempts and personal workspace records covered by the erasure process are deleted.</li>
                  <li><strong>Personal workspace state is reset:</strong> notes, saved lists, planner material, local preferences and onboarding state are cleared where handled by the app's erasure/reset handlers.</li>
                </ul>
                <button type="button" onClick={() => setEraseImpactExpanded(v => !v)} className="mt-3 flex min-h-10 w-full items-center justify-between rounded-xl border border-red-400 bg-white px-3 text-left text-[11px] font-extrabold text-red-900">
                  {eraseImpactExpanded ? "Hide full impact and exceptions" : "Expand full impact, data categories and exceptions"}
                  {eraseImpactExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </button>
                {eraseImpactExpanded && (
                  <div className="mt-3 space-y-3 rounded-xl border border-red-300 bg-white p-3 text-[11px] leading-relaxed text-red-950">
                    <div><p className="font-black uppercase tracking-wide text-red-800">What you should expect to lose</p><p className="mt-1">Personal conversation transcripts and message history; Rex memories and saved context; your own Private Chat history and account view; recipient lists and campaign drafts; saved planner, notes and list material; generated or customized personal features; personal settings and connection material; and personal activity/context records included in the erasure scope. You will need to rebuild personal setup and reconnect services.</p></div>
                    <div><p className="font-black uppercase tracking-wide text-emerald-800">What is deliberately retained</p><p className="mt-1">Master login/authentication account, payments, billing, subscription and entitlement records, protected send counts and usage statistics, Gmail identity-level daily limits, abuse/security penalties, team-seat/account-protection records and the minimal erasure audit receipt.</p></div>
                    <div><p className="font-black uppercase tracking-wide text-red-800">Important limits</p><p className="mt-1">Messages already delivered cannot be recalled. Shared chat connections and other participants' own message copies are not erased by your personal request. Some security, billing and usage records are intentionally retained. Do not proceed if you may need any personal work, conversations or records later.</p></div>
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-[11.5px] leading-relaxed text-emerald-950">
                <strong>Protected:</strong> Your login, billing, payments, subscription entitlements, sending limits, protected usage statistics and account-protection records are retained. Already-sent emails cannot be recalled.
              </div>
              <p className="text-[11px] font-bold leading-relaxed text-red-800">If you choose YES at the end, the personal workspace data listed on the final confirmation screen is permanently deleted. This cannot be undone.</p>
              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                <button type="button" disabled={eraseBusy} onClick={() => void startEraseCountdown()} className="min-h-12 rounded-xl border-2 border-red-950 bg-red-700 px-4 text-[12px] font-black uppercase tracking-wide text-white shadow-lg hover:bg-red-800 disabled:opacity-50">
                  {eraseBusy ? "Starting…" : "I understand — start 30 minutes"}
                </button>
                <button type="button" disabled={eraseBusy} autoFocus onClick={() => setEraseWarningOpen(false)} className="min-h-12 rounded-xl border-2 border-slate-300 bg-white px-4 text-[12px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50">
                  Go back — keep my data
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
      {signedIn && uid && !eraseStatusChecked && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center bg-background/95 p-6 backdrop-blur-md" role="status" aria-live="polite">
          <div className="max-w-sm rounded-2xl border border-line bg-white p-5 text-center shadow-xl">
            <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
            <p className="text-sm font-bold text-ink">Checking account safety</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">Your workspace will open after the Personal Data Removal countdown status is verified.</p>
          </div>
        </div>
      )}

      {eraseRequest && new Date(eraseRequest.expires_at).getTime() > eraseNow && (
        <div className="fixed inset-x-3 top-[6.25rem] z-[110] mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-brand bg-brand px-4 py-3 text-white shadow-xl" role="status" aria-live="polite">
          <Timer className="size-5 shrink-0 text-white" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-extrabold">Personal Data Removal countdown active</p>
            <p className="text-[11px] leading-snug">You can keep using the workspace. Final decision in {(() => { const ms = Math.max(0, new Date(eraseRequest.expires_at).getTime() - eraseNow); return `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`; })()}.</p>
            <button type="button" onClick={() => setEraseImpactExpanded(v => !v)} className="mt-1 text-[11px] font-extrabold text-white underline underline-offset-2">{eraseImpactExpanded ? "Hide impact details" : "Tap to expand: what will be permanently lost"}</button>
            {eraseImpactExpanded && <div className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-red-300 bg-white p-3 text-[11px] leading-relaxed text-red-950"><p><strong>Rex:</strong> conversations, saved memories, context, personal settings, custom features and action history.</p><p className="mt-1"><strong>Private Chat:</strong> your sent messages, profile and requests; incoming messages are hidden from your account. Other people's copies remain.</p><p className="mt-1"><strong>Campaigns:</strong> personal drafts, recipient records, campaign content and personal delivery history. Already-sent email cannot be recalled.</p><p className="mt-1"><strong>Connected workspace:</strong> saved connection credentials/profile records, personal lists, notes/planner material and personal workspace state handled by erasure.</p><p className="mt-2 font-bold text-emerald-800">Preserved: login, billing, payments, subscriptions, protected usage/sending limits, security penalties and team/account-protection records.</p></div>}
          </div>
          <button type="button" disabled={eraseBusy} onClick={() => setConfirmEraseCancelOpen(true)} className="min-h-10 shrink-0 rounded-full border border-white bg-white px-3 text-[11px] font-extrabold text-brand disabled:opacity-50">Cancel</button>
        </div>
      )}
      {eraseRequest && new Date(eraseRequest.expires_at).getTime() <= eraseNow && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-red-950/90 p-3 backdrop-blur-md"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              return;
            }
            if (event.key === "Tab") {
              const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
              if (!buttons.length) return;
              const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
              const nextIndex = event.shiftKey
                ? (currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1)
                : (currentIndex < 0 || currentIndex === buttons.length - 1 ? 0 : currentIndex + 1);
              event.preventDefault();
              buttons[nextIndex]?.focus();
            }
          }}
        >
          <section role="alertdialog" aria-modal="true" aria-labelledby="erase-data-title" aria-describedby="erase-data-description" className="my-auto w-full max-w-lg overflow-hidden rounded-3xl border-2 border-red-500 bg-white shadow-[0_28px_90px_rgba(69,10,10,0.75)]">
            <div className="border-b border-red-200 bg-gradient-to-br from-red-950 via-red-800 to-red-700 px-5 py-6 text-white">
              <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-full border-2 border-red-200/70 bg-red-500/25 shadow-[0_0_32px_rgba(248,113,113,0.55)]">
                <AlertTriangle className="size-9 text-white" strokeWidth={2.6} />
              </div>
              <p className="text-center text-[10px] font-extrabold uppercase tracking-[0.28em] text-red-100">Final decision required</p>
              <h2 id="erase-data-title" className="mt-2 text-center text-2xl font-black tracking-tight">ERASE EVERYTHING?</h2>
              <p className="mt-2 text-center text-[13px] font-semibold leading-relaxed text-red-100">The 30-minute waiting period has ended. Your workspace is locked until you choose one of the two actions below.</p>
            </div>
            <div id="erase-data-description" className="max-h-[58vh] space-y-3 overflow-y-auto p-4 text-red-950">
              <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3.5">
                <p className="mb-2 text-[12px] font-black uppercase tracking-wider text-red-800">Everything personal that will be erased</p>
                <ul className="space-y-2 text-[11.5px] font-semibold leading-relaxed text-red-950">
                  <li>• Campaign drafts, recipient lists, generated messages, campaigns and campaign delivery history.</li>
                  <li>• Rex conversations, messages, memories, memory settings, events, action records, custom features, destinations and personal settings.</li>
                  <li>• Your Private Chat history is removed from your account: your sent messages are deleted, received messages are hidden for your account, and your chat profile and connection requests are removed. Other participants’ copies and shared connections are preserved.</li>
                  <li>• Connected Gmail profile credentials, app connection records and connection-attempt history.</li>
                  <li>• Planner notes, saved Smart Fill lists, Recipient Quarantine recipient records, workspace notes, activity data, local preferences and onboarding progress.</li>
                </ul>
              </div>
              <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-3.5 text-[11.5px] leading-relaxed text-emerald-950">
                <strong className="font-extrabold">Protected and preserved:</strong> Master Login and authentication account; payments, billing and subscription entitlements; campaign/send usage statistics; Gmail identity daily limits and account-protection penalties; team seats and account-protection records; a minimal erasure audit receipt containing only status and timestamps. Your already-sent Gmail messages are not recalled.
              </div>
              <div className="rounded-xl border-2 border-red-600 bg-red-100 p-3.5 text-center">
                <p className="text-[12px] font-black uppercase tracking-wide text-red-900">This is permanent</p>
                <p className="mt-1 text-[11.5px] font-semibold leading-relaxed text-red-900">Choose YES to erase the listed personal data now, or NO to cancel and keep it. No choice means this screen stays locked.</p>
              </div>
              <div className="grid grid-cols-1 gap-2 pt-1">
                <button type="button" disabled={eraseBusy} onClick={() => void confirmEraseData()} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-red-950 bg-red-700 px-4 text-[13px] font-black uppercase tracking-wide text-white shadow-lg transition hover:bg-red-800 disabled:opacity-50">
                  <AlertTriangle className="size-4" /> {eraseBusy ? "Processing…" : "YES — ERASE EVERYTHING"}
                </button>
                <button type="button" disabled={eraseBusy} autoFocus onClick={() => setConfirmEraseCancelOpen(true)} className="min-h-12 rounded-xl border-2 border-slate-300 bg-white px-4 text-[13px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50">
                  NO — KEEP MY DATA
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {confirmEraseCancelOpen && (
        <div className="fixed inset-0 z-[280] flex items-center justify-center bg-ink/65 p-4 backdrop-blur-sm">
          <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-erase-cancel-title" aria-describedby="confirm-erase-cancel-description" className="w-full max-w-sm rounded-2xl border border-line bg-white p-5 shadow-2xl">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-brand-soft text-brand"><AlertTriangle className="size-5" /></div>
            <h2 id="confirm-erase-cancel-title" className="mt-3 text-center text-lg font-black text-ink">Cancel Personal Data Removal countdown?</h2>
            <p id="confirm-erase-cancel-description" className="mt-2 text-center text-[12px] leading-relaxed text-ink-soft">Are you sure you want to cancel this Personal Data Removal request? Your personal workspace data will be kept, and the scheduled final decision will no longer take place.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={eraseBusy} onClick={() => setConfirmEraseCancelOpen(false)} className="min-h-11 rounded-xl border border-line bg-white px-3 text-[12px] font-bold text-ink disabled:opacity-50">Go Back</button>
              <button type="button" disabled={eraseBusy} onClick={() => void cancelEraseCountdown()} className="min-h-11 rounded-xl bg-brand px-3 text-[12px] font-extrabold text-white disabled:opacity-50">{eraseBusy ? "Cancelling…" : "Yes, Cancel"}</button>
            </div>
          </section>
        </div>
      )}

      {confirmAccountDeleteCancelOpen && (
        <div className="fixed inset-0 z-[280] flex items-center justify-center bg-ink/65 p-4 backdrop-blur-sm">
          <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-account-cancel-title" aria-describedby="confirm-account-cancel-description" className="w-full max-w-sm rounded-2xl border border-line bg-white p-5 shadow-2xl">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-brand-soft text-brand"><ShieldAlert className="size-5" /></div>
            <h2 id="confirm-account-cancel-title" className="mt-3 text-center text-lg font-black text-ink">Keep your account?</h2>
            <p id="confirm-account-cancel-description" className="mt-2 text-center text-[12px] leading-relaxed text-ink-soft">Are you sure you want to cancel the pending account deletion? Your account and workspace will be kept, and the 15-day deletion request will be cancelled.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={accountDeleteBusy} onClick={() => setConfirmAccountDeleteCancelOpen(false)} className="min-h-11 rounded-xl border border-line bg-white px-3 text-[12px] font-bold text-ink disabled:opacity-50">Go Back</button>
              <button type="button" disabled={accountDeleteBusy} onClick={() => void cancelPendingAccountDeletion()} className="min-h-11 rounded-xl bg-brand px-3 text-[12px] font-extrabold text-white disabled:opacity-50">{accountDeleteBusy ? "Cancelling…" : "Yes, Keep Account"}</button>
            </div>
          </section>
        </div>
      )}

      {premiumReason && entitlements && !GOOGLE_REVIEW_MODE && (
        <PremiumUnlock
          reason={premiumReason}
          entitlements={entitlements}
          only={premiumOnly}
          onClose={() => setPremiumReason(null)}
          busy={checkoutBusy}
          error={checkoutError}
          onSubscribe={(plan) => void subscribe(plan)}
        />
      )}
      {entitlements?.planEndsAt && entitlements.plan !== "free" && (
        <ExpiryReminder
          planEndsAt={entitlements.planEndsAt}
          planLabel={
            entitlements.plan === "promaxx"
              ? "Elite Connectere ProMaxx"
              : entitlements.plan === "premium"
                ? "Premium"
                : entitlements.plan === "standard"
                  ? "Standard"
                  : entitlements.plan === "starter"
                    ? "Starter"
                    : "Your plan"
          }
          onRenew={() => {
            setPremiumReason("Renew your plan to keep Elite Engine and profiles active.");
          }}
        />
      )}
      {celebrate && (
        <EliteUnlocked
          onClose={() => {
            setCelebrate(false);
            void refreshEntitlements();
          }}
        />
      )}
  {inboxOpen && (
    <ProfessionalStudio profiles={profiles} onBack={() => setInboxOpen(false)} onMailboxContextChange={setMailboxRexContext} onNotify={(message, kind) => log(message, kind)} />
  )}

  {featureStudio && (
  <FeatureStudios
    key={`${featureStudio}:${featureStudioFilter.campaign ?? "all"}:${featureStudioFilter.activity ?? "all"}:${featureStudioFilter.runId ?? "none"}` }
    {...(featureStudioFilter.campaign ? { initialCampaignFilter: featureStudioFilter.campaign } : {})}
    {...(featureStudioFilter.activity ? { initialActivityFilter: featureStudioFilter.activity } : {})}
    {...(featureStudioFilter.runId ? { initialCampaignRunId: featureStudioFilter.runId } : {})}
    studio={featureStudio}
    settings={settings}
    updateSettings={(patch) => {
      if (patch.sendingMode) {
        const nextMode = patch.sendingMode;
        if (engine === "sending" || engine === "paused") {
          toast.error("Pause or stop the active campaign before changing visible sending modes.");
          return;
        }
        if ((nextMode === "elite" || nextMode === "group") && entitlements && !entitlements.premium && !entitlements.trialActive && !entitlements.communityPromo) {
          askUpgrade("Elite Engine requires an eligible subscription or active trial. Upgrade to make it visible and use it.");
          return;
        }
        updateSettings(patch);
        if (nextMode === "standard" || nextMode === "elite" || nextMode === "group") {
          if (mode !== nextMode) switchMode(nextMode);
        }
        return;
      }
      updateSettings(patch);
    }}
    canCustomize={canCustomize}
    onUpgrade={() => askUpgrade("Ambient Effects and Appearance Studio require Elite Connectere ProMaxx.", true)}
          smartFillHistory={smartFillHistory}
          setSmartFillHistory={setSmartFillHistory}
          campaignHistory={campaignHistory}
          campaignRuns={campaignRuns}
          onImportRecipients={importRecipientsIntoWorkspace}
    planner={planner}
    setPlanner={setPlanner}
  activity={notes}
  sentRecipientCount={sentRecipientEmails.length}
  onDisableActivity={() => requestSettingOff("activityRecording")}
    onBack={() => { const returnToMenuView = featureStudioReturnToMenuView; setFeatureStudio(null); setFeatureStudioReturnToMenuView(null); if (returnToMenuView) { setPanel("menu"); setMenuView(returnToMenuView); } }}
  />
  )}

  {studioOpen && (
  <Studio
          settings={settings}
          allowed={canCustomize}
          onChange={updateSettings}
          onClose={() => { const destination = studioReturnToMenuView; setStudioOpen(false); setStudioReturnToMenuView(null); restoreMenuView(destination); }}
          onUpgrade={() => {
            setStudioOpen(false);
            askUpgrade("Appearance Studio is a Elite Connectere ProMaxx feature.", true);
          }}
        />
      )}

      {signedIn && (
        <MagicCircle
          celebrationSignal={`${celebrate ? "subscription" : ""}:${chatHub.incoming}`}
          userKey={uid}
          badge={chatEligible ? chatHub.totalUnread + chatHub.incoming : 0}
          shortcuts={[
            {
              id: "chat",
              label: "Chat",
              icon: <MessageCircle className="size-5" />,
              badge: chatEligible ? chatHub.totalUnread + chatHub.incoming : 0,
              onSelect: () => {
                if (!chatEligible) {
                  askUpgrade("Private Chat is a Premium and Elite Connectere ProMaxx feature.", true);
                  return;
                }
                setChatOpen(true);
              },
            },
            {
              id: "radar",
              label: "Radar",
              icon: <Activity className="size-5" />,
              onSelect: () => {
                setRadarOpen(true);
                try { showPanelTip("radar"); } catch {}
              },
            },
            ...(rexEligible ? [{
              id: "rex",
              label: "Rex",
              icon: <RexAvatar size="tiny" />,
              onSelect: () => {
                const lastId = (() => { try { return window.localStorage.getItem(`rex-last-conversation:${uidRef.current ?? ""}`); } catch { return null; } })();
                setRexResumeConversationId(lastId);
                setRexReturnAvailable(false);
                setRexPersonalDestinationId(null);
                // Rex opens as an assistance layer over the current destination.
                // Do not close Settings, studios, Radar, Vault, or change the active page.
                setAssistOpen(true);
              },
            },] : []),
            {
              id: "settings",
              label: "Settings",
              icon: <Settings className="size-5" />,
              onSelect: () => {
                setMenuView("settings");
                setPanel("menu");
                try { showPanelTip("settings"); } catch {}
              },
            },
            {
              id: "refresh",
              label: "Refresh",
              icon: <RefreshCw className="size-5" />,
              onSelect: async () => {
                // Save the exact visible destination before any async work. Refresh must
                // never navigate the user away from Settings or another open workspace panel.
                try {
                  sessionStorage.setItem("ec.refresh-ui-state", JSON.stringify({
                    panel,
                    menuView,
                    href: window.location.href,
                  }));
                } catch {}
                const [profilesRefreshed, entitlementsRefreshed, hotspotRefreshed] = await Promise.all([
                  refreshProfiles(),
                  refreshEntitlements(),
                  import("@/lib/team.functions")
                    .then(({ listMyTeamSeats }) => listMyTeamSeats())
                    .then(() => true)
                    .catch((error) => {
                      console.error("[Hotspot] Refresh failed.", error);
                      return false;
                    }),
                ]);
                setAlertPermission(notificationPermission());
                window.dispatchEvent(new Event("ec:workspace-refresh"));
                if (profilesRefreshed && entitlementsRefreshed && hotspotRefreshed) {
                  const { updateAppWorker } = await import("@/lib/pwa");
                  // The destination snapshot was saved before the refresh work began.
                  // Reload only to activate the latest app bundle; app.tsx restores that destination.
                  await updateAppWorker();
                  toast.success("Updated. Staying on your current page…");
                  window.location.reload();
                } else {
                  toast.error("Refresh was incomplete. Your existing data was kept; check your connection and try again.");
                }
              },
            },
            ...(companyAdminAccess
              ? [{
                  id: "admin",
                  label: "Elite Connectere Admin",
                  icon: <ShieldAlert className="size-5" />,
                  onSelect: () => setAdminOpen(true),
                }]
              : []),
          ]}
        />
      )}
      {chatOpen && (
        <PrivateChat
          hub={chatHub}
          prefs={{ enterToSend: settings.chatEnterToSend !== false, links: settings.chatLinkPreview !== false }}
          onClose={() => setChatOpen(false)}
          onActiveChange={setActiveChat}
          onUpgrade={() => {
            setChatOpen(false);
            askUpgrade("Private Chat is a Premium and Elite Connectere ProMaxx feature.", true);
          }}
          onOpenRex={() => {
            setChatOpen(false);
            if (rexEligible) setAssistOpen(true);
            else askUpgrade("Rex AI is available during the 15-day Bloodline promotion and with Elite Connectere ProMaxx.", true);
          }}
        />
      )}
      {chatSettingsOpen && (
        <ChatSettings settings={settings} onChange={updateSettings} onClose={() => { setChatSettingsOpen(false); const destination = chatSettingsReturnToMenuView; setChatSettingsReturnToMenuView(null); restoreMenuView(destination); }} />
      )}
      {firstMessageReviewOpen && (() => {
        const firstMessage = generated.find((row) =>
          row.id >= from && row.id <= to && !row.sent && !row.handedOff && !row.blocked
        ) ?? generated[0] ?? null;
        if (!firstMessage) return null;
        const website = firstMessage.website?.trim() ?? "";
        const websiteInfo = firstMessage.websiteInsights;
        const websiteStatus = websiteInfo?.status ?? (website ? "unavailable" : "no_website");
        return (
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="first-message-review-title"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setFirstMessageReviewOpen(false);
            }}
          >
            <section className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-background shadow-2xl sm:rounded-2xl">
              <header className="flex items-center justify-between gap-3 border-b border-line bg-brand px-4 py-3 text-white">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/75">Elite Connectere · Review mode</p>
                  <h2 id="first-message-review-title" className="mt-0.5 text-[17px] font-bold">First Email Campaign</h2>
                  <p className="text-[11px] text-white/80">Inspect the actual first personalised email. Nothing is sent from this screen.</p>
                </div>
                <button type="button" onClick={() => setFirstMessageReviewOpen(false)} aria-label="Close First Message Review" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/15">
                  <X className="size-5" />
                </button>
              </header>
              <div className="min-h-0 space-y-3 overflow-y-auto p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-bold text-ink">Recipient</h3>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">Not sent</span>
                </div>
                <div className="rounded-xl border border-line p-3">
                  <p className="text-[13px] font-semibold text-ink">{firstMessage.name || "Recipient"}</p>
                  <p className="mt-0.5 break-all font-mono text-[11.5px] text-ink-soft">{firstMessage.email}</p>
                  {firstMessage.company && <p className="mt-1 text-[11.5px] text-ink-soft">{firstMessage.company}</p>}
                </div>
                <div className="rounded-xl border border-line p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-bold text-ink">Website discovery</h3>
                    <span className={"rounded-full px-2 py-1 text-[10px] font-semibold " + (websiteStatus === "inspected" ? "bg-emerald-50 text-emerald-700" : "bg-soft text-ink-soft")}>
                      {websiteStatus === "inspected" ? "Inspected" : websiteStatus === "no_website" ? "No website" : "Unavailable"}
                    </span>
                  </div>
                  {website ? (
                    <a href={website} target="_blank" rel="noopener noreferrer" className="mt-1.5 block break-all text-[12px] font-semibold text-brand underline underline-offset-2">{website}</a>
                  ) : (
                    <p className="mt-1.5 text-[12px] text-ink-soft">No website URL is available for this recipient. The email preview remains available.</p>
                  )}
                  {websiteInfo?.businessName && <p className="mt-2 text-[12px] font-semibold text-ink">{websiteInfo.businessName}</p>}
                  {websiteInfo?.title && <p className="mt-1 text-[11.5px] text-ink-soft">{websiteInfo.title}</p>}
                  {websiteInfo?.description && <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">{websiteInfo.description}</p>}
                  {websiteInfo?.headings?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {websiteInfo.headings.slice(0, 6).map((heading, index) => <span key={index} className="rounded-full bg-soft px-2 py-1 text-[10px] text-ink-soft">{heading}</span>)}
                    </div>
                  ) : null}
                  {websiteInfo?.summary && <p className="mt-2 text-[11.5px] leading-relaxed text-ink">{websiteInfo.summary}</p>}
                  {websiteInfo?.reason && <p className="mt-2 text-[10.5px] text-ink-soft">{websiteInfo.reason}</p>}
                </div>
                <div className="rounded-xl border border-line p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-bold text-ink">Actual personalised email</h3>
                    <span className="rounded-full bg-brand-soft px-2 py-1 text-[10px] font-bold text-brand">Template {firstMessage.template}</span>
                  </div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-soft">Subject</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[13px] font-semibold text-ink">{firstMessage.subject || "(No subject)"}</p>
                  <div className="my-3 border-t border-line" />
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-soft">Message body</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-ink">{firstMessage.body || "(No message body)"}</p>
                </div>
                <p className="flex items-start gap-2 rounded-xl bg-soft p-3 text-[11px] leading-relaxed text-ink-soft">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
                  This is a read-only review of the generated message. Opening or closing it does not send, schedule, or approve the campaign.
                </p>
              </div>
              <footer className="border-t border-line p-3">
                <button type="button" onClick={() => setFirstMessageReviewOpen(false)} className="w-full rounded-full bg-brand px-4 py-2.5 text-[12.5px] font-semibold text-white">
                  Close review and return to Workspace
                </button>
              </footer>
            </section>
          </div>
        );
      })()}
      {rangeConfirmOpen && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-ink/50 p-4 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="campaign-range-confirm-title" aria-describedby="campaign-range-confirm-description">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-brand/25 bg-white shadow-xl animate-scale-in">
            <div className="border-b border-brand/15 bg-brand-soft px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="flex size-9 items-center justify-center rounded-xl bg-white text-brand">
                  <AlertTriangle className="size-5" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-brand">Campaign range check</p>
                  <h3 id="campaign-range-confirm-title" className="text-[15px] font-bold text-ink">This campaign will stop at your selected range</h3>
                </div>
              </div>
            </div>
            <div id="campaign-range-confirm-description" className="space-y-2 p-4">
              <p className="text-[12.5px] leading-relaxed text-ink-soft">
                Your list contains <strong className="text-ink">{generated.length.toLocaleString()} recipients</strong>, but the selected range ends at <strong className="text-ink">#{to.toLocaleString()}</strong>.
              </p>
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-semibold leading-relaxed text-red-800">
                Only recipients #{from.toLocaleString()}–#{to.toLocaleString()} will be included. The remaining {Math.max(0, generated.length - to).toLocaleString()} recipients will not be part of this run.
              </p>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => { setRangeConfirmOpen(false); rangeConfirmedRef.current = false; }} className="flex-1 rounded-xl border border-line px-3 py-2.5 text-[12.5px] font-semibold text-ink">Review range</button>
                <button type="button" onClick={() => { setRangeConfirmOpen(false); rangeConfirmedRef.current = true; void startCampaign(false); }} className="flex-1 rounded-xl bg-brand px-3 py-2.5 text-[12.5px] font-semibold text-primary-foreground">Continue</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {oneSecAsk && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/50 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl bg-background p-4 shadow-xl">
            <h3 className="text-[15px] font-bold text-ink">
              {delay >= 8 ? "8-second delay is the maximum available pace" : "Before you start this campaign"}
            </h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">
The default pace is <b className="text-ink">3 seconds</b> between send starts. Choose from 3–8 seconds; the Background Worker follows the same selected pace as the browser.
            </p>
            <p className="mt-1.5 text-[12px] text-ink">Current delay: <b>{delay}s</b></p>
            <a href="/learn-more#pacing-delay" target="_blank" rel="noreferrer" className="mt-1 inline-block text-[12px] font-semibold text-brand underline">
              Learn more: Email Sending Best Practices &amp; Risks
            </a>
            {delay < 3 && (
              <button
                onClick={() => {
setDelay(3);
                  delayRef.current = 3;
                  oneSecOkRef.current = true;
                  setOneSecAsk(false);
                  startCampaign(true);
                }}
                className="mt-3 w-full rounded-xl border border-brand px-3 py-2 text-[13px] font-semibold text-brand"
              >Use 3 seconds and start</button>
            )}
            <div className="mt-3 flex gap-2">
              <button onClick={() => setOneSecAsk(false)} className="flex-1 rounded-xl border border-line px-3 py-2 text-[13px] font-semibold text-ink">Cancel</button>
              <button
                onClick={() => {
                  oneSecOkRef.current = true;
                  setOneSecAsk(false);
                  startCampaign(true);
                }}
                className="flex-1 rounded-xl bg-brand px-3 py-2 text-[13px] font-semibold text-primary-foreground"
              >Continue</button>
            </div>
          </div>
        </div>
      )}
      <div className="fixed top-14 right-3 z-[55] flex flex-col items-end gap-1.5">
        {(engine === "sending" || engine === "paused") && !workerDriven && (
          <CampaignTimerChip
            active={engine === "sending"}
            remaining={Math.max(
              0,
              generated.filter((g) => !g.sent && !g.handedOff && !g.blocked && g.id >= from && g.id <= to).length,
            )}
            delaySeconds={delay}
            nextInSeconds={nextInSec}
            totalInRange={Math.max(0, to - from + 1)}
            sentInRun={generated.filter((g) => g.sent && g.id >= from && g.id <= to).length}
          />
        )}
        <PromoChip isFreeUser={Boolean(entitlements?.promoActive)} promoEndsAt={entitlements?.promoEndsAt} />
      </div>
      {signedIn && entitlements?.backgroundWorker && (workerStatus?.enabled || workerStatus?.activeCampaign) && (
        <button
          type="button"
          aria-label="Open Background Worker workspace"
          onClick={() => { setPanel("menu"); setMenuView("backgroundWorker"); void refreshWorkerStatus(); }}
          className="fixed bottom-24 left-3 z-[56] flex items-center gap-2 rounded-full border border-brand/30 bg-background/95 p-2 pr-3 shadow-[0_8px_28px_rgba(11,47,91,0.22)] backdrop-blur"
        >
          <span className="relative">
            <FeatureAvatar label="Background Worker" size={44} className="rounded-full" />
            <span className={`absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-background ${workerStatus?.activeCampaign?.status === "running" ? "bg-emerald-500" : workerStatus?.enabled ? "bg-brand" : "bg-amber-500"}`} />
          </span>
          <span className="text-left">
            <span className="block text-[11px] font-bold text-ink">Background Worker</span>
            <span className="block text-[9px] capitalize text-ink-soft">{workerStatus?.activeCampaign?.status ?? (workerStatus?.enabled ? "Online · waiting" : "Paused")}</span>
          </span>
        </button>
      )}
      <ErrorGuideHost />
      <DidYouKnowHost
        onAskRex={(tip) => {
          try {
            window.localStorage.setItem(`rex-new-chat:${uidRef.current ?? "session"}`, "1");
          } catch {}
          setRexResumeConversationId(null);
          setRexInitialPrompt(
            `I saw this “Did you know?” tip in my workspace:

${tip.title}
${tip.body}

Please explain this feature and help me with it. Keep this as a discussion first, and ask for my approval before making any consequential change or taking an external action.`
          );
          setAssistOpen(true);
        }}
      />
      <EliteTips mode={mode} active={accepted && signedIn && !chatOpen && !radarOpen && !oneSecAsk} />
      
            {assistantCelebrate && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center overflow-hidden bg-ink/40 px-6"
          onClick={() => setAssistantCelebrate(null)}
        >
          <div className="relative w-full max-w-[340px] animate-scale-in rounded-3xl border border-line bg-white p-6 text-center shadow-xl" onClick={(e) => e.stopPropagation()}>
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="size-7" />
            </span>
            <p className="mt-3 text-[18px] font-bold tracking-tight text-ink">CONGRATULATIONS!</p>
            <p className="mt-1 text-[13px] text-ink-soft">
              You have received workspace access from{" "}
              <strong className="text-ink">{assistantCelebrate.ownerEmail}</strong>.
            </p>
            <div className="mt-4 rounded-2xl bg-soft p-3 text-[12px] text-ink-soft">
              Connect up to{" "}
              <strong className="text-brand">{assistantCelebrate.maxGmails} Gmail profile(s)</strong>.
              Your connected accounts remain private to your login.
            </div>
            <button
              type="button"
              onClick={() => setAssistantCelebrate(null)}
              className="mt-4 w-full rounded-full bg-brand py-2.5 text-[13px] font-semibold text-white shadow"
            >
              Start Sending
            </button>
          </div>
        </div>
      )}

      {teamOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/30 sm:items-center">
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-line bg-white shadow-xl sm:rounded-2xl">
            <TeamPanel onClose={() => { setTeamOpen(false); const destination = teamReturnToMenuView; setTeamReturnToMenuView(null); restoreMenuView(destination); }} />
          </div>
        </div>
      )}

      
      {connectMethodOpen && !gmailLearnMoreOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 px-4 pb-6 sm:items-center sm:pb-0">
          <div className="flex max-h-[min(92dvh,640px)] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xl animate-scale-in">
            <div className="shrink-0 border-b border-line px-4 py-3">
              <p className="text-[15px] font-bold text-ink">Connect Gmail profile</p>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">
                Authorise a sending profile with Google. Campaign delivery runs in your active browser session and pauses safely if you close the tab or go offline, resuming from the last confirmed recipient when you return.
              </p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              <button
                type="button"
                disabled={gmailBusy}
                onClick={() => {
                  setConnectMethodOpen(false);
                  void connectGmail();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-3 text-[14px] font-semibold text-white disabled:opacity-50"
              >
                Connect with Google
              </button>

              <button
                type="button"
                onClick={() => setGmailLearnMoreOpen(true)}
                className="mt-2.5 w-full text-center text-[12.5px] font-semibold text-brand underline-offset-2 hover:underline"
              >
                Learn More — multi-account & safety rules
              </button>

              <div className="mt-3 rounded-xl border border-line bg-soft px-3 py-3">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 size-4 shrink-0 text-brand" />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-bold text-ink">Managing Multiple Gmail Profiles?</p>
                    <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
                      Google caps active browser sign-ins at 10 accounts. If Chrome blocks you or shows a "maximum accounts reached" error, open Learn More for the full guide — or use Incognito / clear browser Google sessions below.
                    </p>
                    <a
                      href="https://accounts.google.com/Logout"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 flex w-full items-center justify-center rounded-xl border border-brand/30 bg-white px-3 py-2.5 text-center text-[12.5px] font-semibold text-brand shadow-sm active:bg-brand-soft"
                    >
                      Clear Browser Google Sessions
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 border-t border-line px-4 py-2.5">
              <button
                type="button"
                onClick={() => setConnectMethodOpen(false)}
                className="w-full py-2 text-[12.5px] font-semibold text-ink-soft"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {gmailLearnMoreOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/50 px-3 pb-4 sm:items-center sm:pb-0">
          <div className="flex max-h-[min(94dvh,720px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl animate-scale-in">
            <div className="shrink-0 border-b border-line px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-brand">Elite Engine</p>
              <h3 className="text-[16px] font-bold leading-snug text-ink">Managing Multiple Gmail Profiles in Elite Engine</h3>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 text-[12.5px] leading-relaxed text-ink-soft">
              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink">How Elite Engine Works</h4>
                <p className="mt-1.5">
                  When you connect an account using <span className="font-semibold text-ink">Connect with Google</span>, Elite Connectere securely receives an OAuth authorization token. Once connected, your account stays active in your campaign pool — even if you sign out of Google in your browser later. Tokens are stored encrypted on our servers Campaign delivery runs in your active browser session and pauses safely if you close the tab or go offline, resuming from the last confirmed recipient when you return..
                </p>
                <p className="mt-2">
                  Choose your <span className="font-semibold text-ink">best, most trusted Gmail</span> for each connection. Connecting is not always easy to repeat if Google limits permissions, so prefer accounts you own and use regularly for legitimate outreach.
                </p>
              </section>

              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink">Google's 10-Account Limit Explained</h4>
                <p className="mt-1.5">
                  Google limits active signed-in accounts to about 10 per browser session. If Google blocks you from adding another profile:
                </p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                  <li>Open Google's Account Manager screen in the browser.</li>
                  <li>
                    Tap <span className="font-semibold text-ink">Remove from this device</span> on any account you are not currently linking. This only clears local browser sign-in cookies — it does <span className="font-semibold text-ink">not</span> delete your Gmail account or affect the account on your phone.
                  </li>
                  <li>Return to Elite Connectere and tap <span className="font-semibold text-ink">Connect with Google</span> to add your new profile.</li>
                </ol>
              </section>

              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink">Alternative Quick Fixes</h4>
                <ul className="mt-1.5 list-disc space-y-1.5 pl-4">
                  <li>
                    <span className="font-semibold text-ink">Incognito / Private window:</span> Open Elite Connectere inside an Incognito tab to bypass browser account limits without disturbing your active logins.
                  </li>
                  <li>
                    <span className="font-semibold text-ink">Direct session reset:</span> Use the button below to log out of all browser Google accounts and clear session locks, then connect again.
                  </li>
                </ul>
              </section>

              <section className="rounded-xl border border-brand/25 bg-brand-soft/40 px-3 py-2.5">
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink">If a Gmail disconnects on its own</h4>
                <p className="mt-1.5">
                  Any Gmail that is removed <span className="font-semibold text-ink">automatically without your confirmation</span> was flagged by Google (for example, a refused send). That is not a random app glitch.
                </p>
                <ul className="mt-2 list-disc space-y-1.5 pl-4">
                  <li>
                    <span className="font-semibold text-ink">1st flag in a calendar month:</span> the profile is disconnected, suspended from Elite Engine for <span className="font-semibold text-ink">5 days</span>, and monthly capacity is reduced.
                  </li>
                  <li>
                    <span className="font-semibold text-ink">2nd flag in the same month:</span> suspension extends to <span className="font-semibold text-ink">30 days</span> with a tighter capacity cap.
                  </li>
                  <li>
                    <span className="font-semibold text-ink">3rd flag in the same month:</span> the address is <span className="font-semibold text-ink">permanently blocked</span> from connecting on Elite Engine. Standard Mode remains available.
                  </li>
                </ul>
                <p className="mt-2">
                  Standard Mode (mailto) is not affected by these Engine suspensions. Always connect Gmail accounts you are allowed to use for outreach, keep pacing sensible, and avoid lists that produce high bounce or spam complaints.
                </p>
              </section>


              <section className="rounded-xl border border-line bg-soft px-3 py-2.5">
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink">Abuse & master-login bans</h4>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">
                  Scams, bank impersonation, phishing, and fake campaigns are not a soft warning — the master login can be banned. Full policy and Gmail suspension ladder live on the public Learn More page.
                </p>
                <a
                  href="/learn-more#abuse-policy"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-[12.5px] font-semibold text-brand underline"
                >
                  Open full Learn More (abuse policy)
                </a>
                <a
                  href="/learn-more#gmail-profiles"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block text-[12.5px] font-semibold text-brand underline"
                >
                  Gmail multi-account & flag rules
                </a>
              </section>

              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-ink">Before you disconnect a working profile</h4>
                <p className="mt-1.5">
                  Manually disconnecting a healthy Gmail is allowed, but reconnecting can be harder if Google shows permission or account-picker limits. Prefer keeping stable profiles in the pool and only remove accounts you no longer intend to use for campaigns.
                </p>
              </section>
            </div>

            <div className="shrink-0 space-y-2 border-t border-line px-4 py-3">
              <a
                href="https://accounts.google.com/Logout"
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center rounded-xl bg-brand px-3 py-2.5 text-center text-[13px] font-semibold text-white"
              >
                Log out of all browser Google accounts
              </a>
              <button
                type="button"
                onClick={() => setGmailLearnMoreOpen(false)}
                className="w-full rounded-xl border border-line py-2.5 text-[13px] font-semibold text-ink"
              >
                Back to Connect
              </button>
            </div>
          </div>
        </div>
      )}

      {adminOpen && (
        <AdminPanel isOwner={isCompany} userId={uid ?? "current"} onClose={() => setAdminOpen(false)} />
      )}

      {appealsOpen && <AppealsPanel onClose={() => { setAppealsOpen(false); const destination = appealsReturnToMenuView; setAppealsReturnToMenuView(null); restoreMenuView(destination); }} />}

      {rexPersonalDestinationId && (
        <RexPersonalDestinationPage
          id={rexPersonalDestinationId}
          onBack={() => setRexPersonalDestinationId(null)}
        />
      )}

      {rexStudioOpen && (
        <RexStudio
          uid={uidRef.current ?? "session"}
          {...(rexStudioInitialSection ? { initialSection: rexStudioInitialSection } : {})}
          onBack={() => { setRexStudioOpen(false); setRexStudioInitialSection(undefined); const destination = rexStudioReturnToMenuView; setRexStudioReturnToMenuView(null); restoreMenuView(destination); }}
          onOpenChat={(conversationId) => { setRexResumeConversationId(conversationId ?? null); setRexStudioOpen(false); setAssistOpen(true); }}
          onOpenTracker={() => { setRexStudioOpen(false); setFeatureStudioFilter({}); openFeatureStudio("tracker"); }}
        />
      )}

      {assistOpen && (
        <EliteAssist
          uid={uidRef.current ?? "session"}
          initialPrompt={rexInitialPrompt}
          onClose={() => { setAssistOpen(false); setRexInitialPrompt(""); }}
          onConfirmLogout={async () => {
            setAssistOpen(false);
            setPanel("none");
            setChatOpen(false);
            setActiveChat(null);
            toast.dismiss();
            await supabase.auth.signOut();
          }}
          resumeConversationId={rexResumeConversationId}
          onPrepareCampaign={prepareCurrentCampaignForRex}
          onScheduleCurrentCampaign={scheduleCurrentCampaign}
onExecuteCurrentCampaign={async () => {
            rangeConfirmedRef.current = true;
            const started = await startCampaign(true);
            if (started) openFeatureStudio("tracker");
            return started;
          }}
          onPauseCurrentCampaign={pauseCampaign}
          onStopCurrentCampaign={stopCampaign}
          onImportRecipients={importRecipientsIntoWorkspace}
          onValidateRecipients={validate}
          onUpdateWorkspaceSetting={async (settingKey, settingValue) => {
            const premiumAppearanceKeys = new Set<string>(AI_CUSTOMIZATION_SETTING_KEYS);
            if (premiumAppearanceKeys.has(settingKey) && !canCustomize) {
              const accessMessage = "This color-wheel/theme setting belongs to Appearance Studio, which is locked for this workspace plan. Upgrade or switch to an entitled workspace to apply it; Rex did not change the color.";
              askUpgrade(accessMessage);
              // Return a clear failure to Rex as well as showing the upgrade prompt.
              // Do not let the agent report a vague 'invalid setting' error.
              throw new Error(accessMessage);
            }
            if (settingKey === "twoWay") {
              if (!["true", "false"].includes(settingValue)) return false;
              updateTwoWayRotation(settingValue === "true");
              return true;
            }
            if (settingKey === "sendingPathMode") {
              if (settingValue !== "standard" && settingValue !== "elite") return false;
              if (settingValue === "elite" && entitlements && !entitlements.premium && !entitlements.trialActive && !entitlements.communityPromo) {
                askUpgrade("Your 5-day Elite Engine free trial has ended. Subscribe to keep using Elite Engine.");
                return false;
              }
              switchMode(settingValue);
              return true;
            }
            if (settingKey === "backgroundWorker.enabled") {
              if (!["true", "false"].includes(settingValue)) return false;
              const enabled = settingValue === "true";
              setWorkerBusy(true);
              try {
                await setBackgroundWorkerEnabled({ data: { enabled } });
                await refreshWorkerStatus();
                toast.success(enabled ? "Background Worker turned on." : "Background Worker turned off. Running cloud campaigns were safely paused.");
                return true;
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not update Background Worker.");
                return false;
              } finally {
                setWorkerBusy(false);
              }
            }
            if (settingKey === "walkthrough") {
              if (!["true", "false"].includes(settingValue)) return false;
              const turnOn = settingValue === "true";
              setTourEnabled(turnOn);
              setTipsOff(!turnOn);
              return true;
            }
            if (settingKey.startsWith("rex.")) {
              const rexField = settingKey.slice(4);
              const patch: Partial<import("@/features/assist/local-memory").RexConfig> = {};
              if (rexField === "displayName") patch.displayName = settingValue.slice(0, 24);
              else if (rexField === "personality") {
                if (!["balanced", "professional", "friendly", "direct"].includes(settingValue)) return false;
                patch.personality = settingValue as "balanced" | "professional" | "friendly" | "direct";
              } else if (["autonomousMode", "allowCampaignExecution", "preSendReview", "warnOnRisk"].includes(rexField)) {
                if (!["true", "false"].includes(settingValue)) return false;
                (patch as Record<string, unknown>)[rexField] = settingValue === "true";
              } else return false;
              const targetUid = uidRef.current ?? "session";
              try {
                const { getLocalRexConfig, saveLocalRexConfig } = await import("@/features/assist/local-memory");
                const currentRex = await getLocalRexConfig(targetUid);
                await saveLocalRexConfig(targetUid, { ...currentRex.config, ...patch });
                return true;
              } catch (error) {
                console.error("[Rex] Could not save local setting", error);
                return false;
              }
            }
            if (settingKey === "campaign.delay") {
              const sec = Number(settingValue);
              if (![3, 4, 5, 6, 7, 8].includes(sec)) return false;
              setDelay(sec);
              try { delayRef.current = sec; } catch {}
              return true;
            }
            const booleanKeys = new Set([
              "activityRecording","tracker","planner","smartFill","smartFillMemory","sounds","sendingSound","vibration",
              "chatSounds","chatEnterToSend","chatLinkPreview","nightModeLight","showCampaignTimer",
            ]);
            if (settingKey.startsWith("notifications.")) {
              const notificationKey = settingKey.slice("notifications.".length) as NotificationKind;
              if (!NOTIFICATION_KINDS.some(([key]) => key === notificationKey) || !["true","false"].includes(settingValue)) return false;
              updateSettings({ notifications: { ...settings.notifications, [notificationKey]: settingValue === "true" } });
              return true;
            }
            let parsed: unknown = settingValue;
            const normalizeNamedColor = (raw: string): string => {
              const value = raw.trim().toLowerCase();
              const colors: Record<string, string> = {
                blue: "#0000FF", navy: "#000080", skyblue: "#87CEEB", "sky blue": "#87CEEB",
                red: "#FF0000", green: "#008000", lime: "#00FF00", yellow: "#FFFF00",
                purple: "#800080", violet: "#EE82EE", pink: "#FFC0CB", orange: "#FFA500",
                black: "#000000", white: "#FFFFFF", gray: "#808080", grey: "#808080",
                teal: "#008080", cyan: "#00FFFF", aqua: "#00FFFF", indigo: "#4B0082",
                gold: "#FFD700", coral: "#FF7F50", brown: "#A52A2A",
              };
              return colors[value] ?? raw.trim();
            };
            if (["accent","inkColor","surfaceColor","lineColor"].includes(settingKey)) {
              const normalizedColor = normalizeNamedColor(settingValue);
              if (["default","reset","none","null"].includes(normalizedColor.toLowerCase())) {
                parsed = null;
              } else if (/^#[0-9a-f]{6}$/i.test(normalizedColor)) {
                const hex = normalizedColor.slice(1);
                const rgb = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
                const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min;
                let hue = 0;
                if (delta) {
                  if (max === rgb[0]!) hue = ((rgb[1]! - rgb[2]!) / delta) % 6;
                  else if (max === rgb[1]!) hue = (rgb[2]! - rgb[0]!) / delta + 2;
                  else hue = (rgb[0]! - rgb[1]!) / delta + 4;
                  hue *= 60;
                  if (hue < 0) hue += 360;
                }
                const light = (max + min) / 2;
                const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * light - 1));
                parsed = { h: Math.round(hue), s: Math.round(saturation * 100), l: Math.round(light * 100) };
              } else return false;
            } else if (booleanKeys.has(settingKey)) {
              if (!["true","false"].includes(settingValue)) return false;
              parsed = settingValue === "true";
            } else if (["uiDensity","textDensity","radius","shadow","nightModeIntensity","weight"].includes(settingKey)) {
              const numeric = Number(settingValue);
              const ranges: Record<string, [number, number]> = {
                uiDensity: [0.5, 1.5], textDensity: [0.5, 1.5], radius: [0, 2], shadow: [0, 4], nightModeIntensity: [1, 5], weight: [0, 2],
              };
              const range = ranges[settingKey];
              if (!range || !Number.isFinite(numeric) || numeric < range[0] || numeric > range[1]) return false;
              parsed = numeric;
            } else {
              const enums: Record<string, string[]> = {
                sendingMode: ["both","elite","standard","group","all"],
                notificationSound: ["note","bell","popcorn"],
                sendingSoundVariant: ["air-swish","air-swish-long","air-swish-soft","soft-sweep","pass-by"],
                alarmRingtone: ["note","bell","popcorn"],
                nightModeAnimation: ["electric","aurora","plasma","comet","circuit"],
                nightModeColor: ["rainbow","aurora","ocean","sunset"],
                nightModeSpeed: ["slow","medium","fast"],
                font: ["outfit","manrope","grotesk","lora","mono"],
                shapeMode: ["rectangle","mixed","glass-pill"],
              };
              if (settingKey === "nightModeCustomColor") {
                if (!/^#[0-9a-f]{6}$/i.test(settingValue)) return false;
              } else if (!enums[settingKey]?.includes(settingValue)) return false;
            }
            const patch = {} as Partial<AppSettings>;
            (patch as unknown as Record<string, unknown>)[settingKey] = parsed;
            updateSettings(patch);
            return true;
          }}
          onRunWorkspaceUtility={(action, count) => {
            if (action === "export_campaign_csv") { if (generated.length === 0) return false; exportCsv(); return true; }
            if (action === "clear_cache") { return false; }
            if (action === "clear_notifications") { setNotes([]); toast.success("Notifications cleared"); return true; }
            if (action === "send_risky_to_standard") { if (counts.risky === 0) return false; sendRiskyViaStandard(); return true; }
            if (action === "reset_workspace_draft") { if (engine === "sending") return false; resetWorkspace(); return true; }
            if (action === "remove_first_validated") {
              const amount = Number(count);
              if (!validated || !Number.isInteger(amount) || amount < 1 || amount > recipients.length) return false;
              if (engine === "sending") {
                toast.error("The campaign is still sending. Pause it first, then ask Rex to remove contacts. No contacts were changed.");
                return false;
              }
              // The Rex approval card is the explicit owner confirmation. This handler
              // is reached only after the user taps its Approve & Execute button.
              const removed = recipients.slice(0, amount);
              const keep = recipients.slice(amount);
              archiveToVault(removed);
              const sent = new Set(generated.filter((row) => row.sent).map((row) => row.email.trim().toLowerCase()));
              const nextGenerated = buildGenerated(keep).map((row) => ({ ...row, sent: sent.has(row.email.trim().toLowerCase()) }));
              const nextRaw = keep.map((row) => row.email).join("\n");
              setRecipients(keep);
              setRaw(nextRaw);
              rexImportRawRef.current = nextRaw;
              setValidated(keep.length > 0);
              setGenerated(nextGenerated);
              generatedRef.current = nextGenerated;
              setFrom(1);
              setTo(keep.length);
              toast.success(`Removed ${amount.toLocaleString()} contacts. ${keep.length.toLocaleString()} remain in the updated validated list.`);
              return true;
            }
            return false;
          }}
          onManageSmartFill={(action, name) => {
            const existingIndex = smartFillHistory.findIndex(item => item.name.trim().toLowerCase() === name.trim().toLowerCase());
            if (action === "save_current_recipients") {
              if (!settings.smartFill || !recipients.length || existingIndex >= 0 || smartFillHistory.length >= 3) return false;
              const saved = { name: name.trim(), count: recipients.length, emails: recipients.map(recipient => recipient.email).join("\n"), savedAt: Date.now() };
              setSmartFillHistory(current => {
                const index = current.findIndex(item => item.name.trim().toLowerCase() === name.trim().toLowerCase());
                if (index >= 0) return current.map((item, itemIndex) => itemIndex === index ? saved : item);
                return [saved, ...current].slice(0, 3);
              });
              openFeatureStudio("smartFill");
              return true;
            }
            if (existingIndex < 0) return false;
            if (action === "load_saved_list") {
              const saved = smartFillHistory[existingIndex];
              if (!saved?.emails?.trim()) return false;
              const csv = "email\n" + saved.emails.split(/\r?\n/).filter(Boolean).join("\n");
              return importRecipientsIntoWorkspace(csv, "Smart Fill list " + saved.name);
            }
            if (action === "delete_saved_list") {
              setSmartFillHistory(current => current.filter(item => item.name.trim().toLowerCase() !== name.trim().toLowerCase()));
              openFeatureStudio("smartFill");
              return true;
            }
            const saved = smartFillHistory[existingIndex];
            if (!saved) return false;
            const csv = "email\r\n" + saved.emails.split(/\r?\n/).filter(Boolean).map(email => '"' + email.replace(/"/g, '""') + '"').join("\r\n");
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "smart-fill-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".csv";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            openFeatureStudio("smartFill");
            return true;
          }}
          onCreatePlannerItem={(kind, title, body) => {
            if (!settings.planner) return false;
            setPlanner(current => [{ kind, title, body }, ...current]);
            openFeatureStudio("planner");
            setPanel("none");
            return true;
          }}
          onApplyCampaignTemplate={(slot, subject, body) => {
            // Keep Rex open while updating the selected template in the
            // workspace state. The user can review or revise it in chat.
            const clean = (t: string) => t.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
            subject = clean(subject).replace(/\s*\n\s*/g, " ");
            body = clean(body);
            if (slot === "A") setTplA((current) => ({ ...current, subject, body }));
            else setTplB((current) => ({ ...current, subject, body }));
            setEditing(true);
          }}
          onReadActiveWorkspace={(areas) => {
            const snapshot: any = {};
            if (areas.includes("campaign_summary")) {
              snapshot.campaignSummary = {
                mode,
                engineStatus: engine,
                validated,
                totalRecipients: recipients.length,
                generatedRecipients: generated.length,
                sentCount,
                remaining: Math.max(0, generated.length - sentCount),
                selectedRange: { from, to },
                quarantinedCount: quarantineVault.length,
              };
            }
            if (areas.includes("recipients")) {
              snapshot.recipients = recipients.slice(0, 50).map(({ email, name, company, website, status, reason }) => ({ email, name, company, website: website ?? "", status, reason }));
              snapshot.recipientsTruncated = recipients.length > 50;
            }
            if (areas.includes("drafts")) {
              snapshot.templates = {
                templateA: { subject: tplA.subject.slice(0, 200), body: tplA.body.slice(0, 2_000) },
                templateB: { subject: tplB.subject.slice(0, 200), body: tplB.body.slice(0, 2_000) },
                templateC: { subject: tplC.subject.slice(0, 200), body: tplC.body.slice(0, 2_000) },
                templateD: { subject: tplD.subject.slice(0, 200), body: tplD.body.slice(0, 2_000) },
                templateE: { subject: tplE.subject.slice(0, 200), body: tplE.body.slice(0, 2_000) },
                activeTemplateCount: templateCount,
                rotationEnabled: twoWay,
              };
              snapshot.generatedMessages = generated.slice(0, 8).map(({ email, name, company, website, template, subject, body, sent }) => ({ email, name, company, website: website ?? "", template, subject: subject.slice(0, 200), body: body.slice(0, 1_000), sent }));
              snapshot.generatedMessagesTruncated = generated.length > 8;
            }
            if (areas.includes("sending_capacity")) {
              snapshot.sendingCapacity = {
                canSendElite,
                profiles: profiles.slice(0, 10).map((profile: any, index: number) => ({
                  label: "Gmail profile " + (index + 1),
                  status: statusOf(profile),
                  used: Number(profile?.used ?? 0),
                  limit: Number(profile?.limit ?? profile?.dailyLimit ?? 0),
                  remaining: Math.max(0, Number(profile?.limit ?? 0) - Number(profile?.used ?? 0)),
                  exhausted: Boolean(profile?.exhausted),
                })),
              };
            }
            if (areas.includes("campaign_runs")) {
              snapshot.campaignRuns = campaignRuns.slice(0, 20);
            }
            if (areas.includes("activity")) { snapshot.recentActivity = notes.slice(0, 20).map(note => note.slice(0, 300)); snapshot.recentActivityTruncated = notes.length > 20; }
            if (areas.includes("planner")) { snapshot.planner = planner.slice(0, 50); snapshot.plannerTruncated = planner.length > 50; }
            if (areas.includes("smart_fill_history")) snapshot.smartFillHistory = smartFillHistory.map(item => ({ name: item.name, count: item.count, savedAt: item.savedAt }));
            return snapshot;
          }}
          account={{
            mode,
            engineStatus: engine,
            timeZone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC",
            currentLocalTime: new Date().toLocaleString("en-GB", { dateStyle: "full", timeStyle: "long" }),
            sendInFlight: sendLockRef.current,
            plan: entitlements?.plan ?? "free",
            promoActive: Boolean(entitlements?.promoActive),
            communityPromo: Boolean(entitlements?.communityPromo),
            promoEndsAt: entitlements?.promoEndsAt ?? "",
            ...(entitlements?.allowance != null ? { allowance: entitlements.allowance, allowanceUsed: entitlements.used } : {}),
            connectedGmails: profiles.length,
            currentGmailSenderEmail: current?.email ?? "",
            currentGmailSenderFirstName,
            profileLimit: entitlements?.profileLimit ?? 5,
            delaySeconds: delay,
            recipients: generated.length,
            sent: sentCount,
            quarantined: quarantineVault.length,
            remaining: Math.max(0, generated.length - sentCount),
            gmailProfiles: profiles.map((pr: any) => `${pr?.email ?? "gmail"} · ${statusOf(pr)} · sent ${pr?.used ?? 0}/${pr?.limit ?? "?"}`),
            recentActivity: notes.slice(0, 12),
            campaignContext: JSON.stringify({
              workspaceOwner: "current signed-in user only",
              mode,
              engineStatus: engine,
              validated,
              totalRecipients: recipients.length,
              recipients: recipients.slice(0, 100).map(({ email, name, company, website, websiteInsights, status, reason }) => ({ email, name, company, website: website ?? "", websiteInsights: websiteInsights ?? null, status, reason })),
              templateA: { subject: tplA.subject, body: tplA.body },
              templateB: { subject: tplB.subject, body: tplB.body },
              templateC: { subject: tplC.subject, body: tplC.body },
              templateD: { subject: tplD.subject, body: tplD.body },
              templateE: { subject: tplE.subject, body: tplE.body },
              activeTemplateCount: templateCount,
              rotationEnabled: twoWay,
              generatedCount: generated.length,
              generatedMessages: generated.slice(0, 100).map(({ email, name, company, website, websiteInsights, template, subject, body, sent }) => ({ email, name, company, website: website ?? "", websiteInsights: websiteInsights ?? null, template, subject, body, sent })),
              campaignSentCount: sentCount,
              localWorkspaceRunCache: campaignRuns.slice(0, 5).map(run => ({ id: run.id, status: run.status, startedAt: run.startedAt, sentCount: run.sentCount, skippedCount: run.skippedCount, failedCount: run.failedCount })),
              quarantinedCount: quarantineVault.length,
              truncated: recipients.length > 100 || generated.length > 100,
            }),
            walkthrough: tipsOff ? "off" : "on",
            isCompanyAdmin: companyAdminAccess,
          }}
          
          onGo={handleRexNavigation}
          searchResources={applicationSearchExtras}
          mailboxContext={mailboxRexContext}
        />
      )}

      {radarOpen && (
        <EliteRadarHub
          initialTab={radarTab}
          onClose={() => setRadarOpen(false)}
          sentCount={sentCount}
          totalCount={generated.length}
          pacingSeconds={delay}
          quarantineVault={quarantineVault}
          onClearVault={() => {
            if (window.confirm("Clear all leads from the Recipient Quarantine?")) {
              setQuarantineVault([]);
              toast.info("Recipient Quarantine cleared");
            }
          }}
          onLoadVaultToStandard={() => {
            if (quarantineVault.length === 0) return;
            switchMode("standard");
            setRecipients(quarantineVault);
            const nextGen = buildGenerated(quarantineVault);
            setGenerated(nextGen);
            generatedRef.current = nextGen;
            setValidated(true);
            writeValidatedMarker(uid, quarantineVault.length);
            setFrom(1);
            setTo(quarantineVault.length);
            setTab("risky");
            setCleanupHandled(true);
            toast.success(`Loaded ${quarantineVault.length} leads into Standard Mode`);
          }}
          onApplyTemplate={(tpl) => {
            setTplA(tpl);
            toast.success("Applied to Template A");
          }}
          activeProfileEmail={profiles.find((p) => p.id === activeProfileId)?.email ?? ""}
          isSending={engine === "sending"}
        />
      )}
      {rexEligible && rexReturnAvailable && !assistOpen && !rexStudioOpen && (
        <DraggableRexReturnButton
          onClick={() => {
            const lastId = (() => { try { return window.localStorage.getItem("rex-last-conversation:" + (uidRef.current ?? "")); } catch { return null; } })();
            setRexResumeConversationId(lastId);
            setRexReturnAvailable(false);
            setRexPersonalDestinationId(null);
            setFeatureStudio(null);
            setRadarOpen(false);
            setVaultOpen(false);
            setPanel("none");
            setStudioOpen(false);
            setAssistOpen(true);
          }}
        />
      )}

      <section className="mx-auto mt-8 mb-5 max-w-xl px-4" aria-label="Learn More guide">
        <button
          type="button"
          onClick={() => navigate({ to: "/learn-more" })}
          className="flex w-full items-center gap-3 rounded-2xl border border-brand/20 bg-gradient-to-r from-white via-brand-soft/40 to-white p-4 text-left shadow-sm transition hover:border-brand/40 active:scale-[0.99]"
        >
          <FeatureAvatar label="Learn More — Complete App Guide" size={52} className="rounded-2xl" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold text-ink">Learn More</span>
            <span className="mt-0.5 block text-[12px] leading-snug text-ink-soft">Explore the app guide, campaign steps, Gmail guidance and help.</span>
          </span>
          <span className="shrink-0 rounded-full bg-brand px-3 py-1.5 text-[11px] font-semibold text-white">Open guide</span>
        </button>
      </section>

      <InstallPrompt />

      <footer className="mx-auto max-w-xl border-t border-line px-4 py-3.5 text-center">
        <p className="text-[12px] text-ink-soft">
          Elite Connectere · AI Workspace Agent Rex
        </p>
        <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[12px] font-medium text-ink">
          <a
            href="https://eliteconnectere.site"
            className="inline-flex items-center gap-1"
            aria-label="Elite Connectere website"
          >
            <Globe className="size-3.5 text-brand" /> Website
          </a>
          <a
            href="https://www.youtube.com/@Elite Connectere"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1"
            aria-label="Elite Connectere on YouTube"
          >
            <Youtube className="size-3.5 text-brand" /> YouTube
          </a>
          <a
            href="https://www.facebook.com/Elite Connectere"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1"
            aria-label="Elite Connectere on Facebook"
          >
            <Facebook className="size-3.5 text-brand" /> Facebook
          </a>
          <a
            href="https://t.me/Elite Connectere"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1"
            aria-label="Elite Connectere on Telegram"
          >
            <Send className="size-3.5 text-brand" /> Telegram
          </a>
        </p>
        <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11.5px] font-medium text-ink">
          <Link to="/learn-more">How it works & Rex AI</Link>
          <span className="text-ink-soft">·</span>
          <Link to="/privacy">Privacy</Link>
          <span className="text-ink-soft">·</span>
          <Link to="/terms">Terms</Link>
          <span className="text-ink-soft">·</span>
          <Link to="/support">Support</Link>
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-3 py-1 text-[11.5px] font-medium text-brand">
          <ShieldCheck className="size-3.5" /> Your workspace is protected · Rex AI is disclosed in Privacy
        </p>
        <p className="mt-2 text-[11px] text-ink-soft">
          Created by The Bloodline&#128175;
        </p>
        <p className="mt-1 text-[13px] font-semibold text-brand">
          Version 9.6
        </p>
      </footer>
    </div>
  );
}
