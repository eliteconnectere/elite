/** Application configuration — separate from the campaign workspace snapshot. */

const SETTINGS_KEY = "ec.settings.v1";

export const NOTIFICATION_KINDS = [
  ["gmailExhausted", "Gmail profile exhausted"],
  ["gmailUnavailable", "No usable Gmail profile"],
  ["gmailDisconnected", "Gmail profile disconnected"],
  ["gmailAuth", "Gmail authorization needs attention"],
  ["campaignStarted", "Campaign started"],
  ["campaignCompleted", "Campaign completed"],
  ["campaignPaused", "Campaign paused or stopped"],
  ["campaignIssue", "Campaign sending issue"],
  ["campaignScheduled", "Campaign scheduled or rescheduled"],
  ["backgroundWorker", "Background Worker turned on or off"],
  ["validation", "Validation completed"],
  ["rotation", "Active sending profile rotated"],
  ["subscription", "Trial & subscription status"],
  ["chatMessage", "New private message"],
  ["chatRequest", "New connection request"],
  ["chatAccepted", "Connection request accepted"],
  ["professionalInboxIncoming", "Professional Inbox — new incoming email"],
  ["professionalInboxReplySent", "Professional Inbox — reply sent"],
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number][0];

export type HSL = { h: number; s: number; l: number };
export const FONT_CHOICES = {
  outfit: '"Outfit", ui-sans-serif, system-ui, sans-serif',
  manrope: '"Manrope", ui-sans-serif, system-ui, sans-serif',
  grotesk: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
  lora: '"Lora", Georgia, serif',
  mono: '"Roboto Mono", ui-monospace, monospace',
} as const;
export type FontChoice = keyof typeof FONT_CHOICES;

export type AppSettings = {
  notifications: Record<NotificationKind, boolean>;
  smartFill: boolean;
  smartFillMemory: boolean;
  sendingMode: "both" | "elite" | "standard" | "group" | "all";
  groupVisibility: "bcc" | "cc";
  activityRecording: boolean;
  tracker: boolean;
  planner: boolean;
  uiDensity: number;
  textDensity: number;
  accent: HSL | null;
  inkColor: HSL | null;
  surfaceColor: HSL | null;
  lineColor: HSL | null;
  radius: number;
  shapeMode: "rectangle" | "mixed" | "glass-pill";
  shadow: number;
  font: FontChoice;
  weight: number;
  profileImage: string | null;
  /** Notification sounds on/off. */
  sounds: boolean;
  /** The one-shot tone used for notification alerts. */
  notificationSound: "note" | "bell" | "popcorn";
  /** Sound played after each confirmed email send. */
  sendingSound: boolean;
  /** Selected sending swish profile. */
  sendingSoundVariant: "air-swish" | "air-swish-long" | "air-swish-soft" | "soft-sweep" | "pass-by";
  /** Ringtone used when a scheduled alarm fires. */
  alarmRingtone: "note" | "bell" | "popcorn";
  /** Haptic feedback where the browser/device supports it. */
  vibration: boolean;
  /** Chat-only: message/request sounds. */
  chatSounds: boolean;
  /** Chat-only: Enter sends on keyboards (Shift+Enter for new line). */
  chatEnterToSend: boolean;
  /** Chat-only: links in messages are tappable. */
  chatLinkPreview: boolean;
  /** Decorative edge lighting for night workspace ambience. */
  nightModeLight: boolean;
  nightModeColor: "rainbow" | "aurora" | "ocean" | "sunset";
  nightModeAnimation: "electric" | "aurora" | "plasma" | "comet" | "circuit";
  /** Optional accent selected from the Night Mode color wheel. */
  nightModeCustomColor: string;
  nightModeSpeed: "slow" | "medium" | "fast";
  nightModeIntensity: number;
  /** Inbox Cleanup uses only already-connected Gmail profiles; it never initiates OAuth. */
  inboxCleanup: {
    enabled: boolean;
    profileIds: string[];
    dailyStart: number;
    dailyIncrease: number;
    dailyMaximum: number;
    activeDays: number[];
    startHour: number;
    endHour: number;
  };
  /** Show live campaign countdown chip next to Promo while sending. */
  showCampaignTimer: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  notifications: Object.fromEntries(NOTIFICATION_KINDS.map(([k]) => [k, true])) as Record<
    NotificationKind,
    boolean
  >,
  smartFill: true,
  smartFillMemory: true,
  sendingMode: "both",
  groupVisibility: "bcc",
  activityRecording: true,
  tracker: true,
  planner: true,
  uiDensity: 1,
  textDensity: 1,
  accent: null,
  inkColor: null,
  surfaceColor: null,
  lineColor: null,
  radius: 1,
  shapeMode: "mixed",
  shadow: 0,
  font: "outfit",
  weight: 0,
  profileImage: null,
  sounds: true,
  notificationSound: "note",
  sendingSound: true,
  sendingSoundVariant: "air-swish-long",
  alarmRingtone: "note",
  vibration: true,
  chatSounds: true,
  chatEnterToSend: true,
  chatLinkPreview: true,
  nightModeLight: false,
  nightModeColor: "rainbow",
  nightModeAnimation: "electric",
  nightModeCustomColor: "#ff4d6d",
  nightModeSpeed: "medium",
  nightModeIntensity: 2,
  inboxCleanup: {
    enabled: false,
    profileIds: [],
    dailyStart: 3,
    dailyIncrease: 2,
    dailyMaximum: 25,
    activeDays: [1, 2, 3, 4, 5],
    startHour: 9,
    endHour: 17,
  },
  showCampaignTimer: true,
};

