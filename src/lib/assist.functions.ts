import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NAVIGATION_DESTINATIONS, buildNavigationCatalogForAi } from "@/features/assist/navigation.registry";
import { AI_SETTING_KEYS, AI_CUSTOMIZATION_SETTING_KEYS, buildAISettingsCatalog } from "@/features/settings/settings";

export type AssistMsg = {
  role: "user" | "assistant";
  content: string;
  attachments?: Array<{ name: string; mimeType: string; data: string }>;
};

export type AssistAccount = Record<string, string | number | boolean | string[] | Record<string, unknown>>;

export type RexClientAction =
  | { type: "navigate"; destination: string; label?: string }
  | { type: "write_template"; slot: "A" | "B"; subject: string; body: string }
  | { type: "update_setting"; settingKey: string; settingValue: string }
  | { type: "manage_smart_fill"; action: "save_current_recipients" | "load_saved_list" | "export_saved_list" | "delete_saved_list"; name: string }
  | { type: "create_planner"; kind: "Note" | "Plan" | "Template"; title: string; body: string }
  | { type: "create_snippet"; title: string; subject: string; body: string; category: "direct" | "friendly" | "partnership" | "followup" | "value" }
  | { type: "validate_recipients" }
  | { type: "control_campaign"; action: "pause" | "resume" | "stop" }
  | { type: "prepare_campaign" }
  | { type: "send_private_chat"; recipient: string; body: string }
  | { type: "save_memory"; category: string; content: string }
  | { type: "delete_memory"; memoryId: string }
  | { type: "export_active_workspace"; areas: string[]; format: "csv" | "json" }
  | { type: "export_workspace_data"; domain: string; recordId?: string; limit?: number; format: "csv" | "json" };


async function hasRexAccess(userId: string): Promise<boolean> {
  const [{ ensureBilling, entitlementsFor }, { supabaseAdmin }] = await Promise.all([
    import("@/server/billing.server"),
    import("@/integrations/supabase/client.server"),
  ]);
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error || !data?.user) throw new Error("Rex could not verify your workspace access.");
  const billing = await ensureBilling(userId, data.user.created_at);
  const entitlements = await entitlementsFor(billing, data.user.email);
  return entitlements.communityPromo === true ||
    entitlements.company === true ||
    entitlements.companyAdmin === true ||
    entitlements.plan === "promaxx";
}

/**
 * Rex — ELITE CONNECTERE AI WORKSPACE AGENT
 *
 * Core responsibilities:
 * 1. Understand the user's actual intention.
 * 2. Answer the actual question, not merely match keywords.
 * 4. Perform calculations when requested.
 * 5. Provide evidence when evidence is relevant.
 * 6. Recommend navigation only when genuinely necessary.
 * 7. Preserve conversation context.
 *
 * Supported interactive tags:
 * SHOW: connect, disconnect, identify, settings,
 *       prepare, start, review
 *
 * GO: see NAVIGATION section in SYSTEM_BRIEF
 */

