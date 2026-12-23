/**
 * The Bloodline community promo — December 2026.
 * Promotional privileges are temporary and expire 15 days after account registration.
 */
export const COMMUNITY_PROMO = {
  year: 2026,
  month: 12, // December
  maxGmailProfiles: 25,
  chatDrainMinutes: 40,
  chatRefillFactor: 0.35,
  endsLabel: "15 days from your account registration date",
  headline: "15 DAYS DECEMBER BLOODLINE PROMO 💯",
  subheading:
    "December 2026 · 15-Day Registration Privilege · A festive welcome from The Bloodline 💯.",
  privilegeTitle: "YOUR 15-DAY DECEMBER PRIVILEGE",
  privilegeLead: "COMPLIMENTARY WORKSPACE ACCESS + UP TO 25 GMAIL CONNECTIONS FOR 15 DAYS",
  welcomeTitle: "WELCOME TO ELITE CONNECTERE",
  welcomeBody: [
    "Welcome to Elite Connectere! We’re delighted to have you here.",
    "We built this platform with a clear vision: to make professional outreach more organised, efficient, intelligent, and less stressful.",
    "Whether you’re managing multiple Gmail accounts, organising recipient lists, preparing campaigns, or building meaningful connections, Elite Connectere brings powerful outreach capabilities into one carefully engineered workspace.",
    "Our goal is simple: give you the tools, flexibility, and control to focus on what matters while the platform handles the complexity behind your workflow.",
  ],
  giftTitle: "A SPECIAL GIFT FROM THE BLOODLINE 💯",
  giftIntro:
    "Throughout December, The Bloodline is welcoming you with 15 days of complimentary access to the full non-admin workspace, starting on your original account registration date. During this period, you can use every available Elite Engine sending-delay option (including 3 seconds, 4 seconds, and all other listed intervals), and freely adjust the Gmail sending batch size using the available size choices (for example, 350 or 400). You can also use Rex, Private Chat, campaign creation and execution, and connect up to 25 Gmail accounts. Night Mode and interface ambience/customisation remain subscription features. These extra privileges end automatically when your 15-day promotional period expires.",
  giftItems: [
    {
      icon: "🧠",
      title: "Rex AI Assistant",
      body: "Use Rex to ask questions, understand your workspace, organise your thinking, prepare campaigns, and get help with supported tasks.",
    },
    {
      icon: "📧",
      title: "Up to 25 Gmail Connections",
      body: "Connect and manage up to 25 Gmail accounts under your Elite Connectere login, then prepare and execute approved campaigns through Elite Engine.",
    },
  ],
  promiseTitle: "OUR PROMISE TO YOU",
  promiseBody: [
    "We believe powerful tools should come with clarity, transparency, and respect for the people using them.",
    "Your workspace should remain yours. Your information should remain under your control, and you should always understand the privileges available to your account.",
    "This December experience is our way of welcoming creators, campaign operators, and outreach professionals into the Elite Connectere ecosystem.",
  ],
  afterTitle: "WHAT HAPPENS AFTER YOUR 15 DAYS?",
  afterBody: [
    "Your complimentary privilege lasts 15 days from the date you registered your Elite Connectere account.",
    "When your 15 days expire, regular subscription requirements and applicable plan benefits take effect.",
    "If you choose to become a paid member, your access will continue according to your selected subscription.",
    "Your existing workspace data remains intact. The end of the promotional period does not mean losing your saved information.",
  ],
  closingTitle: "A FINAL WORD FROM THE BLOODLINE 💯",
  closingBody: [
    "We didn’t build Elite Connectere simply to give you another tool to use. We built it to give you a better way to work, organise your outreach, and grow your connections.",
    "Take your time, explore the workspace, discover its capabilities, and make the most of your 15-day December privilege.",
    "We’re glad to have you with us.",
    "Welcome to Elite Connectere. Welcome to a better way of working.",
  ],
  signOff: "— The Bloodline 💯",
  // Short bullets kept for any compact surfaces
  notes: [
    "Use every available sending-delay option and freely choose the Gmail sending batch size from the available settings, alongside the full non-admin workspace and up to 25 Gmail connections, for 15 days from registration.",
    "Night Mode and interface ambience/customisation remain subscription features. All other non-admin workspace features, including every listed sending delay and adjustable Gmail batch size, are included only during the 15-day December Bloodline privilege.",
    "Your workspace data remains intact after the 15-day privilege expires.",
  ],
} as const;

/** Calendar-month fallback boundary (registration-based entitlements supply the actual expiry). */
function communityPromoEndsAt(): string {
  return new Date(Date.UTC(COMMUNITY_PROMO.year, COMMUNITY_PROMO.month, 1)).toISOString();
}

/** Whole days left until promo ends (0 on last day). */
export function communityPromoDaysLeft(now = new Date()): number {
  const end = new Date(communityPromoEndsAt()).getTime();
  const ms = end - now.getTime();
  if (ms <= 0) return 0;
  return Math.max(0, Math.ceil(ms / 86_400_000));
}