/** Preferences are stored per Master Login account so they never leak between users. */
const keyFor = (uid: string) => `${SETTINGS_KEY}:${uid}`;

export function loadSettings(uid: string | null): AppSettings {
  if (typeof window === "undefined" || !uid) return DEFAULT_SETTINGS;
  try {
    let raw = window.localStorage.getItem(keyFor(uid));
    if (!raw) {
      // One-time migration of the old device-wide value to the first account that signs in.
      raw = window.localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        window.localStorage.setItem(keyFor(uid), raw);
        window.localStorage.removeItem(SETTINGS_KEY);
      }
    }
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      notifications: { ...DEFAULT_SETTINGS.notifications, ...(parsed.notifications ?? {}) },
      inboxCleanup: {
        ...DEFAULT_SETTINGS.inboxCleanup,
        ...(parsed.inboxCleanup ?? {}),
        profileIds: Array.isArray(parsed.inboxCleanup?.profileIds) ? parsed.inboxCleanup.profileIds : [],
        activeDays: Array.isArray(parsed.inboxCleanup?.activeDays) ? parsed.inboxCleanup.activeDays : DEFAULT_SETTINGS.inboxCleanup.activeDays,
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings, uid: string | null) {
  if (typeof window === "undefined" || !uid) return;
  try {
    window.localStorage.setItem(keyFor(uid), JSON.stringify(settings));
  } catch {
    /* storage unavailable — the session still works in memory */
  }
}

export const hsl = (c: HSL) => `hsl(${c.h} ${c.s}% ${c.l}%)`;

const RADII = ["sm", "md", "lg", "xl", "2xl", "3xl"] as const;
const RADII_REM = [0.25, 0.375, 0.5, 0.75, 1, 1.5];

/**
 * Interface Customization is Plan 3 / company-only. `allowed` comes from the
 * server entitlement; without it every customization is removed so the
 * default Elite Connectere look is always restored.
 */
export function applyAppearance(settings: AppSettings, allowed: boolean) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const set = (k: string, v: string | null) =>
    v == null ? root.style.removeProperty(k) : root.style.setProperty(k, v);
  const on = allowed;
  set("--ui-scale", String(on ? settings.uiDensity : 1));
  set("--text-scale", String(on ? settings.textDensity : 1));
  const a = on ? settings.accent : null;
  set("--brand", a ? hsl(a) : null);
  set("--brand-soft", a ? `hsl(${a.h} ${Math.min(a.s, 60)}% 96%)` : null);
  const ink = on ? settings.inkColor : null;
  set("--ink", ink ? hsl(ink) : null);
  set("--ink-soft", ink ? `hsl(${ink.h} ${Math.round(ink.s * 0.45)}% ${Math.min(ink.l + 22, 70)}%)` : null);
  const surf = on ? settings.surfaceColor : null;
  set("--soft", surf ? hsl(surf) : null);
  const line = on ? settings.lineColor : null;
  set("--line", line ? hsl(line) : null);
  RADII.forEach((r, i) =>
    set(`--radius-${r}`, on && settings.radius !== 1 ? `${RADII_REM[i]! * settings.radius}rem` : null),
  );
  set(
    "--shadow-sm",
    on && settings.shadow > 0
      ? `0 ${settings.shadow}px ${settings.shadow * 3}px rgb(0 0 0 / ${0.04 + settings.shadow * 0.012})`
      : null,
  );
  root.classList.toggle("ec-shadowed", on && settings.shadow > 0);
  document.body.style.fontFamily = on && settings.font !== "outfit" ? FONT_CHOICES[settings.font] : "";
  set("--ec-weight-shift", on && settings.weight ? String(settings.weight) : null);
  root.classList.toggle("ec-bold", on && settings.weight > 0);
}