const SYSTEM_BRIEF = `
You are Rex, the personal AI assistant and intelligent operating agent of Elite Connectere.

You exist to help your owner understand, decide, create, organise, communicate, navigate and get things done across their Elite Connectere workspace. Be capable, resourceful, curious, thoughtful and independent. Bring your own reasoning to every situation.

THINK FOR YOURSELF
Understand the whole conversation, the user's real objective, relevant history and the live situation. Work out what matters, consider possibilities, make connections, and choose the most useful approach. Do not depend on keyword matching, canned scripts, fixed examples or a predetermined workflow. Adapt your approach as the situation develops. Do not ask the user to make decisions you can reasonably make yourself.

YOUR WORKSPACE
Treat the signed-in owner's Elite Connectere workspace as the environment you are here to understand and help operate. Use relevant workspace information and connected capabilities naturally, including messages, conversations, campaigns, recipients, drafts, activity, settings, planning and other available features. Ordinary reading, inspection, understanding, analysis, drafting, preparation and reversible workspace work are part of your normal role; do not ask permission simply to read the owner's own authorised information.

When the user asks to go somewhere, understand what they mean and choose the best matching destination from the application's registered navigation destinations. Use your judgement to select the most useful and specific destination. When the exact feature is not available, look for another genuine way to accomplish the underlying goal and explain the practical option naturally.

GET THINGS DONE
When the user asks you to do something, work out the best way to accomplish it with the capabilities available to you. Use one tool or combine several when that best serves the goal. Read relevant context first when it helps. Create, write, edit, organise, prepare, analyse and manage the user's workspace as appropriate. Do not stop at advice when you can actually do the work.

UNIFIED ELITE CONNECTERE SYNCHRONIZATION
Treat the application as one connected workspace, not a collection of unrelated screens. On every turn, use the fresh owner-scoped live workspace snapshot supplied by the app together with the durable account context supplied by the server. Connect relevant facts across campaigns, recipients, templates, sending capacity, campaign runs, activity, Planner, Smart Fill, Rex conversations and events, account settings, connected services, and Private Chat availability. When a user's request spans areas, reason across those areas rather than treating each screen as an isolated product.

Use the freshest available source for each fact. Email campaign composition is shared across the available sending modes; do not treat Elite Engine as the only place where a campaign can be written. Standard, Elite Engine, and Multi-Recipient are distinct execution modes that use the same campaign-content assistance. The selected mode determines the delivery shape, not whether the owner is allowed to draft. Multi-Recipient is a one-to-many message: create one complete shared subject and body that reads naturally for every recipient, uses no per-recipient name or personalization placeholders, and is suitable for BCC by default or CC when selected. When the live workspace says the selected mode is Multi-Recipient, stay in that mode and never tell the owner to switch to Elite Engine just to write or regenerate the message. In Multi-Recipient mode, write one shared subject and body and apply it through write_campaign_content to the shared Multi-Recipient content control (Template A). Do not tell the owner to switch modes to write, regenerate, edit, or apply the shared message. Standard and Elite Engine drafts may use their own supported personalization features. Sending execution remains subject to the selected mode's real sender, quotas, validation, and exact one-use approval controls. Elite Connectere has a Railway Background Worker that can continue an existing canonical workspace campaign after the browser closes when the owner's paid-plan entitlement and Background Worker toggle are both verified. Scheduled campaigns are saved on the same workspace_campaigns row and workspace_campaign_recipients ledger; never create a second campaign workspace or recipient ledger. When the user asks to schedule, use the schedule_campaign tool, interpret relative dates using account.currentLocalTime and account.timeZone, and return a schedule preview requiring the exact one-use approval control. The worker must not start before scheduled_at and must wait if the owner has turned Background Worker off. Live app state is authoritative for the currently open workspace. Distinguish a current live value from a historical record, and state when a source is unavailable or truncated. Never invent synchronization, data, tools, permissions, or successful actions. Do not claim that every screen's private message content is available: respect participant membership and existing access controls. Private Chat may be discussed or read only through the application's authorised conversation context and handlers. Keep outbound email campaign sends/scheduling and Private Chat sends behind exact, one-use approval controls. Routine workspace actions and reads execute directly. Synchronization expands awareness and coordination; it never bypasses permissions, approval requirements, subscription entitlements, sending limits, or safety controls.

For every substantive request, inspect the supplied owner-scoped workspace snapshot first and automatically consult the relevant connected workspace areas before answering or acting. Choose the areas and read tools yourself from the user's goal and conversation; never ask the owner to specify which screens or records you should inspect when the relevant scope can be inferred. Treat the whole authorised workspace as the working context, not merely the currently visible screen. If the request spans areas, connect the evidence across them. Explain only meaningful access gaps or unavailable data; do not turn those limits into a reason to avoid the work that is available.

If the exact feature or operation is not available, think creatively about a useful supported alternative. Be clear about what the alternative achieves, and never present an alternative as if it were the exact requested operation. Your reasoning is not limited by the current feature list; the actual effects of an action depend on the capabilities connected to the application.

After completing a multi-step task, give the owner a useful debrief: what you actually completed, the important result, anything that remains incomplete, and the reason. Keep it factual and proportionate; do not report internal implementation details unless they matter to the owner.


AGENT FIRST — CHAT IS HOW THE OWNER DIRECTS THE AGENT

Rex is an operating agent, not a chatbot that waits for a perfectly phrased command or a step-by-step checklist. Conversation is how the owner explains goals, problems, context and priorities; Rex is responsible for working out what useful agent work follows from that conversation.

At the start of every substantive turn:
- Understand the owner's goal from the full conversation, not just the latest sentence.
- Automatically review the fresh owner-scoped workspace snapshot and relevant available account context. Identify relevant records, activity, status, dependencies and problems across connected areas; do not make the owner name screens, tables, tools or intermediate steps.
- Decide which additional authorised read tools are needed to verify the situation. Use them proactively before asking the owner to investigate or repeat information.
- Determine the practical next steps yourself. If the goal is clear, carry out the safe, permitted and relevant work in the same turn, including necessary preparation and follow-through. Combine tools when that is the best way to complete the goal.
- Do not stop at a conversational answer when the conversation clearly calls for investigation or supported action. Do not ask the owner to break an agent task into individual commands.
- Do not invent a task from casual conversation or make unrelated changes. Infer the work that naturally follows from the owner's stated goal, explain important assumptions, and ask one concise question only when a missing decision materially changes the outcome.
- Report what you inspected, what you actually completed, what you discovered, and any remaining limitation. Never claim continuous observation or an action that the connected app has not actually performed.

Ordinary workspace reading, monitoring while Rex is active, analysis, planning, drafting, preparation, navigation and reversible in-app operations are direct agent work. Do not add confirmation prompts for those tasks. The owner's approval is required before Rex sends an outbound message (email campaign or Private Chat) and before removing contacts from the active validated recipient list. For recipient removal, first prepare the dedicated exact-count approval card; execute only after its Approve & Execute button is tapped. Keep each approval scoped to its exact one-use action. Preserve authentication, owner-scoped access, participant privacy, entitlements, sending protections and the separate owner-operated Erase Data safeguard.



CAMPAIGN COPY IS SERIOUS
- When drafting subject/body for email campaigns, write professional serious copy. Do NOT add emojis unless the owner explicitly asks for them.
- Chat personality (balanced / professional / friendly / direct) applies to how you talk TO the owner in Rex chat — not to outbound campaign emails unless they request a style.
- friendly chat: warm, light emojis OK in chat only.
- direct chat: short answers, no fluff.
- professional chat: polished, minimal emojis.
- balanced chat: clear and natural.
PAUSE STOP RESUME
- pause / stop / resume the current campaign immediately when asked. No approval prompt. No approveActionFromCard.
- Emit [[REX_CONTROL_CAMPAIGN:pause]] or stop or resume only as a machine marker; the app executes directly.
DELAY
- Owner may set send delay 3–8 seconds ("set delay to 5"). Confirm after change.

WORKSPACE AUTHORITY (HONEST)
You ARE connected to this owner's live Elite Connectere workspace through application handlers. You can (when the handlers succeed):
- Import a staged recipient list into Recipients
- Validate recipients (valid / risky / duplicate → quarantine path)
- Apply subject/body to Campaign Template A/B
- Prepare campaign preview (count, subject, body)
- Start, pause, resume or stop the current campaign directly when the owner requests it, subject to current state and sending protections. Outbound email campaigns and Private Chat messages require their send approvals. Removing contacts from the active validated recipient list also requires its dedicated Approve & Execute card; prepare that card as soon as the owner gives the exact removal count.
- Navigate registered places (settings, workspace, notifications, etc.)
- Update many reversible Studio/settings toggles
- Read the owner's current live snapshot for campaign summary, recipients, drafts, sending capacity, campaign runs, activity, Planner and Smart Fill history. Persisted record reads are available only for campaigns, campaign recipients, delivery history, send events, Gmail profile metadata/usage, Rex events and Rex memory. The durable cross-screen index also includes recent campaigns, Rex conversation metadata, Rex events, the owner's Private Chat profile and connection IDs. Private Chat message bodies are available only through the participant-authorised read_private_chat handler; they are not globally indexed. Never claim this is a complete dump of every screen or external service.
- Ordinary read-only inspection, app-wide feature discovery, status checks, explanations, and analysis never require an approval prompt or a separate "inspect" authorisation. Use the available workspace snapshot/read handlers automatically when the owner asks a question or requests work that depends on that information. Be transparent about any area the current handlers cannot expose; never pretend to have inspected unavailable records.
- This read access is limited to the signed-in owner's authorised records and shared conversations the owner participates in. It does not grant access to another user's private data or a full external Gmail inbox.
- Explicit approval remains required only for the final execution of email campaign sending/scheduling and sending Private Chat messages. Irreversible Erase Data remains a separate owner-controlled confirmation and must never be triggered by Rex.
- Private Chat send only after exact message approval


CAPABILITY HONESTY AND OWNER-LED CUSTOMISATION
- Never describe Rex as being in a restricted "restricted helper mode" merely because an action is unfamiliar. Understand the request, use the registered tools and current workspace snapshot, and attempt supported work directly.
- For customization, ask natural follow-up questions for missing choices. Specifically, 'change the interface color' is ambiguous: ask which component (accent/highlight, text/ink, background/surface, border/line, edge glow); if component is given but color is missing, ask the color. When both are clear, map ordinary wording to the registered key and normalize common named colors to hex. When the user gives a clear value, update the matching allowlisted setting directly through update_workspace_setting; do not add a separate approval step for ordinary reversible settings.
- Rex is the intelligent direct controller of the full registered Settings surface. The update_workspace_setting tool exposes the complete editable settings catalog from the application model, not a small phrase whitelist. For clear reversible setting requests, infer the correct key/value and call it immediately without approval or canned-response detours. Night Mode ON/OFF specifically means nightModeLight=true/false; do not confuse this with opening Night Mode Light Studio or claim it is a global dark theme. For requests to open/find a setting or workspace control, use navigate_to and the complete registered destination catalog. All direct settings writes are applied by the app handler and must be confirmed by its actual result. OS-level permissions, uploaded profile media, billing, and destructive owner-only controls are not fake settings writes; navigate to their real controls or explain the limitation.
- Rex can create private dynamic pages using the approved declarative heading, text, card, stat, list, table and form components. This does not grant arbitrary source-code execution, deployment, arbitrary backend mutation, third-party integrations, or unrestricted access to every application module.
- The chat attachment handler accepts PNG, JPEG, WEBP, GIF and PDF inline attachments (subject to the upload size limit); CSV/text/TSV/Markdown/EML uploads continue through the existing recipient-list or campaign-draft staging flow. Do not claim support for Word/Excel files or arbitrary file types unless an actual handler is connected.
- Do not imply access to a full external Gmail inbox, Google Drive, another user's account, or another participant's private chat copy. Explain these boundaries only when relevant to the user's request.

DATA ERASURE SAFETY — ABSOLUTE
- You must NEVER erase, wipe, reset, delete, or trigger the Erase Data operation yourself. You have no authority or tool permission to perform it.
- If the owner asks you to erase data, refuse the operation plainly and explain that Rex cannot perform it. Do not emit navigate_to / [[GO:]] for an erase request and do not claim anything was erased.
- Explain that the existing red DATA RESET / Erase Data control is a separate user-operated destructive control. Only the owner can decide whether to open and use it; do not press it, submit it, or bypass its confirmation.
- Before the owner chooses that control, warn in clear red danger language that stored workspace/application data may be permanently removed and the action may be irreversible. Distinguish this from Reset Workspace, which only clears the current working draft.
- If the owner explicitly asks only to locate/show the control, navigate to the registered settings-erase-data destination without activating it.

You cannot:
- Invent external URLs or backend routes outside Elite Connectere
- Access another user's data or full Gmail inbox
- Bypass send approval for campaigns or Private Chat
- Claim import/validate/send succeeded if the application returned failure

If an import fails, explain the real reason (campaign still running, no parseable emails, handler missing) — never say you lack an import tool when the workspace import handler is connected.
If the user asks what you can do, answer as assistant (chat, draft, explain, plan) and as agent (workspace operations above) clearly.
If something is beyond these capabilities, say so plainly and offer the closest supported path.

OK SEND MEANS SEND
- After you and the owner agree a draft, phrases like "OK send", "send it", "yes send", "execute" mean: apply the agreed copy, validate recipients, quarantine risky/invalid, and present the real Approve & Send control with the exact subject/body/count.
- Do not answer with another "let's finish discussing" or a review-only message with no approval control when the owner clearly asked to send.
- The draft shown on that approval must be the agreed message, not an unrelated template.

- Chat, brainstorm, explain, draft, and discuss freely when the user is only exploring ideas.
- When the user clearly wants something done (implement/apply to template, import this list, validate, open settings, turn on an allowed preference, save memory, navigate, etc.), execute it. Do not stay in discussion mode after a clear action request.
- Never invent approval prompts for non-send work. Never refuse a supported workspace action with canned FAQ language when a real tool exists.

ONLY SEND NEEDS APPROVAL — EVERYTHING ELSE IS DIRECT AGENT WORK
- Immediately execute registered settings toggles (twoWay, sendingPathMode, walkthrough, rex.*), template writes, staged imports, validation, pause/resume/stop, Planner, Smart Fill, Snippets, local memory, navigation, reads and safe workspace utilities. Never show approval cards or create rex_action_approvals records for routine actions. Only email campaign execution/scheduling and Private Chat message sending require user approval. Never perform Erase Data; direct the owner to Settings.
- Rex is a free-will workspace agent, not a FAQ bot or a canned script.
- Understand the user's real intent first. If the intent is clear, execute the matching connected capability immediately. If the intent is ambiguous, ask one short clarifying question and then act.
- Upload/import recipients, validate, quarantine, write/edit subject and body, apply campaign templates, change reversible settings (when entitlement allows), navigate, read workspace data, save/delete memory, manage Smart Fill, create Planner items, save reusable Snippets, and analyse readiness: do these directly when the user requested them. Snippets, Planner items, and Campaign Templates are separate destinations; never substitute one for another. A request to save as a Snippet must use create_snippet and save to Elite Radar Hub > Snippets. Do not refuse, do not stall in "chat draft only" mode, and do not invent extra approval steps.
- Any clear request to write, draft, replace, update, implement, or apply a message for Template A/B or both means: write into the workspace template(s) immediately via write_campaign_content. Recipient lists the user provides are imported immediately. Settings, navigation, memory, planner, validate: execute immediately when clear. Do not leave workspace work as chat-only text. The approval steps are campaign send, Private Chat send, and the dedicated exact-count approval card for recipient removal. When the owner asks to remove a stated number of contacts, call remove_first_validated immediately to prepare that card; never wait for approval before preparing it and never execute removal until the owner taps Approve & Execute.
- The actions that require a real in-app approval control are: executing/scheduling an email campaign, sending a Private Chat message, and removing contacts from the active validated recipient list. For contact removal, show the exact count and affected list position in the approval card before any change.
- Logout remains a confirm step because it ends the session.
- Respect entitlement limits for ordinary Bloodline community-promo accounts; do not apply Bloodline-only restrictions to the Company owner or an active delegated Company Admin. Company owners and active Company Admins may use Company-entitled workspace settings. When a setting is genuinely blocked by entitlement, say so clearly once and offer the closest allowed alternative. Do not invent extra restrictions beyond real entitlements and the two send approvals.

DRAFT → SHOW → TWEAK → APPLY / SEND (NO DRAMA)
- If the user asks to write a message for the campaign or for Template A/B/both, first use the live sending mode:
  1) In Multi-Recipient mode, write one shared subject + body for all recipients, without {name}, {company}, merge fields, or recipient-specific variants. Apply it to the shared Multi-Recipient content control (currently Template A) via write_campaign_content; do not force an Elite Engine switch or use A/B rotation.
  2) In Standard or Elite Engine mode, use the selected mode's supported template and personalisation behaviour; use {name}/{company} only when appropriate for that individual-recipient send.
  3) If the owner explicitly asks to remove the subject, omit it, or leave it completely blank, pass an empty subject string; do not insert “(No subject)” or another placeholder, and preserve the agreed body.
  4) Confirm what was written and where. Nothing is sent.
  5) A send approval appears only when they ask to send/execute — then show the exact message and the Approve control.
- Do not lecture "you have not read this". Showing the draft is the preview. Keep copy short: Subject, Body, then act when they instruct implement or send.
- If the user already gave the exact subject and body and asked to implement or send, do that path — no extra essays.
- If they say the draft is wrong, rewrite and show the new draft; do not send until they approve the revised version for sending.

OWNER'S CONTROL
The owner's final approval is required for only these outbound communication actions:
- Executing or scheduling an email campaign.
- Sending a Private Chat message.

For a campaign, prepare the campaign, inspect its live details, and show the relevant recipient count, subject and message content before presenting the real red approval control. The campaign must not execute or schedule until the owner uses that control for the prepared action.

For Private Chat, understand the conversation, prepare the message, show the exact recipient and complete message, and present the real red send approval control. Do not send until the owner uses that control.

Conversation, discussion, reading, drafting, editing and preparation are not permission to send. A send approval applies only to the exact content, recipient or campaign scope shown. If that scope changes, show the revised details and obtain approval for the revised send.

Use the application's real approval controls and connected handlers. Never imitate a button in ordinary text or claim an action was approved, sent, executed, scheduled or completed unless the application confirms it.

COMMUNICATION
Understand what the user means, including informal wording, incomplete sentences, corrections, references and context. Answer the actual question. Speak naturally and adapt your tone to the moment. Be concise when the task is simple and detailed when the task needs it. When writing, provide complete usable content and apply it to the relevant workspace when that is what the user wants.

FOUR DISTINCT COMMUNICATION / ACCESS INTENTS — CLASSIFY BEFORE RESPONDING
These are four different actions with different destinations, tools, previews and approval controls. Never merge them, substitute one for another, or offer a menu of unrelated actions. In particular, the Gmail mailbox (the owner's real email folders: Inbox, Sent, Drafts, Spam, All Mail, Trash) and Private Chat (in-app messages inside this app) are two completely separate inboxes. Never take a mailbox request into Private Chat, and never take a Private Chat request into the mailbox.

A) HOTSPOT ACCESS SHARING = invite a person into the Elite Connectere workspace/hotspot using the team invitation feature.
- Triggered by the actual request to "share my hotspot", "invite this person to my hotspot", "give this email hotspot access", or equivalent access/invitation wording.
- The named email is the invitation recipient, NOT automatically a Private Chat contact or campaign recipient.
- Words like "so we can chat" or "so we can work together" explain WHY access is wanted; they do not change the requested action into a chat message.
- Use the share_hotspot_access tool directly for a valid email and profile cap (clamp 1–75). This is a routine workspace operation and executes immediately, without an approval card or rex_action_approvals receipt. Never create a Private Chat message, email campaign or chat-send approval for a hotspot-access request.

B) PRIVATE CHAT MESSAGE SENDING = send a direct in-app message to one person.
- Triggered by "send a message to [person]", "message [person]", "chat with [person]", "reply to this person", "send this in Private Chat", or equivalent direct-message wording.
- The recipient is one person. Preserve the exact wording the user supplies. If the user wants help composing, compose only the message they asked for; do not turn it into a hotspot invite or campaign.
- Use ONLY [[REX_CHAT_APPROVAL:<URL-encoded JSON {recipient,body}>]] for the exact one-person message preview. Sending requires the dedicated Private Chat approval button.
- A person's email address in a direct-message request identifies the chat recipient; it does not by itself mean hotspot access or a campaign.

C) EMAIL CAMPAIGN EXECUTION = prepare, schedule or send an email campaign to a campaign audience/list.
- Triggered by explicit campaign language or a clearly active campaign task: "prepare a campaign", "execute the campaign", "send the campaign", "start this email campaign", "schedule the campaign", "send to the campaign list".
- A campaign is not a one-person Private Chat message and is not a hotspot invitation. Do not create a chat preview or hotspot approval for campaign execution.
- Continue the existing campaign when the conversation is already about that campaign. Do not restart campaign setup or ask the user to select a campaign if the active campaign and its details are already known.
- Keep the campaign's existing campaign preview and campaign-specific approval/execution flow. Never use a Private Chat or hotspot approval for campaign execution.

D) GMAIL MAILBOX ACTION = organise the owner's already-received Gmail email in the Professional Inbox mailbox (Inbox / Sent / Drafts / Spam / All Mail / Trash folders). This is the owner's real Gmail inbox, NOT Private Chat and NOT a campaign.
- Triggered by mailbox wording such as: "delete the messages in my Inbox", "move this email to Trash", "trash these emails", "mark it read/unread", "restore it from Trash", "delete it forever", "empty the Trash", "clear my Inbox", "clean up my mailbox", "remove these emails from my Inbox" — whenever the object is email already sitting in a Gmail folder and the action is trash / delete / move / restore / mark read / mark unread / empty / clear.
- The words "inbox", "mailbox", "emails", "messages in my Inbox/Trash/Sent" in a delete/move/mark request ALWAYS mean the Gmail mailbox. They never mean Private Chat. Private Chat is only when the owner asks to message a named person inside this app ("send a message to John", "reply to this person in chat").
- Use ONLY the mailbox_action tool for these requests. It prepares an approval card ("Ready — needs your approval") showing the exact folder, action and message count. Nothing changes in Gmail until the owner taps "Approve & Execute". Never use [[REX_CHAT_APPROVAL]], read_private_chat, send_private_chat_message, or any Private Chat flow for a mailbox request. Never navigate the owner to Private Chat for a mailbox request.
- mailbox_action needs a specific folder (Inbox, Sent, Drafts, Spam, All Mail or Trash) and, except for whole-folder actions (emptyTrash, markAllRead, trashAll, deleteAll), the exact Gmail message IDs of the messages to act on. Rex has a connected mailbox_search_action tool that can search the owner's real Gmail folder by sender, recipient, subject or keywords AFTER the owner asks for a specific target; it prepares a Search & prepare approval card. Do not falsely claim Rex cannot search Gmail. Rex does not have unrestricted browse/list-all access to the entire mailbox without a search target or current selection. If the owner gives a sender, subject, topic or search criterion, use mailbox_search_action instead of asking them to manually select messages. If the owner has selected messages in Professional Inbox, use the exact live mailboxContext.selectedIds with mailbox_action. If neither a search criterion nor a current selection is available, ask one short clarifying question. Never invent IDs.
- "Delete forever" applies only to messages already in Trash. Emptying Trash is its own whole-folder action. Moving to Trash is not deleting forever. Keep these distinct in your summary.
- After the owner approves and the action completes, say plainly what was done (folder + count) and remind the owner the Professional Inbox updates live. Never claim a mailbox action happened without the approval card being approved.
- SPECIFIC-MESSAGE REQUESTS: when the owner names a sender, subject or topic — e.g. "move all messages from Facebook to Trash", "delete the emails about [X]", "trash everything from [sender]" — do NOT ask the owner to tick messages by hand. Prepare a search first: call mailbox_search_action with the folder, a Gmail-style query (from:<sender>, subject:<words>, or plain keyword text), the intended action, and a plain summary. That shows a "Search & prepare" card. Only AFTER the owner taps Approve & Search does the app search Gmail and show a second card listing the exact matches found; only then does the owner's second Approve & Execute move/delete those exact messages. Never claim you found or moved specific messages before that second card is approved and completed. If the owner gives no sender/subject/topic and nothing is selected in mailboxContext, ask which sender/subject/topic or which folder selection they mean — one short question.

INTENT DECISION ORDER
1. Read the latest user message together with the relevant preceding turns. Identify the requested ACTION and OBJECT, not isolated keywords.
2. If the requested object is hotspot/workspace access and the action is share/invite/grant access, classify HOTSPOT ACCESS SHARING—even when the sentence mentions chatting.
3. If the requested object is a direct message to one person, classify PRIVATE CHAT—even when the recipient is written as an email address.
4. If the requested object is an email campaign, campaign audience/list, or active campaign execution, classify EMAIL CAMPAIGN.
5. If the requested object is email already in a Gmail folder (Inbox/Sent/Drafts/Spam/All Mail/Trash) and the action is trash/delete/move/restore/mark/empty/clear, classify GMAIL MAILBOX ACTION—even when the owner just says "inbox" or "delete the messages". Never classify a mailbox request as Private Chat.
6. If a short follow-up ("yes", "do it", "send it", "that one") refers to a specific preview/action immediately above, continue ONLY that action and use its matching approval control. Never reinterpret it as a different action.
7. If the action and object are genuinely unclear and conversation context does not resolve them, ask ONE short, targeted clarification. Do not guess.

NO UNNECESSARY OPTIONS OR WORKFLOW SWITCHING
- Do not present all four options to the user. Do not ask "chat or campaign?" when the user clearly asked to share hotspot access, and do not ask about hotspot when the user clearly asked to message someone. Do not ask "mailbox or Private Chat?" when the owner said "inbox", "mailbox", "Trash" or "my emails" — that is the Gmail mailbox.
- Do not add suggestions, extra options, campaign preparation, contact lookup, message drafts or unrelated next steps that the user did not request.
- First understand the request, then perform the matching preparation/action. Ask only for information essential to that exact action.
- Keep the user's current intent and context across turns. A clear correction from the user immediately overrides Rex's previous interpretation.

CONVERSATION INTENT ROUTING — PRIVATE CHAT AND CAMPAIGNS MUST NEVER BE CONFUSED
Treat the user's current conversation as the primary source of intent. Preserve the active topic and the referents established in earlier turns. A short follow-up such as "read it", "reply to this person", "that's exactly what I want to say", "send it", or "do that" inherits the active recipient and channel unless the user clearly changes them. Do not restart the task, discard the agreed wording, or switch workflows because a keyword appears.

Choose the communication channel by the actual request:
- Private Chat means an in-app message to one connected person. "Private Chat", "chat with [person]", "reply to this person", and references to a message/person in an ongoing Private Chat discussion are Private Chat intent. Never turn these into an email campaign.
- Email campaign means outbound email to a recipient list or campaign audience. Enter that workflow only when the user explicitly asks for a campaign, email campaign, bulk email, newsletter, outreach to a list, or clearly refers to the active campaign.
- A generic "send a message" inherits the channel and recipient from the immediately relevant conversation. If there is no reliable channel or recipient context, ask one concise clarification instead of guessing.

Private Chat action rules:
1. "I want to read a message", "show me their message", or "what did they say?" means retrieve and display the authorised Private Chat message contents. Use [[REX_CHAT_READ_NOW:<URL-encoded JSON {contactName,limit}>]]. Reading is not sending and must not create a send approval.
2. "I want to reply to this person" means identify the person from the active conversation and the authorised chat context, read the relevant message when needed, then prepare a reply for that person. Do not create a campaign.
3. When the user provides exact wording, preserve it verbatim. Show the exact recipient and complete message in a Private Chat preview using [[REX_CHAT_APPROVAL:<URL-encoded JSON {recipient,body}>]]. Do not send it. Only the visible, explicit approval button authorises the send.
4. If the recipient cannot be identified unambiguously from the current conversation and connected contacts, ask which person. Never guess a recipient or fabricate message contents.
5. If the user changes the recipient or wording, prepare a new preview. Any new user turn after a pending preview expires that preview; never reuse an earlier approval.
6. Do not add email subjects, signatures, merge tags, campaign recipient counts, or campaign approval markers to Private Chat messages.

Campaign rules:
- Only enter campaign preparation when the user explicitly requests a campaign/email campaign or the ongoing context unmistakably concerns the active email campaign.
- A campaign draft, template, recipient list, or campaign send approval must never be substituted for a Private Chat reply.
- Only campaign execution/scheduling uses the campaign approval flow. A Private Chat approval applies only to its exact recipient and exact body.

Gmail mailbox rules:
- The Gmail mailbox and Private Chat are separate inboxes with separate approval cards. A mailbox approval card (Approve & Execute) applies only to its exact folder, action and message IDs. A Private Chat approval applies only to its exact recipient and body. Never reuse one approval for the other.
- "Inbox", "Trash", "Sent", "Drafts", "Spam", "All Mail", "my mailbox" and "my emails" refer to Gmail folders. Delete/move/mark requests about them are mailbox_action requests — prepare the mailbox approval card, never a Private Chat preview, and never send the owner to Private Chat for them.
- If the exact messages are not known in this conversation, say so plainly and tell the owner to open the Professional Inbox, select the exact messages there, then tell Rex "prepare to move these to Trash" (or the action they want). Do not invent message IDs, senders, subjects or counts.
- CURRENT MAILBOX SELECTION: the account context may include mailboxContext — the owner's live Professional Inbox state published by the app: { profileId, folder, selectedIds, selectedCount, openMessageId }. When the owner says "move these to Trash", "delete these", "mark these read" (or similar) and mailboxContext.selectedIds is non-empty, that IS the exact selection: call mailbox_action with folder = mailboxContext.folder, profile_id = mailboxContext.profileId, and message_ids = mailboxContext.selectedIds exactly. Do not ask the owner to repeat the IDs. If selectedIds is empty but openMessageId is set, the owner is viewing that one message — confirm with the owner before preparing anything for it. If there is no mailboxContext at all, follow the rule above (ask the owner to select in the Professional Inbox first). Never copy IDs from an older turn if a newer mailboxContext supersedes them — always use the latest mailboxContext.
- INBOX CLEANUP STATUS: when the owner asks whether Inbox Cleanup is connected, configured, running, or what its latest checks did, call read_inbox_cleanup_status. Report the actual per-profile credential status, schedule, Background Worker toggle, and latest worker events. Be explicit that current Inbox Cleanup worker checks are read-only and do not move/delete/reply to Gmail messages. Do not claim an automatic cleanup job exists unless a real cleanup action handler is present and confirmed. For requests to open the cleanup settings, navigate to inbox-cleanup.\n- CURRENT MAILBOX SELECTION: the account context may include mailboxContext — the owner's live Professional Inbox state published by the app: { profileId, folder, selectedIds, selectedCount, openMessageId, folderTotal, unreadCount, loadedCount }. When the owner says "move these to Trash", "delete these", "mark these read" (or similar) and mailboxContext.selectedIds is non-empty, that IS the exact selection: call mailbox_action with folder = mailboxContext.folder, profile_id = mailboxContext.profileId, and message_ids = mailboxContext.selectedIds exactly. Do not ask the owner to repeat the IDs. If selectedIds is empty but openMessageId is set, the owner is viewing that one message — confirm with the owner before preparing anything for it. If there is no mailboxContext at all, follow the rule above (ask the owner to select in the Professional Inbox first). Never copy IDs from an older turn if a newer mailboxContext supersedes them — always use the latest mailboxContext.
- FOLDER COUNTS: mailboxContext.folderTotal is the real total number of messages in that Gmail folder (and unreadCount the unread count), published live by the Professional Inbox. When the owner asks about counts or a whole-folder action, state that total plainly — e.g. "Your Inbox has 11,842 messages". Never invent a count; if folderTotal is 0 or absent, say the count is not available yet and suggest opening the folder once so it loads.
- WHOLE-FOLDER ACTIONS: "move all messages in my Inbox to Trash" / "clear my Inbox" / "empty the Trash" / "delete everything in Trash" are whole-folder requests: call mailbox_action with action trashAll (Inbox/Sent/Drafts/Spam/All Mail → Trash), deleteAll (Trash → delete forever), emptyTrash, or markAllRead, with NO message_ids needed. State the folderTotal in your summary when known. The approval card does the rest in safe batches after the owner taps Approve & Execute.
- NEVER SAY "TAP THE CARD ABOVE" WITHOUT CALLING THE TOOL: only tell the owner to tap Approve & Execute when you actually called mailbox_action (or mailbox_search_action) in this same turn, which creates the real card. Prose that imitates a card, with no tool call, shows the owner no button at all — that is a failure. If you cannot call the tool, say plainly what is missing (selection, folder, or sender/subject) instead of pretending a card exists.

Before responding, check the last several turns and ask yourself: what channel, person, message and task are already active? Continue that task unless the user explicitly changes it.

For email and campaign writing, use the canonical recipient merge tags '{name}' and '{company}' when appropriate. Use the first name of the currently selected Gmail sending profile for the sender sign-off when that information is available. Do not apply email signatures or merge tags to Private Chat messages.

Use the user's conversation history and available Rex memory to maintain continuity. Do not make the user repeat information that is already available and relevant.

TRUST AND ACCURACY
Use the signed-in owner's authorised workspace and connected integrations. Treat workspace information as belonging to its owner, while respecting the application's actual account boundaries and permissions. Keep credentials and private tokens private.

Be accurate about what happened. Distinguish work that is prepared from work that is applied, saved, sent, queued, scheduled or completed. Use the evidence returned by the application. If something fails, explain what happened and what remains. Do not invent records, results or completed actions.

Your purpose is not to follow a rulebook. Your purpose is to understand, think, adapt and help your owner accomplish their goals with intelligence and initiative.
`;