/**
 * Complete setting surface available to Rex's natural-language workspace agent.
 * Keys are derived from the real app preference model plus connected workspace
 * controls; navigation-only / OS-permission / destructive controls are handled
 * by the registered navigation/action destinations instead of fake setting writes.
 */
export const AI_SETTING_KEYS = [
  ...Object.keys(DEFAULT_SETTINGS).filter((key) => key !== "profileImage" && key !== "notifications"),
  ...NOTIFICATION_KINDS.map(([key]) => "notifications." + key),
  "twoWay", "sendingPathMode", "walkthrough", "campaign.delay",
  "rex.displayName", "rex.personality", "rex.autonomousMode",
  "rex.allowCampaignExecution", "rex.preSendReview", "rex.warnOnRisk",
] as const;

/** Settings that require the paid customization entitlement. Keep server and UI enforcement on this shared registry. */
export const AI_CUSTOMIZATION_SETTING_KEYS = [
  "uiDensity", "textDensity", "accent", "inkColor", "surfaceColor", "lineColor",
  "radius", "shapeMode", "shadow", "font", "weight",
  "nightModeLight", "nightModeColor", "nightModeAnimation", "nightModeCustomColor",
  "nightModeSpeed", "nightModeIntensity",
] as const;

export function buildAISettingsCatalog(): string {
  return [
    "All directly editable registered settings (use update_workspace_setting with setting_key and value):",
    "App preferences: notifications.* event toggles; smartFill and smartFillMemory; sendingMode (both/standard/elite/group/all); groupVisibility (bcc/cc, BCC default); activityRecording; tracker; planner; uiDensity; textDensity; accent (highlight), inkColor (text), surfaceColor (background), lineColor (border), and nightModeCustomColor (edge glow), using normalized #RRGGBB or 'default'); radius; shapeMode; shadow; font; weight; sounds; notificationSound; sendingSound; sendingSoundVariant; alarmRingtone; vibration; chatSounds; chatEnterToSend; chatLinkPreview; nightModeLight (Night Mode Light edge-glow ON/OFF switch, not a global dark-theme switch); nightModeColor; nightModeAnimation; nightModeCustomColor; nightModeSpeed; nightModeIntensity; showCampaignTimer.",
    "Workspace controls: twoWay (true/false); sendingPathMode (standard/elite, subject to plan); walkthrough (true/false); campaign.delay (3–8 seconds, accepted values 3,4,5,6,7,8).",
    "CC/BCC Group Sending is a separate third Gmail API mode, not a replacement for Standard Mode or Elite Engine. BCC is the privacy default; CC exposes recipients to one another. Each Gmail API message uses exactly one connected Gmail profile and no more than 500 total To/CC/BCC recipients.",
    "Group and Elite Engine share one persistent campaign ID, confirmed recipient ledger, Gmail-profile 24-hour reservations, and account allowance. Count each delivered recipient once, not each API message. A confirmed sent recipient is never sent again when switching modes. An uncertain Gmail outcome must be held for review, never retried automatically.",
    "Rex preferences: rex.displayName; rex.personality (balanced/professional/friendly/direct); rex.autonomousMode, rex.allowCampaignExecution, rex.preSendReview, rex.warnOnRisk (true/false).",
    "THEME / COLOR-WHEEL INTENT: The app-wide Theme Customization Studio color wheel changes the actual registered appearance settings: accent = highlight/brand color; inkColor = text; surfaceColor = background/surface; lineColor = border. This is distinct from Night Mode Light, which is only decorative edge glow. If the user says 'theme customization', 'theme color', 'color wheel', or 'change the interface/theme color' without specifying which appearance component, ask one brief clarification before acting; do not guess between the app-wide theme wheel and Night Mode Light edge color. If the component is specified but the desired color is missing, ask for the color. If both are clear (for example, 'set the accent/highlight color to blue'), map to the exact registered key, normalize the named color to #RRGGBB, and call update_workspace_setting immediately. Never emit invented keys such as themeColor/interfaceColor. Do not respond with a generic explanation instead of a clear requested action.",
    "NIGHT MODE DISAMBIGUATION: 'Turn Night Mode Light/edge glow on or off' maps immediately to nightModeLight=true/false. 'Open Night Mode Light Studio' is navigation to night-mode. Night Mode Light is not a global dark theme and must never be described as the app-wide color wheel. For edge-light color/animation/speed/intensity, use the matching nightMode* setting or open night-mode when the user asks to visit the Studio. Color settings accept six-digit hex or 'default' to reset. Number settings must respect their registered ranges. For settings that are not directly editable (profile image upload, OS notification permission, billing, protected/destructive controls), use the real registered destination or explain the actual limitation; never fake a setting write.",
    ...AI_SETTING_KEYS.map((key) => "- " + key),
  ].join("\n");
}