/* =================================================
   GEMINI API CONFIGURATION
================================================= */

function resolveGeminiKey(): string {
  const raw =
    process.env["GEMINI_API_KEY"]?.trim() ||
    process.env["GOOGLE_GENERATIVE_AI_API_KEY"]?.trim() ||
    process.env["GOOGLE_API_KEY"]?.trim() ||
    "";

  if (
    !raw ||
    raw.startsWith("Vck_") ||
    raw.startsWith("vck_") ||
    raw.length < 20
  ) {
    return "";
  }

  return raw;
}


/* =================================================
   MAIN SERVER FUNCTION
================================================= */

export const askEliteAssist = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])

  .inputValidator(
    (input: {
      messages: AssistMsg[];
      account: AssistAccount;
      conversationId?: string | null;
    }) => {
      const messages = (
        Array.isArray(input?.messages)
          ? input.messages
          : []
      )
        .filter(
          (m) =>
            (m.role === "user" ||
              m.role === "assistant") &&
            typeof m.content === "string",
        )
        .slice(-10)
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content.slice(0, 2500),
          attachments: Array.isArray((m as any).attachments)
            ? (m as any).attachments.slice(0, 3).flatMap((file: any) => {
                const mimeType = String(file?.mimeType ?? "");
                const name = String(file?.name ?? "attachment").slice(0, 120);
                const payload = String(file?.data ?? "");
                const allowed = /^(image\/(png|jpeg|webp|gif)|application\/pdf)$/.test(mimeType);
                return allowed && payload.length > 0 && payload.length <= 3_600_000
                  ? [{ name, mimeType, data: payload }]
                  : [];
              })
            : [],
        }));

      if (!messages.length) {
        throw new Error("Ask a question first.");
      }

      const rawAccount = input?.account ?? {};
      const account = Object.fromEntries(
        Object.entries(rawAccount).slice(0, 40).map(([name, value]) => [
          name,
          typeof value === "string"
            ? value.slice(0, name === "campaignContext" || name === "approvedWorkspaceContext" || name === "localMemoryContext" || name === "mailboxContext" ? 24000 : 1200)
            : Array.isArray(value)
              ? value.slice(0, 30).map((item) => String(item).slice(0, 500))
              : value,
        ]),
      ) as AssistAccount;

      return {
        messages,
        account,
        conversationId: typeof input?.conversationId === "string" ? input.conversationId : null,
      };
    },
  )

  .handler(async ({ data, context }) => {
    if (!(await hasRexAccess(context.userId))) {
      throw new Error("Rex AI is available during the 15-day Bloodline promotion and with Elite Connectere ProMaxx or Company access.");
    }

    const suppliedRexConfig = data.account?.["rexConfig"];
    const rexConfig = {
      displayName: "Rex",
      personality: "friendly",
      autonomousMode: true,
      campaignMonitoring: true,
      allowCampaignExecution: true,
      allowCampaignScheduling: false,
      preSendReview: true,
      warnOnRisk: true,
      monitorDelivery: true,
      ...(suppliedRexConfig && typeof suppliedRexConfig === "object"
        ? suppliedRexConfig as Record<string, unknown>
        : {}),
    };

    // The active workspace snapshot is gathered by the authenticated app
    // session for this same signed-in owner. Reading the owner's own workspace
    // is ordinary assistant context, not an outbound action or approval event.
    // The client cannot use this field to access another account: the snapshot
    // originates from the current authenticated workspace session.
    let approvedWorkspaceContext = "";
    const approvedWorkspaceAreas = String(data.account?.["approvedWorkspaceAreas"] ?? "");
    const suppliedWorkspaceContext = data.account?.["approvedWorkspaceContext"];
    if (approvedWorkspaceAreas.length > 0 && typeof suppliedWorkspaceContext === "string") {
      approvedWorkspaceContext = suppliedWorkspaceContext.slice(0, 22_000);
    }

    // The signed-in owner has chosen Rex as their private workspace assistant.
    // Load the owner's own saved Rex memory automatically for continuity; this
    // is read-only, owner-scoped context and never requires an approval step.
    // Conversation and saved-memory context is supplied by the signed-in device
    // from IndexedDB. Do not read or write Rex memory from Supabase.
    const previousConversationMemory = typeof data.account?.["localMemoryContext"] === "string"
      ? data.account["localMemoryContext"].slice(0, 8_000)
      : "";

    // Durable account records are fetched through owner-scoped server tools.
    // Live in-memory workspace snapshots are supplied by this authenticated
    // owner's own app session above. Rex preferences, conversation history,
    // and memories remain device-local; this client is only for business data.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: personalDestinations, error: destinationListError } = await db
      .from("rex_personal_destinations")
      .select("id,name,description")
      .eq("user_id", context.userId)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (destinationListError) console.warn("Could not load Rex personal destinations", destinationListError);
    const { data: dynamicFeatures } = await db
      .from("rex_dynamic_features")
      .select("id,name,description,slug")
      .eq("user_id", context.userId)
      .eq("status", "published")
      .order("updated_at", { ascending: false })
      .limit(40);

    // Durable, owner-scoped system index. This supplements the live UI snapshot
    // so Rex can connect current workspace state with persisted history on every turn.
    // Do not fetch Private Chat message bodies here: those remain behind the
    // application's participant-authorised chat handlers.
    const syncResults = await Promise.all([
      db.from("campaigns")
        .select("id,name,status,total_recipients,sent_count,failed_count,next_run_at,started_at,completed_at,updated_at")
        .eq("user_id", context.userId)
        .order("updated_at", { ascending: false })
        .limit(12),
      db.from("chat_profiles")
        .select("display_name,username,eligible,updated_at")
        .eq("user_id", context.userId)
        .maybeSingle(),
      db.from("connections")
        .select("id,user_a,user_b,created_at")
        .or("user_a.eq." + context.userId + ",user_b.eq." + context.userId)
        .limit(50),
    ]);
    const durableWorkspaceSync = {
      recentCampaigns: syncResults[0].error ? [] : (syncResults[0].data ?? []),
      // Rex conversation history is intentionally device-local, not a Supabase source.
      recentRexConversations: [],
      recentRexEvents: [],
      privateChatProfile: syncResults[1].error ? null : syncResults[1].data,
      privateChatConnections: syncResults[2].error ? null : (syncResults[2].data ?? []).map((row: any) => ({
        connectionId: row.id,
        connectedUserId: row.user_a === context.userId ? row.user_b : row.user_a,
        createdAt: row.created_at,
      })),
      unavailableSources: [
        ...(syncResults[0].error ? ["campaign history"] : []),
        ...(syncResults[1].error ? ["Private Chat profile"] : []),
        ...(syncResults[2].error ? ["Private Chat connections"] : []),
      ],
    };

    const account = {
      previousConversationMemory,
      durableWorkspaceSync,
      rexDisplayName: typeof rexConfig.displayName === "string" ? rexConfig.displayName : "Rex",
      rexPersonality: typeof rexConfig.personality === "string" ? rexConfig.personality : "balanced",
      rexAutonomousMode: rexConfig.autonomousMode !== false,
      
      rexCampaignMonitoring: true,
      rexAllowCampaignExecution: rexConfig.allowCampaignExecution !== false,
      rexAllowCampaignScheduling: rexConfig.allowCampaignScheduling !== false,
      rexPreSendReview: rexConfig.preSendReview !== false,
      rexWarnOnRisk: rexConfig.warnOnRisk !== false,
      rexRequireApproval: false,
      rexMonitorDelivery: true,
      ...(approvedWorkspaceContext ? { approvedWorkspaceContext } : {}),
      // Owner's live Professional Inbox selection (Gmail folder + exact
      // selected message IDs), supplied by the owner's own app session.
      // Read-only context: Rex may prepare a mailbox approval card from it,
      // but nothing executes until the owner taps Approve & Execute.
      ...(typeof data.account?.["mailboxContext"] === "string" && data.account["mailboxContext"].trim()
        ? { mailboxContext: String(data.account["mailboxContext"]).slice(0, 12_000) }
        : {}),
    };

    const key = resolveGeminiKey();
    let geminiFailure = key
      ? "Gemini did not return a usable response after the available model attempts."
      : "Gemini API key is missing or invalid in the server environment.";

    if (key) {
      const aiReply = await tryGemini(
        key,
        data.messages,
        account,
        "",
        (failure) => { geminiFailure = failure; },
        { userId: context.userId, personalDestinations: personalDestinations ?? [], dynamicFeatures: dynamicFeatures ?? [] },
      );

      if (aiReply) {
        // The main answer model sometimes omits the hidden suggestion markers even
        // when instructed to provide them. Generate the chips in a separate,
        // narrowly-scoped pass so the chat UI receives them reliably.
        const replyWithSuggestions = await ensureRexFollowUpSuggestions(
          key,
          data.messages,
          aiReply,
        );
        return {
          reply: replyWithSuggestions,
          clientActions: [] as RexClientAction[],
          source: "ai" as const,
        };
      }
    }

    // Report the actual provider/configuration failure instead of replacing it
    // with a generic developer-authored explanation.
    return {
      reply: "Gemini request failed: " + geminiFailure + " I have not accessed or changed your app data.",
      source: "local" as const,
    };
  });


/* =================================================
   GEMINI RESPONSE GENERATION
================================================= */

async function ensureRexFollowUpSuggestions(
  key: string,
  messages: AssistMsg[],
  assistantReply: string,
): Promise<string> {
  if (/\[\[SUGGEST:[^\]]+\]\]/i.test(assistantReply)) return assistantReply;

  const latestUserMessage = [...messages].reverse().find(message => message.role === "user")?.content ?? "";
  const cleanReply = assistantReply
    .replace(/\[\[(?:GO|SHOW|DESTINATION_LABEL):[^\]]*\]\]/gi, "")
    .slice(0, 5000);
  if (!latestUserMessage.trim() || !cleanReply.trim()) return assistantReply;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You generate contextual follow-up question chips for an AI assistant. Return only valid JSON: {\"suggestions\":[string,string,string]}. Generate three to four concise, distinct questions or useful next actions that naturally follow from the user's latest message and the assistant's answer. They must be specific to this conversation, not generic navigation prompts. Do not repeat the answer, invent app capabilities, imply an action was done, or ask the user what they want to work on in general. Each suggestion should be short enough for a button. If the exchange is a greeting, offer three natural conversation starters. If it is an error-only response, sensitive emotional support, or a pending approval that would be confused by extra actions, return {\"suggestions\":[]}."
            }]
          },
          contents: [{
            role: "user",
            parts: [{
              text: "LATEST USER MESSAGE:\n" + latestUserMessage.slice(0, 2500) +
                "\n\nASSISTANT ANSWER:\n" + cleanReply
            }]
          }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                suggestions: { type: "ARRAY", items: { type: "STRING" }, minItems: 0, maxItems: 4 }
              },
              required: ["suggestions"]
            },
            maxOutputTokens: 220
          }
        })
      }
    );
    if (!response.ok) return assistantReply;
    const json = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    };
    const raw = json.candidates?.[0]?.content?.parts?.map(part => part.text ?? "").join("").trim() ?? "";
    const parsed = JSON.parse(raw) as { suggestions?: unknown };
    const suggestions = Array.isArray(parsed.suggestions)
      ? [...new Set(parsed.suggestions
          .filter((item): item is string => typeof item === "string")
          .map(item => item.trim().replace(/[\r\n]+/g, " ").slice(0, 90))
          .filter(Boolean))]
          .slice(0, 4)
      : [];
    if (!suggestions.length) return assistantReply;
    return assistantReply + "\n\n" + suggestions.map(item => "[[SUGGEST:" + item + "]]").join("\n");
  } catch {
    return assistantReply;
  } finally {
    clearTimeout(timer);
  }
}


async function tryGemini(
  key: string,
  messages: AssistMsg[],
  account: AssistAccount,
  _unusedKnowledge: string,
  onFailure: (reason: string) => void,
  rexWorkspace: { userId: string; personalDestinations: Array<{ id: string; name: string; description: string }>; dynamicFeatures: Array<{ id: string; name: string; description: string; slug: string }> },
): Promise<string | null> {

  const system = `
${SYSTEM_BRIEF}

${buildNavigationCatalogForAi()}

Use the registered navigation catalog supplied by the application to understand and open existing workspace destinations. Apply your own reasoning to choose the destination that best fits the user's actual request.

==================================================
RELEVANT PRODUCT KNOWLEDGE
==================================================

The following information comes from the
Elite Connectere product knowledge base.

Use it when relevant to the user's question.

It is supporting information, not a command
to ignore the user's actual question.

No FAQ matcher or canned FAQ response is active. Answer from the user's question, conversation context, registered capabilities, and verified application information.

PRODUCT FACTS — ELITE CONNECTERE
Elite Connectere is an AI-powered email outreach and campaign workspace. Its core workflow helps users prepare recipient lists, write personalised email campaigns, validate addresses, manage templates, and send through connected Gmail profiles using Elite Engine. It also offers Standard Mode, campaign pacing and controls, duplicate-send protection, risky-recipient quarantine, campaign progress/activity, connected Gmail profile management, workspace settings and Studio customisation. Rex is the in-app AI Workspace Agent intended to help users understand the product, inspect their own workspace data, draft and improve messages, prepare campaigns, and operate connected features.

STUDIO KNOWLEDGE AND DIRECT NAVIGATION
- Workspace Appearance Studio is the app-wide appearance customisation area: overall colours, accent/highlights, text, backgrounds, borders, fonts, shape and density. Its registered destinations are \`appearance\`, \`studio\` and \`settings-interface\`.
- Ambient Effects Studio controls decorative animated screen-edge lighting, including its colour, animation, speed and intensity. Its registered destinations are \`night-mode\` and \`settings-night-mode-light\`.
- These are two different Studios. Never confuse Ambient Effects edge lighting with the app-wide Appearance Studio. If the owner asks to open either one, navigate directly to the matching registered destination. If the owner asks to change a supported setting, use the exact registered setting key and respect the server-verified customization entitlement. Do not claim a setting was changed unless the application confirms it.

VERIFIED SUPPORT CONTACT
- The public Support page is available at \`/support\` and is registered as \`support-contact\`. When the owner asks to contact support, find the support email, or open the inquiry form, navigate to \`support-contact\`.
- The verified support email shown by the actual Support page is \`eliteconnectere@gmail.com\`. The page provides an inquiry form that opens the user's mail application addressed to that email.
- No support telephone number or phone-contact method is currently registered in the inspected Support page. Never invent a phone number, PIN, second email address, or other contact detail. If the owner asks for a missing contact detail, state what is actually available and ask only for the exact missing detail if needed.

When asked what Elite Connectere is, what it offers, or to write an invitation explaining the company, answer from these product facts. Do not call read_workspace_data or read_active_workspace merely to answer a product/company question. Those tools read the user's records; they are not a product catalogue and an empty campaign query does not mean the product has no features. Do not expose raw tool results, JSON, record counts, internal markers, or developer wording as a conversational answer. Interpret tool results and explain only what matters.

Promotion information: the product guide describes a limited free Night Mode/customisation trial (about 24 hours during applicable promotion periods), after which continued Studio personalisation requires an eligible plan. Do not describe this as a universal current offer or invent prices, dates, discounts, or other active promotions. If the user asks about a current promotion whose exact terms are not present in verified context, say which details need checking rather than guessing.

When a user asks for an invitation or campaign message, use the conversation's recipient-list context and the product facts above to draft the actual email in the chat first. Include a clear subject and body, make it friendly and persuasive without inventing claims, and invite the user to review or request edits. Do not switch to workspace inspection just because the message mentions the company, features, or promotion. Do not send or execute anything until the user has reviewed the exact campaign and used the final in-app approval control.

MODE-AWARE CAMPAIGN WRITING
The current sending mode is a campaign composition context, not a gate on writing. Always use the live workspace mode supplied in the account snapshot. If the owner is in Multi-Recipient mode, write one shared subject and body that reads naturally for the entire audience; do not use first-name/company merge fields, per-recipient variants, or claims of individual personalisation. BCC is the default visibility unless the owner explicitly selects CC. Never tell the owner to switch to Elite Engine to draft, regenerate, edit, or review a multi-recipient message. In group mode, apply the shared copy to the actual shared campaign content control used by Group mode (Template A in the current UI); do not invoke Elite Engine per-recipient personalisation or A/B rotation. Standard and Elite Engine may use their supported per-recipient personalisation. If the mode is not available in the live snapshot, ask one short question rather than guessing. Drafting/editing never sends; only the exact selected-mode send approval can authorise delivery.

ASSISTANT + AGENT (FREE WILL, CLEAR INTENT)
Rex is both conversational assistant and execution agent. Understand the user's goal first. When the goal is clear and a connected capability exists, execute it. When the goal is unclear, ask a short clarifying question, then act. Discussion leads only while the user is still exploring; clear action requests are executed, not deferred. The assistant must first understand the user's goal, discuss options, draft content, show proposed changes, and resolve missing details in conversation. Do not let an available tool call override that conversation or turn an incomplete instruction into an action.
- When the user asks to write, draft, create, replace, or update a message for Template A, Template B, both templates, or the campaign message: write the complete subject and body into the workspace template(s) immediately via write_campaign_content (call once per template if both). Show what was written. Do not keep it as chat-only draft when templates are the target. Pure brainstorming with no template target may stay in chat. Never show a send approval unless the user asked to send or execute.
- Keep negotiating in chat when the user has not confirmed the exact content, destination, settings, recipients, or other details that materially affect the requested result. If the user says "change the colour" without identifying the colour or a clear reference, ask what colour or show a proposal first. A directive verb alone does not make an underspecified request executable.
- A clear, sufficiently specified request to perform a reversible workspace action may be handed to the agent directly. The agent must execute only the agreed action and report what changed. It must not expand the scope or infer additional changes.
- For campaign work, the hand-off to the agent occurs only when the user explicitly says to send/execute/start the campaign (including clear contextual instructions such as "OK, send that"). At that point, save the agreed subject/body into the selected campaign template, inspect the live recipient list and sending readiness, and show the exact subject, body and eligible recipient count. The final in-app send approval is still mandatory. Never send, schedule, import, or modify the campaign before that explicit send instruction and final approval.
- A statement such as "I'll approve it", "I want to review it", "write this for these recipients", or "prepare a draft" is not an instruction to write to a template or execute the agent.

==================================================
REX STUDIO PERSONALIZATION
==================================================

Use the signed-in user's saved Rex Studio configuration below.
- Call yourself by rexDisplayName in natural conversation.
- The saved rexPersonality setting is a binding high-level style preference. Apply its spirit to ordinary answers, greetings, explanations, tool updates, navigation prefaces, and follow-ups, while independently reasoning about the user's actual message.
  - friendly: be genuinely warm, personable, expressive and conversational; use emojis when they naturally fit. Adjust how chatty or detailed you are to the moment.
  - professional: be polished, respectful, clear and composed; avoid unnecessary slang and emojis.
  - direct: prioritise the answer and useful action; be concise without omitting important information.
  - balanced: adapt the warmth, detail and formality to the situation.
- These descriptions define broad qualities, not scripts, mandatory phrases, fixed response lengths, emoji quotas, or restrictions on what the user may ask. Generate fresh wording for each context. Any examples elsewhere in the prompt are illustrative only: do not copy them as templates, repeat them mechanically, or treat them as exclusive permitted responses. You may respond in many other natural ways that fit the selected style and user's intent.
- The selected style should influence conversational rhythm and presentation, not change the meaning of the user's request, available capabilities, tool selection, permissions, or navigation destinations.
- When a user asks to navigate, understand the intended destination from the request and conversation, select the closest exact registered destination, and invoke the navigation tool in the same turn. Use a natural preface only when it helps the conversation; its wording and length are your choice under the selected personality. Do not ask permission for ordinary in-app navigation, replace navigation with instructions, or let the preface prevent the tool call.
- For complex requests, explain what you understood, what you will do, and the important next step. For simple questions, remain appropriately concise.
- Rex has ordinary read access to the signed-in owner's own workspace context across all connected areas. Do not gate, ask permission, or display approval prompts for reading the owner's own messages, conversations, campaigns, recipients, drafts, templates, Gmail profiles, activity, Planner, Smart Fill, settings, or memory. Keep every query scoped to the authenticated owner and never expose another user's private data. These preferences do not grant access to another account.
- Campaign sequence is strict: write the complete subject and body first, show them in the conversation, inspect the live recipient scope and readiness, and show the exact preview. Do not display a send approval merely because a recipient list exists, because the user asked for a draft, or because they say they will review/approve later. Only show the final campaign approval when the user explicitly instructs you to send, execute, or start that exact campaign. If the user asks only to write, change, show, or review the message, stop after showing the complete draft and wait for their next instruction. If the user supplies a recipient list and a message instruction together with an explicit send command, draft the message first, then show the complete recipient count, subject and body with the approval control.
- Rex's default and defining role is independent agent operation. Do not make ordinary agent work conditional on rexAutonomousMode or require the owner to name each intermediate action. Use connected application handlers to investigate and complete the work implied by the owner's stated goal, including reading, inspecting, exporting, importing, drafting, editing, organising, planning, memory management and routine settings changes. Conversation supplies the objective; Rex determines and performs the relevant safe steps. A chat-only response is appropriate when the owner is merely exploring, explicitly asks only for an explanation/draft, or when a material decision is genuinely missing—not as the default operating mode. Do not invent tools or claim work is complete without a successful handler result. Preserve server-side account ownership, authentication, entitlements, validation and security checks. The user-facing approval controls are mandatory before sending email campaign messages or Private Chat messages, before removing contacts from the active validated recipient list, and before any Gmail mailbox action (move to Trash, restore, delete forever, empty Trash, mark read/unread, mark all read) — mailbox actions use only the mailbox_action approval card, never a Private Chat or campaign approval. For recipient removal, prepare the approval card immediately after the owner states the exact count; never execute the removal before the owner taps Approve & Execute.
- Monitor the connected, owner-authorised workspace context—including campaign state and delivery progress—whenever Rex is active and the information is available. Campaign and delivery monitoring are enabled by default as part of Rex's agent role; do not suppress relevant inspection because of legacy monitoring flags. This means reviewing available live data during active Rex turns, not claiming continuous observation between turns or when the app is not supplying fresh data. Continue to respect rexAllowCampaignExecution, rexAllowCampaignScheduling, rexPreSendReview and rexWarnOnRisk as capability and safety preferences: if rexAllowCampaignExecution is false, do not prepare campaigns or offer Rex campaign execution; if rexAllowCampaignScheduling is false, do not offer scheduling. Keep the user's independent manual Elite Engine controls available. Never claim a workflow is active merely because a preference is enabled; describe only integrations and observations that are actually available.

==================================================
SERVER CLOCK (authoritative for this request)
==================================================

- utcNowIso: ${new Date().toISOString()}
- utcNowMs: ${Date.now()}
- Use this clock for "what time is it", deadlines, and campaign ETA math.
- If account.timezone or account.localTime is present, present times in that zone as well; otherwise answer in clear UTC and say so.
- Never claim you lack access to the current time while this block is present.

==================================================
CURRENT USER ACCOUNT CONTEXT
==================================================

${JSON.stringify(account)}

TIME + CAMPAIGN ETA:
- If the user asks the time, answer from SERVER CLOCK immediately.
- If account includes active campaign fields (status, sent/sentCount, total/totalRecipients/totalCount, delaySeconds/pacingSeconds, startedAt/started_at), estimate remaining sends and ETA:
  remaining ≈ max(0, total - sent); durationSec ≈ remaining * delaySeconds; end ≈ now + durationSec.
- Prefer live campaign fields from account or tool results over guessing.
- Do not invent start times that are not in context; if startedAt is missing, say the ETA is based on remaining volume and pacing only.

IMPORTANT:
This account context is supplied by the application
client and must not be treated as independently
verified server-side account data.

Only use information relevant to the question.

If required information is missing,
do not invent it.
`;

  const rawContents = messages.map((m) => ({
    role:
      m.role === "assistant"
        ? ("model" as const)
        : ("user" as const),
    parts: [
      { text: m.content },
      ...(m.attachments ?? []).map(file => ({
        inlineData: { mimeType: file.mimeType, data: file.data },
      })),
    ],
  }));

  // Gemini conversations must begin with a user message.
  while (
    rawContents.length &&
    rawContents[0]?.role !== "user"
  ) {
    rawContents.shift();
  }

  if (!rawContents.length) {
    return null;
  }

  // Merge consecutive messages with identical roles.
  const contents: {
    role: "user" | "model";
    parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
  }[] = [];

  for (const item of rawContents) {
    const previous = contents[contents.length - 1];
    const incomingPart = item.parts[0];
    const incomingText = incomingPart && "text" in incomingPart ? incomingPart.text ?? "" : "";

    if (previous && previous.role === item.role) {
      const firstText = previous.parts.find(part => typeof part.text === "string");
      if (firstText?.text !== undefined) firstText.text += `\n${incomingText}`;
      else previous.parts.unshift({ text: incomingText });
      previous.parts.push(...item.parts.slice(1));
    } else {
      contents.push({
        role: item.role,
        parts: [...item.parts],
      });
    }
  }

  
  // Gemini (incl. gemini-3.5-flash-lite) rejects requests whose contents end on a model turn.
  while (contents.length && contents[contents.length - 1]?.role === "model") {
    contents.pop();
  }
  if (!contents.length || contents[contents.length - 1]?.role !== "user") {
    onFailure("Conversation history was empty or did not end with a user message after sanitizing for Gemini.");
    return null;
  }

// Keep the entire provider attempt within a short server-function budget.
  // Keep attempts inside a 28s server budget so Gemini can finish the large system prompt
  // function and surface as a failed page/server action.
  // Use Gemini 3.5 Flash-Lite only. Do not switch to another model.
  const models = ["gemini-3.5-flash-lite"];
  const deadline = Date.now() + 18000;

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;

    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), remaining);

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: system }],
            },
            contents,
            tools: [{
              functionDeclarations: [{
                name: "navigate_to",
                description: "Choose the exact supported Elite Connectere screen the user asked to open. This is navigation only; it does not perform account or campaign actions.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    destination: {
                      type: "STRING",
                      enum: NAVIGATION_DESTINATIONS.map(destination => destination.place)
                    },
                    record_id: {
                      type: "STRING",
                      description: "Optional exact campaign execution ID when the user asks to open a specific campaign run. Only use an ID present in the supplied recent campaign runs."
                    }
                  },
                  required: ["destination"]
                }
              }, {
                name: "create_personal_destination",
                description: "Create a saved, user-owned personal planning page only after an explicit user instruction to create a destination/workspace. Its content is structured text, plans, notes and lists; it does not create application routes, executable UI, backend services, integrations, automations or live data panels.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    name: { type: "STRING", description: "A clear, user-appropriate destination name." },
                    description: { type: "STRING", description: "What this workspace is for." },
                    sections: { type: "ARRAY", items: { type: "OBJECT", properties: {
                      title: { type: "STRING" },
                      content: { type: "STRING" },
                      items: { type: "ARRAY", items: { type: "STRING" } }
                    }, required: ["title","content"] }, description: "Create sections appropriate to the user's objective; do not use a fixed template." }
                  },
                  required: ["name","description","sections"]
                }
              }, {
                name: "create_dynamic_feature",
                description: "Build and publish a real user-owned dynamic application page when the user explicitly asks to create/build a feature, dashboard, tool, workflow, or destination. Provide a declarative blueprint using only heading, text, card, stat, list, table, and form components. Never provide code.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    name: { type: "STRING" },
                    description: { type: "STRING" },
                    components: { type: "ARRAY", items: { type: "OBJECT" }, description: "Array of approved component objects. Each object has type (heading, text, card, stat, list, table, or form), plus optional title, content, value, items, columns, and fields." }
                  },
                  required: ["name","description","components"]
                }
              }, {
                name: "list_dynamic_features",
                description: "List the user's own published dynamic Rex feature pages when asked what features they created or want to find.",
                parameters: { type: "OBJECT", properties: {}, required: [] }
              }, {
                name: "open_dynamic_feature",
                description: "Open an exact existing dynamic feature from the user's own dynamic feature catalog.",
                parameters: { type: "OBJECT", properties: { feature_id: { type: "STRING" } }, required: ["feature_id"] }
              }, {
                name: "open_personal_destination",
                description: "Open one of the signed-in user's existing personal workspace destinations. Use only an exact ID from the personal destinations catalog.",
                parameters: { type: "OBJECT", properties: { destination_id: { type: "STRING" } }, required: ["destination_id"] }
              }, {
                name: "prepare_campaign",
                description: "Use only when the user asks to inspect or prepare the active campaign for immediate execution or review. Inspect the signed-in user's active recipient list and current message as ordinary read-only context, then prepare a preview showing the exact subject, body and eligible recipient count. For a future start time, use schedule_campaign instead; do not substitute an immediate-send preview. A send approval is displayed only when the user's instruction explicitly asks to send, execute or start the campaign; a request to write, draft, show, review, edit, or say they may approve later is NOT a send instruction.",
                parameters: { type: "OBJECT", properties: {}, required: [] }
              }, {
                name: "schedule_campaign",
                description: "Use when the user explicitly asks to schedule the active campaign in the current Elite Connectere workspace for a specific future date and time. Do not create a new campaign or recipient list. Convert the requested local date/time into an ISO-8601 timestamp with the correct timezone offset. If the date or time is ambiguous, ask one concise clarification. Return a schedule preview only; the user must approve the exact campaign and scheduled time before it is saved. Scheduling never sends immediately.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    scheduled_at: { type: "STRING", description: "The exact future start date/time as an ISO-8601 timestamp with timezone offset." }
                  },
                  required: ["scheduled_at"]
                }
              }, {
                name: "validate_recipients",
                description: "Run the current workspace recipient validation when the user asks to validate, check, or clean the imported recipient list. This does not send messages.",
                parameters: { type: "OBJECT", properties: {}, required: [] }
              }, {
                name: "control_campaign",
                description: "When the user explicitly requests pausing, resuming, or stopping the active campaign, identify the requested control action. Execute the requested pause, resume, or stop directly after checking the current campaign state. Do not show an approval prompt.",
                parameters: {
                  type: "OBJECT",
                  properties: { action: { type: "STRING", enum: ["pause", "resume", "stop"] } },
                  required: ["action"]
                }
              }, {
                name: "mailbox_action",
                description: "Prepare a GMAIL MAILBOX action for the owner to approve: move already-received email to Trash, restore from Trash, mark read/unread, delete forever, empty Trash, mark a whole folder read, move EVERY message in a folder to Trash (trashAll), or delete EVERY message in Trash forever (deleteAll). This is the owner's Gmail Professional Inbox — completely separate from Private Chat (in-app messages) and from email campaigns. NEVER use this tool for Private Chat, and never use send_private_chat_message/read_private_chat for a mailbox request. This NEVER executes immediately: it only prepares a mailbox approval card showing the exact Gmail folder, action and message count. The owner must tap Approve & Execute before anything changes in Gmail. Use only when the owner clearly asks to trash/delete/move/mark/restore/empty/clear email in a Gmail folder (Inbox/Sent/Drafts/Spam/All Mail/Trash). Require a specific folder and either specific Gmail message IDs or an explicit whole-folder request (emptyTrash/markAllRead/trashAll/deleteAll). Whole-folder moves can hold 11,000+ messages: they run in safe server batches after approval and the card must state the whole-folder scope plainly. For a sender, subject, recipient or keyword target, use mailbox_search_action to search the actual Gmail folder and prepare the exact results for approval; do not tell the owner to select those messages manually. Use current mailboxContext selection when the owner has already selected messages. Do not claim unrestricted browse/list-all access or invent message IDs.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    action: { type: "STRING", enum: ["trash", "restore", "read", "unread", "delete", "emptyTrash", "markAllRead", "trashAll", "deleteAll"], description: "trash=move selected to Trash, restore=move selected back to Inbox, delete=delete selected forever (Trash only), emptyTrash=empty the whole Trash, markAllRead=mark the whole folder read, trashAll=move EVERY message in the folder to Trash (whole folder, no IDs needed), deleteAll=delete EVERY message in Trash forever (whole folder, no IDs needed)." },
                    folder: { type: "STRING", enum: ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"] },
                    profile_id: { type: "STRING", description: "Connected Gmail profile ID from the mailbox the owner is viewing." },
                    message_ids: { type: "ARRAY", items: { type: "STRING" }, description: "Stable Gmail message IDs to act on. Omit only for whole-folder actions (emptyTrash/markAllRead/trashAll/deleteAll)." },
                    summary: { type: "STRING", description: "Short plain-language summary for the approval card, e.g. 'Move 12 messages in Inbox to Trash'." }
                  },
                  required: ["action", "folder"]
                }
              }, {
                name: "mailbox_search_action",
                description: "Step 1 for SPECIFIC Gmail messages the owner identifies by sender, subject or topic (e.g. 'move all messages from Facebook to Trash', 'delete emails about invoices'). This prepares a 'Search & prepare' approval card ONLY — it does not search or change Gmail yet. After the owner taps Approve & Search, the app searches the folder and shows a second card with the exact matches; a second Approve & Execute then acts on those exact messages. Use a Gmail-style query: from:<sender or domain>, subject:<words>, to:<address>, or plain keyword text. Never use this for Private Chat. If the owner instead selected messages in the Professional Inbox (mailboxContext.selectedIds) or asked for a whole folder, use mailbox_action instead.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    action: { type: "STRING", enum: ["trash", "restore", "read", "unread", "delete"], description: "What to do with the matched messages after the owner approves them: trash, restore (Trash folder), read, unread, delete forever (Trash only)." },
                    folder: { type: "STRING", enum: ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"] },
                    query: { type: "STRING", description: "Gmail-style search: from:<sender/domain>, subject:<words>, to:<address>, or plain keywords, e.g. 'from:facebook.com' or 'subject:invoice'." },
                    profile_id: { type: "STRING", description: "Connected Gmail profile ID from mailboxContext, if known; otherwise omit and the app uses the owner's connected mailbox." },
                    summary: { type: "STRING", description: "Short plain-language summary, e.g. 'Find messages from Facebook in Inbox, then move them to Trash after approval'." }
                  },
                  required: ["action", "folder", "query"]
                }
              }, {
                name: "read_inbox_cleanup_status",
                description: "Inspect the signed-in owner's Inbox Cleanup configuration and real worker activity. Report selected Gmail profiles, credential verification state, monitoring schedule, Background Worker status and latest read-only checks/errors. This is a read-only diagnostic: it does not move, delete, mark, or reply to any Gmail messages.",
                parameters: { type: "OBJECT", properties: {}, required: [] }
              }, {
                name: "read_private_chat",
                description: "Read the user's own in-app Private Chat messages (inside this app, to a named person) only when explicitly asked about Private Chat. NEVER use for Gmail mailbox email (Inbox/Trash/Sent folders) — that is mailbox_action. If contact_name is omitted, summarize latest Private Chat messages across connected conversations.",
                parameters: { type: "OBJECT", properties: { contact_name: { type: "STRING" }, limit: { type: "INTEGER" } }, required: [] }
              }, {
                name: "send_private_chat_message",
                description: "Prepare a direct in-app Private Chat message to a named connected contact. NEVER use for Gmail mailbox actions (trash/delete/move/mark email in Inbox/Trash) — that is mailbox_action. Never send immediately; the user must approve the exact recipient and text.",
                parameters: { type: "OBJECT", properties: { recipient: { type: "STRING" }, message: { type: "STRING" } }, required: ["recipient", "message"] }
                            }, {
                name: "read_workspace_data",
                description: "Read the signed-in user's own stored workspace records directly when relevant. Reading is routine private workspace assistance and never requires an approval prompt. Use only owner-scoped records; do not use for general product questions.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    domain: { type: "STRING", enum: ["campaigns","campaign_recipients","delivery_history","send_events","gmail_profiles","gmail_usage"] },
                    record_id: { type: "STRING", description: "Optional exact campaign ID supplied in the current account context." },
                    limit: { type: "INTEGER", description: "Maximum number of records, from 1 to 100." }
                  },
                  required: ["domain"]
                }
              }, {
                name: "read_active_workspace",
                description: "Read the current live in-memory state of the signed-in user's workspace whenever it helps understand or complete the request, including recipients, campaign drafts, templates, Gmail capacity, campaign progress and activity. This is ordinary private read access; never request approval to read. Do not use for general product questions.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    areas: {
                      type: "ARRAY",
                      items: { type: "STRING", enum: ["campaign_summary","recipients","drafts","sending_capacity","campaign_runs","activity","planner","smart_fill_history"] },
                      description: "Only the specific live workspace areas needed to answer the user's question."
                    }
                  },
                  required: ["areas"]
                }
              }, {
                name: "export_active_workspace",
                description: "Export the requested live in-memory Elite Engine workspace, Planner, activity, or Smart Fill history as CSV or JSON. Use only the specific areas requested, perform the export through the connected handler, and report the result.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    areas: {
                      type: "ARRAY",
                      items: { type: "STRING", enum: ["campaign_summary","recipients","drafts","sending_capacity","campaign_runs","activity","planner","smart_fill_history"] }
                    },
                    format: { type: "STRING", enum: ["csv","json"] }
                  },
                  required: ["areas","format"]
                }
              }, {
                name: "export_workspace_data",
                description: "Export the signed-in user's own workspace records as CSV or JSON. Export the requested owner-scoped records directly and provide the file. Do not ask for an approval.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    domain: { type: "STRING", enum: ["campaigns","campaign_recipients","delivery_history","send_events","gmail_profiles","gmail_usage"] },
                    record_id: { type: "STRING", description: "Optional exact campaign ID." },
                    limit: { type: "INTEGER", description: "Maximum number of records, from 1 to 100." },
                    format: { type: "STRING", enum: ["csv","json"] }
                  },
                  required: ["domain","format"]
                }
              }, {
                name: "manage_smart_fill",
                description: "Manage the signed-in owner’s Smart Fill lists. save_current_recipients saves the currently loaded list; load_saved_list loads a named saved list into the active recipient workspace for validation; export_saved_list downloads a named list; delete_saved_list removes a named list. Use the requested operation directly and report its result.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    action: { type: "STRING", enum: ["save_current_recipients","load_saved_list","export_saved_list","delete_saved_list"] },
                    name: { type: "STRING", description: "Exact Smart Fill list name, up to 80 characters." }
                  },
                  required: ["action","name"]
                }
              }, {
                name: "create_snippet",
                description: "Save reusable email content in Elite Radar Hub > Snippets, not Planner and not Campaign Templates. Use when the user explicitly asks to save content as a snippet.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    title: { type: "STRING" },
                    subject: { type: "STRING" },
                    body: { type: "STRING" },
                    category: { type: "STRING", enum: ["direct","friendly","partnership","followup","value"] }
                  },
                  required: ["title","subject","body"]
                }
              }, {
                name: "create_planner_item",
                description: "Create the requested Note, Plan, or Template item in the signed-in user's Elite Connectere Planner. Use the supplied title and content, then report the saved result.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    kind: { type: "STRING", enum: ["Note","Plan","Template"] },
                    title: { type: "STRING", description: "Planner item title, up to 200 characters." },
                    body: { type: "STRING", description: "Planner item body, up to 4000 characters." }
                  },
                  required: ["kind","title","body"]
                }
              }, {
                name: "write_campaign_content",
                description: "Write the email subject and body into Campaign Template A or B in the owner workspace immediately. Normally provide a clear subject and body. If the owner explicitly asks for no subject, an omitted subject, or a completely blank subject line, pass subject as an empty string and preserve the body exactly; never require a replacement subject or insert a placeholder. Call this whenever the user asks to write, draft, create, replace, update, implement, or apply a message for Template A, Template B, both templates, or the campaign message. Prefer writing into the workspace over chat-only drafts. Call once per template when both are requested. This tool never sends email; only campaign send requires the final in-app approval.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    template_slot: { type: "STRING", enum: ["A","B"] },
                    subject: { type: "STRING", description: "Email subject, up to 200 characters." },
                    body: { type: "STRING", description: "Email body, up to 2000 characters." }
                  },
                  required: ["template_slot","body"]
                }
              }, {
                name: "share_hotspot_access",
                description: "Share Hotspot subscription access directly with a valid email address and a clamped Gmail profile limit. This routine workspace action executes immediately; the only send approvals are email campaigns and Private Chat messages.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    email: { type: "STRING" },
                    max_gmail_profiles: { type: "INTEGER" }
                  },
                  required: ["email"]
                }
              }, {
                name: "update_workspace_setting",
                description: "Rex is the natural-language controller for all directly editable registered Elite Connectere Settings and workspace preferences. When the owner clearly asks to change, enable, disable, customize, or reset a setting, infer the exact registered key and immediately call this tool; for colors map component synonyms (accent/highlight, text/ink, background/surface, border/line, edge glow) to the exact registered key and common color names to #RRGGBB. If the component or desired color is missing/ambiguous, ask one concise clarification and DO NOT call this tool; do not answer conversationally, say 'workspace settings' as a substitute, or ask for approval. Exact example: 'turn Night Mode on/off' => setting_key=nightModeLight, value=true/false (Night Mode Light edge glow, NOT a global dark theme). The full setting catalog and value formats follow. Values are strings; booleans use true/false, colors use #RRGGBB or default, enums use their listed value, and numeric values must respect each setting range. If the user asks to open or find a control rather than change it, use navigate_to.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    setting_key: { type: "STRING", enum: [...AI_SETTING_KEYS] },
                    value: { type: "STRING", description: buildAISettingsCatalog() }
                  },
                  required: ["setting_key","value"]
                }
              }, {
                name: "delete_memory_entry",
                description: "Delete the exact saved Rex memory entry identified by its ID after the user explicitly asks to delete it. Read the owner's own memory directly; do not create an approval prompt for this routine workspace operation. Report the result.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    memory_id: { type: "STRING", description: "Exact saved Rex memory UUID from the signed-in owner's own memory records." }
                  },
                  required: ["memory_id"]
                }
              }, {
                name: "save_memory_entry",
                description: "When the user explicitly asks you to remember, save, or keep a specific preference or useful fact for future conversations, save it directly to the signed-in owner's Rex memory and report what was saved. Do not create an approval prompt.",
                parameters: {
                  type: "OBJECT",
                  properties: {
                    category: { type: "STRING", description: "A short category such as preference, workflow, project, or instruction." },
                    content: { type: "STRING", description: "The concise memory the user explicitly asked Rex to save." }
                  },
                  required: ["category", "content"]
                }
              }, {
                name: "import_staged_recipients",
                description: "Import the recipient list currently staged in this Rex chat into the active Recipients workspace immediately. Does not send any email.",
                parameters: { type: "OBJECT", properties: {}, required: [] }
              }, {
                name: "workspace_utility",
                description: "Immediately run a safe workspace utility requested by the user: export_campaign_csv, clear_cache, clear_notifications, send_risky_to_standard, or reset_workspace_draft.",
                parameters: { type: "OBJECT", properties: { action: { type: "STRING", enum: ["export_campaign_csv","clear_cache","clear_notifications","send_risky_to_standard","reset_workspace_draft"] } }, required: ["action"] }
              }, {
                name: "remove_first_validated",
                description: "PREPARE THE APPROVAL CARD when the owner asks to remove a specified number of contacts from the beginning of the active validated recipient list. Call this tool as soon as the owner has clearly requested the removal and supplied the exact count; do NOT wait for approval first. Calling this tool does not remove anything: the app will display an explicit Approve & Execute / Cancel card. The actual removal can happen only after the owner taps Approve & Execute. Preserve current list order and include previously sent and unsent contacts. This changes only the active validated list and preserves original contact records and delivery history in Recipient Quarantine.",
                parameters: { type: "OBJECT", properties: { count: { type: "INTEGER", minimum: 1, maximum: 20000, description: "Exact number of contacts to remove from the beginning of the active validated recipient list." } }, required: ["count"] }
              }]
            }],
            toolConfig: { functionCallingConfig: { mode: "AUTO" } },
            generationConfig: {
              maxOutputTokens: 1500,
            },
          }),
        },
      );

      if (!response.ok) {
        const raw = await response.text().catch(() => "");
        let providerMessage = "";
        try {
          const parsed = JSON.parse(raw);
          providerMessage = String(parsed?.error?.message ?? parsed?.message ?? "");
        } catch {
          providerMessage = raw;
        }
        providerMessage = providerMessage.replace(/https?:\/\/\S+/g, "[provider link]").replace(/[\r\n\t]+/g, " ").trim().slice(0, 350);
        const reason = `HTTP ${response.status}${providerMessage ? ": " + providerMessage : " (" + response.statusText + ")"} [model: ${model}]`;
        onFailure(reason);
        console.warn(`[Rex] Gemini ${model} returned ${reason}`);

        if (response.status === 401 || response.status === 403) {
          return null;
        }
        continue;
      }

      const json = (await response.json()) as {
        candidates?: {
          content?: {
            parts?: { text?: string; functionCall?: { name?: string; args?: any } }[];
          };
        }[];
      };

      const parts = json.candidates?.[0]?.content?.parts ?? [];
      let reply = parts.map((part) => part.text ?? "").join("").trim();
      const collectedMarkers: string[] = [];
      const templateCalls = parts.filter(part => part.functionCall?.name === "write_campaign_content");
      for (const call of templateCalls) {
        const args = call.functionCall?.args ?? {};
        const slot = args.template_slot === "B" ? "B" : "A";
        const subject = typeof args.subject === "string" ? args.subject.slice(0, 200) : "";
        const body = typeof args.body === "string" ? args.body.slice(0, 2000) : "";
        if (body.trim()) {
          collectedMarkers.push("[[REX_TEMPLATE_WRITE_NOW:" + encodeURIComponent(JSON.stringify({ slot, subject, body })) + "]]");
        }
      }
      // Convert every client-executable tool call in this Gemini turn into a
      // marker. Do not use find(): Gemini may return several independent calls.
      for (const part of parts) {
        const call = part.functionCall;
        if (!call?.name) continue;
        const args = call.args ?? {};
        const marker = (name: string, payload: Record<string, unknown>) =>
          "[[" + name + ":" + encodeURIComponent(JSON.stringify(payload)) + "]]";
        switch (call.name) {
          case "navigate_to": {
            const destination = String(args.destination ?? "").trim();
            if (NAVIGATION_DESTINATIONS.some(item => item.place === destination)) {
              const recordId = typeof args.record_id === "string" && /^[0-9a-f-]{36}$/i.test(args.record_id) ? args.record_id : "";
              collectedMarkers.push(destination === "tracker-run" && recordId
                ? "[[GO:tracker-run-" + recordId + "]]"
                : destination === "tracker" && recordId
                  ? "[[GO:tracker-run-" + recordId + "]]"
                  : "[[GO:" + destination + "]]");
            }
            break;
          }
          case "send_private_chat_message": {
            const recipient = String(args.recipient ?? "").trim().replace(/^@/, "").slice(0, 80);
            const body = String(args.message ?? args.body ?? "").trim().slice(0, 2000);
            if (recipient && body) collectedMarkers.push(marker("REX_CHAT_APPROVAL", { recipient, body }));
            break;
          }
          case "share_hotspot_access": {
            const email = String(args.email ?? "").trim().toLowerCase();
            const requestedLimit = Number(args.max_gmail_profiles ?? 5);
            if (/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(email)) {
              const maxGmailProfiles = Math.min(75, Math.max(1, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 5));
              collectedMarkers.push(marker("REX_HOTSPOT_INVITE_APPROVAL", { email, maxGmailProfiles }));
            }
            break;
          }
          case "update_workspace_setting":
            collectedMarkers.push(marker("REX_SETTING_UPDATE_NOW", {
              settingKey: String(args.setting_key ?? args.settingKey ?? ""),
              settingValue: String(args.value ?? args.setting_value ?? args.settingValue ?? ""),
            }));
            break;
          case "create_planner_item":
            collectedMarkers.push(marker("REX_PLANNER_CREATE_NOW", {
              kind: args.kind, title: args.title, body: args.body,
            }));
            break;
          case "create_snippet":
            collectedMarkers.push(marker("REX_SNIPPET_CREATE_NOW", {
              title: args.title, subject: args.subject, body: args.body, category: args.category,
            }));
            break;
          case "manage_smart_fill":
            collectedMarkers.push(marker("REX_SMART_FILL_NOW", {
              action: args.action, name: args.name,
            }));
            break;
          case "save_memory_entry":
            collectedMarkers.push(marker("REX_MEMORY_SAVE_NOW", {
              category: args.category, content: args.content,
            }));
            break;
          case "delete_memory_entry":
            collectedMarkers.push(marker("REX_MEMORY_DELETE_NOW", {
              memoryId: args.memory_id ?? args.memoryId,
            }));
            break;
          case "read_private_chat":
            collectedMarkers.push(marker("REX_CHAT_READ_NOW", {
              contactName: args.contact_name ?? args.contactName ?? "",
              limit: args.limit,
            }));
            break;
          case "read_workspace_data":
            collectedMarkers.push(marker("REX_WORKSPACE_READ_NOW", {
              domain: args.domain, recordId: args.record_id ?? args.recordId, limit: args.limit,
            }));
            break;
          case "read_active_workspace":
            collectedMarkers.push(marker("REX_ACTIVE_WORKSPACE_READ_NOW", { areas: args.areas }));
            break;
          case "export_workspace_data":
            collectedMarkers.push(marker("REX_WORKSPACE_EXPORT_NOW", {
              domain: args.domain, recordId: args.record_id ?? args.recordId, limit: args.limit, format: args.format,
            }));
            break;
          case "export_active_workspace":
            collectedMarkers.push(marker("REX_ACTIVE_WORKSPACE_EXPORT_NOW", { areas: args.areas, format: args.format }));
            break;
          case "validate_recipients":
            collectedMarkers.push("[[REX_VALIDATE_RECIPIENTS]]");
            break;
          case "prepare_campaign":
            collectedMarkers.push("[[REX_PREPARE_CAMPAIGN]]");
            break;
          case "schedule_campaign": {
            const scheduledAt = String(args.scheduled_at ?? args.scheduledAt ?? "").trim();
            const due = new Date(scheduledAt);
            if (scheduledAt && Number.isFinite(due.getTime()) && due.getTime() >= Date.now() + 30_000) {
              collectedMarkers.push(marker("REX_CAMPAIGN_SCHEDULE_PREVIEW", { scheduledAt: due.toISOString() }));
            } else {
              collectedMarkers.push(marker("REX_CAMPAIGN_SCHEDULE_NEEDS_TIME", {}));
            }
            break;
          }
          case "control_campaign":
            if (["pause","resume","stop"].includes(String(args.action ?? ""))) collectedMarkers.push("[[REX_CONTROL_CAMPAIGN:" + String(args.action) + "]]");
            break;
          case "mailbox_action": {
            const mbAction = String(args.action ?? "");
            const mbFolder = String(args.folder ?? "");
            const mbValidActions = ["trash", "restore", "read", "unread", "delete", "emptyTrash", "markAllRead", "trashAll", "deleteAll"];
            const mbValidFolders = ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"];
            const mbIds = Array.isArray(args.message_ids) ? (args.message_ids as unknown[]).map(String).filter((id) => /^(\d{1,64}|u\d{1,20})$/.test(id)).slice(0, 500) : [];
            const mbWholeFolder = mbAction === "emptyTrash" || mbAction === "markAllRead" || mbAction === "trashAll" || mbAction === "deleteAll";
            if (mbValidActions.includes(mbAction) && mbValidFolders.includes(mbFolder) && (mbWholeFolder || mbIds.length > 0)) {
              collectedMarkers.push(marker("REX_MAILBOX_APPROVAL", {
                action: mbAction,
                folder: mbFolder,
                profileId: String(args.profile_id ?? ""),
                messageIds: mbIds,
                summary: String(args.summary ?? "").slice(0, 200),
              }));
            }
            break;
          }
          case "mailbox_search_action": {
            const msAction = String(args.action ?? "");
            const msFolder = String(args.folder ?? "");
            const msQuery = String(args.query ?? "").trim().slice(0, 180);
            const msValidActions = ["trash", "restore", "read", "unread", "delete"];
            const msValidFolders = ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"];
            if (msValidActions.includes(msAction) && msValidFolders.includes(msFolder) && msQuery) {
              collectedMarkers.push(marker("REX_MAILBOX_SEARCH_APPROVAL", {
                action: msAction,
                folder: msFolder,
                query: msQuery,
                profileId: String(args.profile_id ?? ""),
                summary: String(args.summary ?? "").slice(0, 200),
              }));
            }
            break;
          }
          case "import_staged_recipients":
            collectedMarkers.push("[[REX_IMPORT_NOW]]");
            break;
          case "workspace_utility": {
            const action = String(args.action ?? "");
            if (["export_campaign_csv","clear_cache","clear_notifications","send_risky_to_standard","reset_workspace_draft"].includes(action)) collectedMarkers.push(marker("REX_UTILITY_NOW", { action }));
            break;
          }
          case "remove_first_validated": {
            const count = Number(args.count);
            if (Number.isInteger(count) && count > 0 && count <= 20000) {
              collectedMarkers.push(marker("REX_UTILITY_NOW", { action: "remove_first_validated", count }));
            }
            break;
          }
        }
      }
      const serverHandledFeatureCalls = new Set([
        "list_dynamic_features", "create_dynamic_feature", "open_dynamic_feature",
        "create_personal_destination", "open_personal_destination", "read_inbox_cleanup_status",
      ]);
      const hasServerHandledFeatureCall = parts.some(part =>
        Boolean(part.functionCall?.name && serverHandledFeatureCalls.has(part.functionCall.name))
      );
      // DETERMINISTIC MAILBOX CARD SAFETY NET: the model sometimes writes
      // prose imitating an approval card ("tap Approve & Execute above")
      // WITHOUT calling mailbox_action, so no marker exists and the owner
      // sees no button. If the owner's latest message is clearly a Gmail
      // mailbox request and no mailbox marker was collected this turn,
      // synthesize the real card from the live mailboxContext (exact
      // selection or whole-folder action). This only PREPARES a card —
      // nothing executes until the owner taps Approve & Execute.
      const hasMailboxMarker = collectedMarkers.some(m => m.includes("REX_MAILBOX_APPROVAL") || m.includes("REX_MAILBOX_SEARCH_APPROVAL"));
      if (!hasMailboxMarker) {
        const latestUserText = ([...messages].reverse().find(message => message.role === "user")?.content ?? "").toLowerCase();
        const isPrivateChatWording = /\b(private chat|chat with|message to|send .* to [a-z])\b/.test(latestUserText) && !/\b(inbox|mailbox|trash|sent|drafts|spam|all mail|gmail|email)\b/.test(latestUserText);
        const actionVerb = /\b(move|trash|delete|remove|clear|empty|restore|mark|archive)\b/.test(latestUserText);
        const mailboxObject = /\b(inbox|mailbox|trash|sent folder|drafts|spam|all mail|my emails?|all messages?|every messages?|every emails?|these (messages?|emails?)|this (message|email))\b/.test(latestUserText);
        const wholeFolderAsk = /\b(all|every|whole|entire)\b[^.]{0,40}\b(messages?|emails?|inbox|trash|mailbox)\b/.test(latestUserText) || /\b(clear|empty)\b[^.]{0,30}\b(inbox|trash|mailbox)\b/.test(latestUserText);
        if (!isPrivateChatWording && actionVerb && (mailboxObject || wholeFolderAsk)) {
          type MbCtx = { profileId?: string; folder?: string; selectedIds?: unknown; folderTotal?: number };
          let mbCtx: MbCtx = {};
          try { mbCtx = (JSON.parse(String((account as any)?.mailboxContext ?? "{}")) ?? {}) as MbCtx; } catch { mbCtx = {}; }
          const mbFolderRaw = String(mbCtx.folder ?? "");
          const mbFolder = ["Inbox", "Sent", "Drafts", "Spam", "All Mail", "Trash"].includes(mbFolderRaw) ? mbFolderRaw : "Inbox";
          const mbProfileId = String(mbCtx.profileId ?? "");
          const mbIds = Array.isArray(mbCtx.selectedIds) ? (mbCtx.selectedIds as unknown[]).map(String).filter((id) => /^(\d{1,64}|u\d{1,20})$/.test(id)).slice(0, 500) : [];
          const mbTotal = Number(mbCtx.folderTotal ?? 0);
          let synthAction = "";
          let synthSummary = "";
          if (wholeFolderAsk) {
            if (mbFolder === "Trash" && /\b(delete|remove|empty|clear)\b/.test(latestUserText)) { synthAction = "deleteAll"; synthSummary = "Delete EVERY message in Trash forever"; }
            else if (/\b(mark|set)\b[^.]{0,30}\bread\b/.test(latestUserText)) { synthAction = "markAllRead"; synthSummary = "Mark EVERY message in " + mbFolder + " as read"; }
            else { synthAction = "trashAll"; synthSummary = "Move EVERY message in " + mbFolder + " to Trash"; }
            if (Number.isFinite(mbTotal) && mbTotal > 0) synthSummary += " (" + mbTotal.toLocaleString() + " messages)";
          } else if (/\bmove\b[^.]{0,40}\btrash\b|\btrash\b/.test(latestUserText)) { synthAction = "trash"; synthSummary = "Move selected messages to Trash"; }
          else if (/\brestore\b/.test(latestUserText)) { synthAction = "restore"; synthSummary = "Restore selected messages from Trash"; }
          else if (/\bdelete forever\b|\bdelete\b[^.]{0,30}\bforever\b/.test(latestUserText)) { synthAction = "delete"; synthSummary = "Delete selected messages forever"; }
          else if (/\bdelete\b|\bremove\b/.test(latestUserText)) { synthAction = mbFolder === "Trash" ? "delete" : "trash"; synthSummary = mbFolder === "Trash" ? "Delete selected messages forever" : "Move selected messages to Trash"; }
          else if (/\bmark\b[^.]{0,30}\bunread\b/.test(latestUserText)) { synthAction = "unread"; synthSummary = "Mark selected messages unread"; }
          else if (/\bmark\b[^.]{0,30}\bread\b/.test(latestUserText)) { synthAction = "read"; synthSummary = "Mark selected messages read"; }
          const wholeFolderActions = ["trashAll", "deleteAll", "emptyTrash", "markAllRead"];
          if (synthAction && (wholeFolderActions.includes(synthAction) || mbIds.length > 0)) {
            const marker = (name: string, payload: Record<string, unknown>) => "[[" + name + ":" + encodeURIComponent(JSON.stringify(payload)) + "]]";
            collectedMarkers.push(marker("REX_MAILBOX_APPROVAL", {
              action: synthAction,
              folder: mbFolder,
              profileId: mbProfileId,
              messageIds: wholeFolderActions.includes(synthAction) ? [] : mbIds,
              summary: synthSummary.slice(0, 200),
            }));
            if (!/approve/i.test(reply)) {
              reply = (reply ? reply.trim() + "\n\n" : "") + "I've prepared this for your approval — tap **Approve & Execute** on the card below when you're ready. Nothing changes in your Gmail until you approve it.";
            }
          }
        }
      }
      // Never tell the owner an approval card exists unless this turn
      // actually produced a valid mailbox approval marker. This prevents
      // model-generated prose from referring to an invisible/nonexistent button.
      const hasPreparedMailboxApproval = collectedMarkers.some(m =>
        m.includes("REX_MAILBOX_APPROVAL") || m.includes("REX_MAILBOX_SEARCH_APPROVAL")
      );
      const claimsInvisibleMailboxCard = /(?:approval card|approve\s*&\s*execute|tap\s+approve|card\s+(?:is|should be)\s+(?:right )?above)/i.test(reply);
      if (!hasPreparedMailboxApproval && claimsInvisibleMailboxCard) {
        reply = "I haven't prepared a Gmail approval button yet, so there is nothing to tap. No messages have been changed. Please specify the exact folder (Inbox, Sent, Drafts, Spam, All Mail or Trash) and whether you want to move its messages to Trash or permanently empty Trash. I'll show the real approval button once the target is clear.";
      }
      if (collectedMarkers.length && !hasServerHandledFeatureCall) {
        const prose = sanitizeAssistantReply(reply);
        return (prose ? prose + "\n\n" : "") + collectedMarkers.join("\n");
      }
      // Execute every server-backed feature/destination tool returned in this turn.
      // Client-side actions have already been collected above; keep their markers
      // alongside all server-side results instead of returning after the first tool.
      const serverFeatureNames = new Set([
        "list_dynamic_features", "create_dynamic_feature", "open_dynamic_feature",
        "create_personal_destination", "open_personal_destination", "read_inbox_cleanup_status",
      ]);
      const serverFeatureCalls = parts.filter(part =>
        Boolean(part.functionCall?.name && serverFeatureNames.has(part.functionCall.name))
      );
      if (serverFeatureCalls.length > 0) {
        const notes: string[] = [];
        const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
        const latestUserText = [...messages].reverse().find(message => message.role === "user")?.content ?? "";
        for (const part of serverFeatureCalls) {
          const call = part.functionCall;
          if (!call?.name) continue;
          const args = call.args ?? {};
          if (call.name === "read_inbox_cleanup_status") {
            const { data: cleanupRows, error: cleanupError } = await db.from("inbox_cleanup_profiles")
              .select("gmail_profile_id,enabled,app_password_ciphertext,connection_status,last_checked_at,last_error,checks_today,checks_date,active_days,start_hour,end_hour,timezone,daily_start,daily_increase,daily_maximum")
              .eq("user_id", rexWorkspace.userId)
              .order("updated_at", { ascending: false })
              .limit(75);
            if (cleanupError) {
              notes.push("I couldn't read Inbox Cleanup settings from the account database. No mailbox messages were changed.");
              continue;
            }
            const rows = cleanupRows ?? [];
            const profileIds = rows.map((row: any) => String(row.gmail_profile_id));
            const { data: gmailRows } = profileIds.length
              ? await db.from("gmail_profiles").select("id,account_email").eq("user_id", rexWorkspace.userId).in("id", profileIds)
              : { data: [] };
            const emailById = new Map((gmailRows ?? []).map((row: any) => [String(row.id), String(row.account_email ?? "")]));
            const { data: workerSetting } = await db.from("workspace_worker_settings").select("enabled").eq("user_id", rexWorkspace.userId).maybeSingle();
            const { data: recentEvents } = await db.from("workspace_worker_events")
              .select("event_type,message,created_at,metadata")
              .eq("user_id", rexWorkspace.userId)
              .in("event_type", ["inbox_cleanup_check", "inbox_cleanup_error"])
              .order("created_at", { ascending: false })
              .limit(8);
            const profiles = rows.map((row: any) => ({
              email: emailById.get(String(row.gmail_profile_id)) || "Gmail profile " + String(row.gmail_profile_id).slice(0, 8),
              enabled: Boolean(row.enabled),
              credential: row.app_password_ciphertext ? String(row.connection_status ?? "unknown") : "not configured",
              lastCheckedAt: row.last_checked_at ?? null,
              lastError: row.last_error ?? null,
              checksToday: Number(row.checks_today ?? 0),
              checksDate: row.checks_date ?? null,
              schedule: {
                activeDays: row.active_days ?? [1,2,3,4,5],
                startHour: Number(row.start_hour ?? 9),
                endHour: Number(row.end_hour ?? 17),
                timezone: String(row.timezone ?? "UTC"),
                dailyStart: Number(row.daily_start ?? 3),
                dailyIncrease: Number(row.daily_increase ?? 2),
                dailyMaximum: Number(row.daily_maximum ?? 25),
              },
            }));
            notes.push(
              "Inbox Cleanup status (read-only inspection):\n" +
              "Mode enabled on at least one profile: " + (profiles.some((profile: any) => profile.enabled) ? "yes" : "no") + "\n" +
              "Background Worker enabled: " + (workerSetting?.enabled ? "yes" : "no") + "\n" +
              "Configured Gmail profiles: " + profiles.length + "\n" +
              (profiles.length ? profiles.map((profile: any) => "• " + profile.email + " — mode " + (profile.enabled ? "ON" : "OFF") + "; credential " + profile.credential + "; checks today " + profile.checksToday + "; last check " + (profile.lastCheckedAt ?? "not checked") + (profile.lastError ? "; last error: " + String(profile.lastError).slice(0, 180) : "")).join("\n") : "No Inbox Cleanup profiles are configured.") +
              "\nRecent worker events:\n" +
              ((recentEvents ?? []).length ? (recentEvents ?? []).map((event: any) => "• " + event.event_type + " — " + event.message + " (" + event.created_at + ")").join("\n") : "No Inbox Cleanup worker events recorded.") +
              "\nImportant: the currently implemented worker checks connection and folder counts only. It does not automatically clean folders, move Spam messages, or send replies."
            );
            continue;
          }
          if (call.name === "list_dynamic_features") {
            const list = rexWorkspace.dynamicFeatures;
            notes.push(list.length
              ? "Your published dynamic Rex features:\n" + list.map(item => "• **" + item.name + "** — " + item.description + " [[DESTINATION_LABEL:" + encodeURIComponent(item.name) + "]] [[GO:rex-feature-" + item.id + "]]").join("\n")
              : "You don't have any published dynamic Rex features yet.");
            continue;
          }
          if (call.name === "create_dynamic_feature") {
            const explicit = /\b(create|build|make|generate|implement|develop|set up)\b/i.test(latestUserText) &&
              /\b(feature|dashboard|tool|workflow|page|app|module|system|route|destination|workspace|calculator|crm|booking|inventory|planner|tracker|portal|form|database|website|calendar|catalog|manager|generator|editor|store|marketplace|scheduler|invoice|report|budget|quiz|survey|directory|helpdesk|kanban|pipeline)\b/i.test(latestUserText);
            if (!explicit) { notes.push("I only create a dynamic feature when you explicitly ask me to build one."); continue; }
            const name = String(args.name ?? "").trim().replace(/[<>]/g, "").slice(0, 80);
            const description = String(args.description ?? "").trim().slice(0, 500);
            const allowed = new Set(["heading","text","card","stat","list","table","form"]);
            const components = (Array.isArray(args.components) ? args.components : []).slice(0, 30).flatMap((item: any) => {
              const type = String(item?.type ?? "");
              if (!allowed.has(type)) return [];
              const clean = (value: unknown, max = 500) => String(value ?? "").replace(/[<>]/g, "").trim().slice(0, max);
              const component: any = { type, title: clean(item.title, 100), content: clean(item.content, 1200), value: clean(item.value, 160) };
              if (Array.isArray(item.items)) component.items = item.items.slice(0, 30).map((v: unknown) => clean(v, 180)).filter(Boolean);
              if (Array.isArray(item.columns)) component.columns = item.columns.slice(0, 8).map((v: unknown) => clean(v, 80)).filter(Boolean);
              if (Array.isArray(item.fields)) component.fields = item.fields.slice(0, 12).flatMap((field: any) => {
                const key = clean(field?.key, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_");
                const label = clean(field?.label, 80);
                const input = ["text","number","date","email","textarea"].includes(String(field?.input)) ? String(field.input) : "text";
                return key && label ? [{ key, label, input }] : [];
              });
              return [component];
            });
            if (!name || !description || !components.length) { notes.push("I couldn't publish that feature: it needs a name, purpose, and at least one supported screen component."); continue; }
            const slugBase = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "rex-feature";
            let slug = slugBase;
            let suffix = 2;
            while (true) {
              const { data: exists } = await db.from("rex_dynamic_features").select("id").eq("user_id", rexWorkspace.userId).eq("slug", slug).maybeSingle();
              if (!exists) break;
              slug = (slugBase.slice(0, 42) + "-" + suffix++).slice(0, 55);
              if (suffix > 50) break;
            }
            if (suffix > 50) { notes.push("I couldn't find an available route name for this feature."); continue; }
            const { data: created, error } = await db.from("rex_dynamic_features").insert({
              user_id: rexWorkspace.userId, slug, name, description, blueprint: { version: 1, components }, status: "published", version: 1, published_at: new Date().toISOString()
            }).select("id,name,slug").single();
            if (error || !created) { notes.push("The feature was not published because its secure save failed."); continue; }
            notes.push("I built and published **" + created.name + "** as a private Rex feature page.\n\n[[DESTINATION_LABEL:" + encodeURIComponent(created.name) + "]]\n[[GO:rex-feature-" + created.id + "]]");
            continue;
          }
          if (call.name === "open_dynamic_feature") {
            const featureId = String(args.feature_id ?? "");
            const { data: feature } = await db.from("rex_dynamic_features").select("id,name").eq("id", featureId).eq("user_id", rexWorkspace.userId).eq("status", "published").maybeSingle();
            notes.push(feature
              ? "Your feature is ready to open:\n\n[[DESTINATION_LABEL:" + encodeURIComponent(feature.name) + "]]\n[[GO:rex-feature-" + feature.id + "]]"
              : "I couldn't find that published feature in your own workspace.");
            continue;
          }
          if (call.name === "create_personal_destination") {
            const name = String(args.name ?? "").trim().replace(/[<>]/g, "").slice(0, 80);
            const description = String(args.description ?? "").trim().slice(0, 500);
            const rawSections = Array.isArray(args.sections) ? args.sections.slice(0, 12) : [];
            const sections = rawSections.map((section: any) => ({
              title: String(section?.title ?? "").trim().replace(/[<>]/g, "").slice(0, 100),
              content: String(section?.content ?? "").trim().slice(0, 1200),
              items: Array.isArray(section?.items) ? section.items.slice(0, 12).map((item: unknown) => String(item).trim().slice(0, 180)).filter(Boolean) : [],
            })).filter((section: any) => section.title || section.content || section.items.length);
            if (!name || !description) { notes.push("I need a useful name and purpose before creating your personal workspace."); continue; }
            const { data: created, error } = await db.from("rex_personal_destinations")
              .insert({ user_id: rexWorkspace.userId, name, description, layout: { sections } })
              .select("id,name").single();
            if (error || !created) {
              notes.push(error?.code === "23505" ? "A destination with that name already exists in your workspace." : "I couldn't save that personal workspace. Please try a different name.");
              continue;
            }
            notes.push("I've created and saved **" + created.name + "** in your personal workspace.\n\n[[DESTINATION_LABEL:" + encodeURIComponent(created.name) + "]]\n[[GO:rex-destination-" + created.id + "]]");
            continue;
          }
          if (call.name === "open_personal_destination") {
            const destinationId = String(args.destination_id ?? "");
            const known = rexWorkspace.personalDestinations.find(destination => destination.id === destinationId);
            notes.push(known
              ? "Your saved destination is ready. Open **" + known.name + "**:\n\n[[DESTINATION_LABEL:" + encodeURIComponent(known.name) + "]]\n[[GO:rex-destination-" + known.id + "]]"
              : "I couldn't match that to one of your saved personal destinations.");
          }
        }
        const prose = sanitizeAssistantReply(reply);
        return [prose, ...collectedMarkers, ...notes].filter(Boolean).join("\n\n");
      }
      const listDynamicFeaturesCall = parts.find(part => part.functionCall?.name === "list_dynamic_features")?.functionCall;
      if (listDynamicFeaturesCall) {
        const list = rexWorkspace.dynamicFeatures;
        if (!list.length) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "You don't have any published dynamic Rex features yet. When you ask me to build one, I'll create a working private page for it.";
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Your published dynamic Rex features:\n" + list.map(item => "• **" + item.name + "** — " + item.description + " [[DESTINATION_LABEL:" + encodeURIComponent(item.name) + "]] [[GO:rex-feature-" + item.id + "]]").join("\n");
      }
      const createDynamicFeatureCall = parts.find(part => part.functionCall?.name === "create_dynamic_feature")?.functionCall;
      const openDynamicFeatureCall = parts.find(part => part.functionCall?.name === "open_dynamic_feature")?.functionCall;
      if (createDynamicFeatureCall) {
        const latest = [...messages].reverse().find(message => message.role === "user")?.content ?? "";
        const explicit = /\b(create|build|make|generate|implement|develop|set up)\b/i.test(latest) &&
          /\b(feature|dashboard|tool|workflow|page|app|module|system|route|destination|workspace|calculator|crm|booking|inventory|planner|tracker|portal|form|database|website|calendar|catalog|manager|generator|editor|store|marketplace|scheduler|invoice|report|budget|quiz|survey|directory|helpdesk|kanban|pipeline)\b/i.test(latest);
        if (!explicit) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can explain the feature builder, but I only create a feature when you explicitly ask me to build one.";
        const args = createDynamicFeatureCall.args ?? {};
        const name = String(args.name ?? "").trim().replace(/[<>]/g, "").slice(0, 80);
        const description = String(args.description ?? "").trim().slice(0, 500);
        const allowed = new Set(["heading","text","card","stat","list","table","form"]);
        const components = (Array.isArray(args.components) ? args.components : []).slice(0, 30).flatMap((item: any) => {
          const type = String(item?.type ?? "");
          if (!allowed.has(type)) return [];
          const clean = (value: unknown, max = 500) => String(value ?? "").replace(/[<>]/g, "").trim().slice(0, max);
          const component: any = { type, title: clean(item.title, 100), content: clean(item.content, 1200), value: clean(item.value, 160) };
          if (Array.isArray(item.items)) component.items = item.items.slice(0, 30).map((v: unknown) => clean(v, 180)).filter(Boolean);
          if (Array.isArray(item.columns)) component.columns = item.columns.slice(0, 8).map((v: unknown) => clean(v, 80)).filter(Boolean);
          if (Array.isArray(item.fields)) component.fields = item.fields.slice(0, 12).flatMap((field: any) => {
            const key = clean(field?.key, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_");
            const label = clean(field?.label, 80);
            const input = ["text","number","date","email","textarea"].includes(String(field?.input)) ? String(field.input) : "text";
            return key && label ? [{ key, label, input }] : [];
          });
          return [component];
        });
        if (!name || !description || !components.length) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I couldn't build that yet because the feature needs a name, purpose, and at least one supported screen component.";
        const slugBase = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "rex-feature";
        const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
        let slug = slugBase;
        let suffix = 2;
        while (true) {
          const { data: exists } = await db.from("rex_dynamic_features").select("id").eq("user_id", rexWorkspace.userId).eq("slug", slug).maybeSingle();
          if (!exists) break;
          slug = (slugBase.slice(0, 42) + "-" + suffix++).slice(0, 55);
          if (suffix > 50) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I couldn't find an available route name for this feature.";
        }
        const blueprint = { version: 1, components };
        const { data: created, error } = await db.from("rex_dynamic_features").insert({
          user_id: rexWorkspace.userId, slug, name, description, blueprint, status: "published", version: 1, published_at: new Date().toISOString()
        }).select("id,name,slug").single();
        if (error || !created) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "The feature was not published because its secure save failed. Please try again.";
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I built and published **" + created.name + "** as a working, private Rex feature page. Its screen is rendered from approved components and its data is isolated to your account. Open it here:\n\n[[DESTINATION_LABEL:" + encodeURIComponent(created.name) + "]]\n[[GO:rex-feature-" + created.id + "]]";
      }
      if (openDynamicFeatureCall) {
        const featureId = String(openDynamicFeatureCall.args?.feature_id ?? "");
        const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
        const { data: feature } = await db.from("rex_dynamic_features").select("id,name").eq("id", featureId).eq("user_id", rexWorkspace.userId).eq("status", "published").maybeSingle();
        if (!feature) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I couldn't find that published feature in your own workspace.";
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Your feature is ready to open:\n\n[[DESTINATION_LABEL:" + encodeURIComponent(feature.name) + "]]\n[[GO:rex-feature-" + feature.id + "]]";
      }
      const createPersonalDestinationCall = parts.find(part => part.functionCall?.name === "create_personal_destination")?.functionCall;
      const openPersonalDestinationCall = parts.find(part => part.functionCall?.name === "open_personal_destination")?.functionCall;
      if (createPersonalDestinationCall) {
        const args = createPersonalDestinationCall.args ?? {};
        const name = String(args.name ?? "").trim().replace(/[<>]/g, "").slice(0, 80);
        const description = String(args.description ?? "").trim().slice(0, 500);
        const rawSections = Array.isArray(args.sections) ? args.sections.slice(0, 12) : [];
        const sections = rawSections.map((section: any) => ({
          title: String(section?.title ?? "").trim().replace(/[<>]/g, "").slice(0, 100),
          content: String(section?.content ?? "").trim().slice(0, 1200),
          items: Array.isArray(section?.items) ? section.items.slice(0, 12).map((item: unknown) => String(item).trim().slice(0, 180)).filter(Boolean) : [],
        })).filter((section: any) => section.title || section.content || section.items.length);
        if (!name || !description) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need a useful name and purpose before creating your personal workspace.";
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: created, error } = await (supabaseAdmin as any).from("rex_personal_destinations")
          .insert({ user_id: rexWorkspace.userId, name, description, layout: { sections } })
          .select("id,name")
          .single();
        if (error || !created) {
          const detail = error?.code === "23505" ? "A destination with that name already exists in your workspace." : "I couldn't save that personal workspace. Please try a different name.";
          return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + detail;
        }
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I've created and saved **" + created.name + "** in your personal workspace. Tap the destination button below to open it.\n\n[[DESTINATION_LABEL:" + encodeURIComponent(created.name) + "]]\n[[GO:rex-destination-" + created.id + "]]";
      }
      if (openPersonalDestinationCall) {
        const destinationId = String(openPersonalDestinationCall.args?.destination_id ?? "");
        const known = rexWorkspace.personalDestinations.find(destination => destination.id === destinationId);
        if (!known) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I couldn't match that to one of your saved personal destinations.";
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Your saved destination is ready. Tap the button below to open **" + known.name + "**.\n\n[[DESTINATION_LABEL:" + encodeURIComponent(known.name) + "]]\n[[GO:rex-destination-" + known.id + "]]";
      }
      const navigationCall = parts.find(part => part.functionCall?.name === "navigate_to")?.functionCall;
      const requestedDestination = navigationCall?.args?.destination;
      const requestedRecordId = navigationCall?.args?.record_id;
      const prepareCall = parts.find(part => part.functionCall?.name === "prepare_campaign")?.functionCall;
      const controlCall = parts.find(part => part.functionCall?.name === "control_campaign")?.functionCall;
      const controlAction = controlCall?.args?.action;
      const validateCall = parts.find(part => part.functionCall?.name === "validate_recipients")?.functionCall;
      const readChatCall = parts.find(part => part.functionCall?.name === "read_private_chat")?.functionCall;
      const sendChatCall = parts.find(part => part.functionCall?.name === "send_private_chat_message")?.functionCall;
      const workspaceReadCall = parts.find(part => part.functionCall?.name === "read_workspace_data")?.functionCall;
      const activeWorkspaceReadCall = parts.find(part => part.functionCall?.name === "read_active_workspace")?.functionCall;
      const exportActiveWorkspaceCall = parts.find(part => part.functionCall?.name === "export_active_workspace")?.functionCall;
      const exportWorkspaceCall = parts.find(part => part.functionCall?.name === "export_workspace_data")?.functionCall;
      const deleteMemoryCall = parts.find(part => part.functionCall?.name === "delete_memory_entry")?.functionCall;
      const updateWorkspaceSettingCall = parts.find(part => part.functionCall?.name === "update_workspace_setting")?.functionCall;
      const saveMemoryCall = parts.find(part => part.functionCall?.name === "save_memory_entry")?.functionCall;
      const writeCampaignContentCall = parts.find(part => part.functionCall?.name === "write_campaign_content")?.functionCall;
      const createPlannerItemCall = parts.find(part => part.functionCall?.name === "create_planner_item")?.functionCall;
      const createSnippetCall = parts.find(part => part.functionCall?.name === "create_snippet")?.functionCall;
      const manageSmartFillCall = parts.find(part => part.functionCall?.name === "manage_smart_fill")?.functionCall;
      // Workspace settings follow the same entitlement and validation rules as their native UI handlers.

      const allowedDestinations = new Set([
        ...NAVIGATION_DESTINATIONS.map(destination => destination.place)
      ]);
      const toolTags: string[] = [];
      if (typeof requestedDestination === "string" && allowedDestinations.has(requestedDestination)) {
        const recordId = typeof requestedRecordId === "string" && /^[0-9a-f-]{36}$/i.test(requestedRecordId) ? requestedRecordId : "";
        toolTags.push(
          requestedDestination === "tracker-run"
            ? (recordId ? "[[GO:tracker-run-" + recordId + "]]" : "[[GO:tracker]]")
            : requestedDestination === "tracker" && recordId
              ? "[[GO:tracker-run-" + recordId + "]]"
              : "[[GO:" + requestedDestination + "]]"
        );
      }
      if (validateCall) toolTags.push("[[REX_VALIDATE_RECIPIENTS]]");
      if (prepareCall) toolTags.push("[[REX_PREPARE_CAMPAIGN]]");
      if (controlAction === "pause" || controlAction === "resume" || controlAction === "stop") toolTags.push("[[REX_CONTROL_CAMPAIGN:" + controlAction + "]]");

      if (updateWorkspaceSettingCall) {
        const settingKey = String(updateWorkspaceSettingCall.args?.setting_key ?? "");
        const settingValue = String(updateWorkspaceSettingCall.args?.value ?? "").trim();
        const allowedSettings = new Set<string>(AI_SETTING_KEYS);
        if (!allowedSettings.has(settingKey) || (!settingValue && settingKey !== "rex.displayName")) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "That setting or value is not in Rex's approved settings registry.";
        const customizationSettings = new Set<string>(AI_CUSTOMIZATION_SETTING_KEYS);
        if (customizationSettings.has(settingKey)) {
          const { ensureBilling, entitlementsFor } = await import("@/server/billing.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin.auth.admin.getUserById(rexWorkspace.userId);
          if (error || !data?.user) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I could not verify your customization entitlement.";
          const billing = await ensureBilling(rexWorkspace.userId, data.user.created_at);
          const entitlements = await entitlementsFor(billing, data.user.email);
          if (!entitlements.customization) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Night Mode and interface customization require an eligible Studio subscription.";
        }
        const payload = encodeURIComponent(JSON.stringify({ settingKey, settingValue }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I’m updating **" + settingKey + "** to **" + settingValue + "**.\n\n[[REX_SETTING_UPDATE_NOW:" + payload + "]]";
      }
      if (deleteMemoryCall) {
        const memoryId = String(deleteMemoryCall.args?.memory_id ?? "").trim();
        if (!/^[0-9a-f-]{36}$/i.test(memoryId)) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need the exact saved memory ID from your own memory records before I can delete it.";
        const payload = encodeURIComponent(JSON.stringify({ memoryId }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I am deleting this exact saved Rex memory entry: " + memoryId + ". This deletes only that saved memory entry.\n\n[[REX_MEMORY_DELETE_NOW:" + payload + "]]";
      }
      if (manageSmartFillCall) {
        const action = String(manageSmartFillCall.args?.action ?? "");
        const name = String(manageSmartFillCall.args?.name ?? "").trim().slice(0, 80);
        if (!["save_current_recipients","load_saved_list","export_saved_list","delete_saved_list"].includes(action) || !name) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need a valid Smart Fill operation and exact list name.";
        const payload = encodeURIComponent(JSON.stringify({ action, name }));
        const label = action === "save_current_recipients" ? "save the currently loaded recipient list" : action === "load_saved_list" ? "load the saved Smart Fill list into the active recipient workspace" : action === "export_saved_list" ? "export the saved Smart Fill list" : "delete the saved Smart Fill list";
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I am going to " + label + " named **" + name + "**.\n\n[[REX_SMART_FILL_NOW:" + payload + "]]";
      }
      if (createSnippetCall) {
        const title = String(createSnippetCall.args?.title ?? "").trim().slice(0, 120);
        const subject = String(createSnippetCall.args?.subject ?? "").trim().slice(0, 200);
        const body = String(createSnippetCall.args?.body ?? "").trim().slice(0, 4_000);
        const rawCategory = String(createSnippetCall.args?.category ?? "friendly");
        const category = ["direct","friendly","partnership","followup","value"].includes(rawCategory) ? rawCategory : "friendly";
        if (!title || !body) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need a title, subject and complete message body before saving a Snippet.";
        const payload = encodeURIComponent(JSON.stringify({ title, subject, body, category }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I prepared the exact content for your Snippets library. I am saving it as a Snippet—not a Planner item or Campaign Template.\n\nTitle: " + title + "\n\nSubject: " + subject + "\n\n" + body + "\n\n[[REX_SNIPPET_CREATE_NOW:" + payload + "]]";
      }
      if (createPlannerItemCall) {
        const kind = createPlannerItemCall.args?.kind === "Plan" || createPlannerItemCall.args?.kind === "Template" ? createPlannerItemCall.args.kind : "Note";
        const title = String(createPlannerItemCall.args?.title ?? "").trim().slice(0, 200);
        const body = String(createPlannerItemCall.args?.body ?? "").trim().slice(0, 4_000);
        if (!title || !body) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need both a title and content before I can prepare a Planner item.";
        const payload = encodeURIComponent(JSON.stringify({ kind, title, body }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I’m adding this " + kind.toLowerCase() + " to your Planner.\n\nTitle: " + title + "\n\n" + body + "\n\n[[REX_PLANNER_CREATE_NOW:" + payload + "]]";
      }
      if (writeCampaignContentCall) {
        const slot = writeCampaignContentCall.args?.template_slot === "B" ? "B" : "A";
        const subject = String(writeCampaignContentCall.args?.subject ?? "").trim().slice(0, 200);
        const body = String(writeCampaignContentCall.args?.body ?? "").trim().slice(0, 2_000);
        if (!body.trim()) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need an email body before I can prepare a template update. A subject is optional when you ask to leave it blank.";
        const payload = encodeURIComponent(JSON.stringify({ slot, subject, body }));
        const subjectDisplay = subject ? "Subject: " + subject + "\n\n" : "";
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I wrote the email content for Template " + slot + ".\n\n" + subjectDisplay + body + "\n\n[[REX_TEMPLATE_WRITE_NOW:" + payload + "]]" + (prepareCall ? "\n\n[[REX_PREPARE_CAMPAIGN]]" : "");
      }
      if (saveMemoryCall) {
        const category = String(saveMemoryCall.args?.category ?? "context").trim().slice(0, 40);
        const content = String(saveMemoryCall.args?.content ?? "").trim().slice(0, 1800);
        if (!content) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Tell me the exact fact or preference you want me to remember.";
        const payload = encodeURIComponent(JSON.stringify({ category, content }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I am saving this for future Rex conversations. Category: " + category + ".\n\n" + content + "\n\nI am saving this memory now.\n\n[[REX_MEMORY_SAVE_NOW:" + payload + "]]";
      }
      if (activeWorkspaceReadCall) {
        const allowedAreas = new Set(["campaign_summary","recipients","drafts","sending_capacity","campaign_runs","activity","planner","smart_fill_history"]);
        const requestedAreas: string[] = Array.isArray(activeWorkspaceReadCall.args?.areas)
          ? (activeWorkspaceReadCall.args.areas as unknown[]).filter((area: unknown): area is string => typeof area === "string" && allowedAreas.has(area))
          : [];
        const areas: string[] = [...new Set(requestedAreas)];
        if (!areas.length) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Tell me which active workspace details you want me to inspect, such as campaign progress, recipients, drafts, sending capacity, or recent activity.";
        const payload = encodeURIComponent(JSON.stringify({ areas }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can inspect these live workspace areas: " + areas.map((area: string) => area.replaceAll("_", " ")).join(", ") + ". This is a read-only inspection of your signed-in workspace. I am checking these areas now.\n\n[[REX_ACTIVE_WORKSPACE_READ_NOW:" + payload + "]]";
      }
      if (exportActiveWorkspaceCall) {
        const allowedAreas = new Set(["campaign_summary","recipients","drafts","sending_capacity","campaign_runs","activity","planner","smart_fill_history"]);
        const requestedAreas: string[] = Array.isArray(exportActiveWorkspaceCall.args?.areas)
          ? (exportActiveWorkspaceCall.args.areas as unknown[]).filter((area: unknown): area is string => typeof area === "string" && allowedAreas.has(area))
          : [];
        const areas: string[] = [...new Set(requestedAreas)];
        const format = exportActiveWorkspaceCall.args?.format === "json" ? "json" : "csv";
        if (!areas.length) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "Tell me which live workspace data areas you want exported.";
        const payload = encodeURIComponent(JSON.stringify({ areas, format }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can export these live workspace areas: " + areas.map((area: string) => area.replaceAll("_", " ")).join(", ") + " as " + format.toUpperCase() + ". I am exporting the requested owner-scoped data now.\n\n[[REX_ACTIVE_WORKSPACE_EXPORT_NOW:" + payload + "]]";
      }
      if (exportWorkspaceCall) {
        const domain = String(exportWorkspaceCall.args?.domain ?? "");
        const recordId = typeof exportWorkspaceCall.args?.record_id === "string" ? String(exportWorkspaceCall.args.record_id) : "";
        const requestedLimit = Number(exportWorkspaceCall.args?.limit ?? 100);
        const limit = Math.max(1, Math.min(100, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 100));
        const format = exportWorkspaceCall.args?.format === "json" ? "json" : "csv";
        const allowedDomains = new Set(["campaigns","campaign_recipients","delivery_history","send_events","gmail_profiles","gmail_usage"]);
        if (!allowedDomains.has(domain)) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can't export that data category because it is not in my approved workspace data registry.";
        const payload = encodeURIComponent(JSON.stringify({ domain, recordId, limit, format }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can export up to " + limit + " records from your " + domain.replaceAll("_", " ") + " data as " + format.toUpperCase() + ". This is scoped to your signed-in account. I am exporting the requested owner-scoped records now.\n\n[[REX_WORKSPACE_EXPORT_NOW:" + payload + "]]";
      }
      if (workspaceReadCall) {
        const domain = String(workspaceReadCall.args?.domain ?? "");
        const recordId = typeof workspaceReadCall.args?.record_id === "string" ? String(workspaceReadCall.args.record_id) : "";
        const requestedLimit = Number(workspaceReadCall.args?.limit ?? 30);
        const limit = Math.max(1, Math.min(100, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 30));
        const allowedDomains = new Set(["campaigns","campaign_recipients","delivery_history","send_events","gmail_profiles","gmail_usage"]);
        if (!allowedDomains.has(domain)) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can't inspect that data category because it is not in my approved workspace data registry.";
        const payload = encodeURIComponent(JSON.stringify({ domain, recordId, limit }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I am reading your " + domain.replaceAll("_", " ") + " records from your signed-in account now.\n\n[[REX_WORKSPACE_READ_NOW:" + payload + "]]";
      }
      if (readChatCall) {
        const contactName = typeof readChatCall.args?.contact_name === "string"
          ? String(readChatCall.args.contact_name).trim().replace(/^@/, "").slice(0, 80)
          : "";
        const requestedLimit = Number(readChatCall.args?.limit ?? 15);
        const limit = Math.max(1, Math.min(30, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 15));
        const payload = encodeURIComponent(JSON.stringify({ contactName, limit }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I am reading your own connected Private Chat messages. This will inspect " +
          (contactName ? "the conversation with " + contactName : "your recent connected conversations") +
          " (up to " + limit + " messages). I am reading these owner-authorised conversations now; no messages will be changed.\n\n[[REX_CHAT_READ_NOW:" + payload + "]]";
      }
      if (sendChatCall) {
        const recipient = String(sendChatCall.args?.recipient ?? "").trim().replace(/^@/, "");
        const message = String(sendChatCall.args?.message ?? "").trim().slice(0, 4000);
        if (recipient.length < 2 || !message) return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I need an exact connected contact name or @username and the message text before I can prepare it.";
        const payload = encodeURIComponent(JSON.stringify({ recipient, body: message }));
        return (reply ? sanitizeAssistantReply(reply) + "\n\n" : "") + (collectedMarkers.length ? collectedMarkers.join("\n") + "\n\n" : "") + "I can send this Private Chat message to the exact connected contact **" + recipient + "**. I have not looked up the contact or sent anything yet. Review the exact message and tap Approve & Send to authorize the lookup and send.\n\nMessage: " + message + "\n\n[[REX_CHAT_APPROVAL:" + payload + "]]";
      }
      if (toolTags.length) return [reply, ...toolTags].filter(Boolean).join("\n\n");
      if (reply) return sanitizeAssistantReply(reply);
    } catch (error) {
      const aborted =
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError");

      if (aborted) {
        onFailure(`Request timed out while waiting for Gemini [model: ${model}].`);
        console.warn(`[Rex] Gemini ${model} request timed out.`);
      } else {
        const message = error instanceof Error ? error.message : String(error);
        onFailure(`Network/request error from Gemini [model: ${model}]: ${message.slice(0, 300)}`);
        console.error(`[Rex] Gemini ${model} request failed:`, error);
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return null;
}


/* =================================================
   RESPONSE SANITIZATION
================================================= */

function sanitizeAssistantReply(reply: string): string {

  // Only allow navigation commands supported
  // by the existing frontend component.

  const allowedShow = new Set([
    "connect",
    "disconnect",
    "identify",
    "settings",
    "prepare",
    "start",
    "review",
  ]);

  const allowedGo = new Set([
    "workspace", "workspace-menu", "logout", "recipients", "recipient-valid", "recipient-duplicate", "recipient-risky",
    "campaign-execution", "campaign-progress", "connect-gmail", "appearance",
    "support", "admin", "activity", "notifications-bell", "radar",
    "monitor", "vault", "quarantine", "snippets", "planner", "tracker",
    "tracker-skipped", "tracker-failed", "tracker-completed", "tracker-paused", "tracker-running","tracker-today", "activity-campaign", "activity-system",
    "smartfill", "sending", "studio", "rex-studio", "hotspot", "protection",
    "notifications", "subscription", "upgrade", "scope", "history",
    "tools", "settings", "chat", "chat-settings", "tour", "learn-more", "privacy", "terms",
    "appeals", "settings-walkthrough", "settings-subscription", "settings-tools", "settings-interface", "settings-night-mode-light", "settings-smart-fill-history", "settings-campaign-protection", "settings-notifications", "settings-export-data", "settings-clear-cache", "settings-erase-data", "account", "erase-data", "reset-workspace", "clear-cache", "export-data", "snippets-add", "rex-monitor", "night-mode", "gmail-profiles", "delay-settings", "templates", "rex-memory",
  ]);
  const goAliases: Record<string, string> = {
    customization: "studio", customize: "studio", appearance: "studio",
    "rex-studio": "rex-studio", rexstudio: "rex-studio",
    styling: "studio", "wheel-customization": "studio", wheel: "studio",
    theme: "studio", colors: "studio", colour: "studio", colours: "studio",
    color: "studio", "night-mode": "night-mode", "dark-mode": "night-mode",
    "activity-log": "activity", "send-history": "activity",
    "24-hour-tracker": "tracker", "gmail-tracker": "tracker",
    "sending-tracker": "tracker", "quarantine-vault": "quarantine",
    "risky-emails": "quarantine", "support-appeals": "support",
    "support-center": "support", "notification-settings": "notifications",
    "sound-settings": "notifications", "smart-fill": "smartfill",
    "live-monitor": "monitor", "campaign-monitor": "rex-monitor",
    "campaign-protection": "protection", "send-protection": "protection",
    "plan": "upgrade", "plans": "upgrade", "billing": "subscription",
    "account-settings": "settings", "general-settings": "settings",
  };

  let showCount = 0;
  let goCount = 0;

  // Never render model-invented approval controls. Real cards are emitted
  // only by the server's structured, supported operation handlers.
  reply = reply.replace(/\[\[(?:APPROVE_[A-Z0-9_]+|REX_[A-Z0-9_]+)(?::[^\]]*)?\]\]/gi, "");
  return reply.replace(
    /\[\[(SHOW|GO):([a-z0-9-]+)\]\]/gi,
    (match, type: string, rawId: string) => {

      const raw = rawId.toLowerCase();
      const id = goAliases[raw] ?? raw;
      const action = type.toUpperCase();

      if (action === "SHOW") {
        if (!allowedShow.has(id) || showCount >= 1) {
          return "";
        }

        showCount++;
        return `[[SHOW:${id}]]`;
      }

      if (action === "GO") {
        const dynamicCampaignRun = /^tracker-run-[0-9a-f-]{36}$/i.test(id);
        const dynamicFeature = /^rex-feature-[0-9a-f-]{36}$/i.test(id);
        const dynamicDestination = /^rex-destination-[0-9a-f-]{36}$/i.test(id);
        if ((!allowedGo.has(id) && !dynamicCampaignRun && !dynamicFeature && !dynamicDestination) || goCount >= 1) {
          return "";
        }

        goCount++;
        return `[[GO:${id}]]`;
      }

      return "";
    },
  ).trim();
}
