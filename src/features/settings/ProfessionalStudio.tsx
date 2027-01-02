import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Archive, Inbox, Mail, MailOpen, RefreshCw, Search, Send, ShieldAlert, Trash2, AlertTriangle, Reply, X } from "lucide-react";
import type { GmailProfile } from "@/lib/gmail.functions";
import type { NotificationKind } from "@/features/settings/settings";
import { getProfessionalFolderCounts, getProfessionalMessage, listProfessionalMessages, replyProfessionalMessage, updateProfessionalMessages } from "@/lib/professional-mailbox.functions";

type Folder = "Inbox" | "Sent" | "Drafts" | "Spam" | "All Mail" | "Trash";
type MailRow = { profileId: string; accountEmail: string; id: string; threadId: string; from: string; subject: string; date: string; snippet: string; unread: boolean; isBounce: boolean };
type MailDetail = MailRow & { to: string; body: string; messageIdHeader: string; references: string };

const folders: { name: Folder; icon: typeof Inbox }[] = [
  { name: "Inbox", icon: Inbox }, { name: "Sent", icon: Send },
  { name: "Drafts", icon: Mail }, { name: "Spam", icon: ShieldAlert },
  { name: "All Mail", icon: Archive }, { name: "Trash", icon: Trash2 },
];

type MailboxCache = { savedAt: number; messages: MailRow[]; total: number; unread: number; loaded: number; searchActive: boolean; hasMore: boolean; nextOffset: number };
function mailboxCacheKey(profileId: string, folder: Folder, query: string) {
  return "elite:mailbox:v3:" + profileId + ":" + folder + ":" + query.trim().toLowerCase();
}
/** Gmail-style row date: time today, "Yesterday", weekday this week, else a short date. */
function formatMailDate(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  const date = new Date(parsed);
  const now = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (dayDiff === 0) return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff > 1 && dayDiff < 7) return date.toLocaleDateString([], { weekday: "short" });
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

// How long a remembered folder stays "fresh" before a background refresh.
// Within this window switching folders is instant with no network call at
// all; after it, the remembered copy shows instantly while Gmail refreshes
// quietly in the background (the way Gmail itself behaves).
const MEMORY_FRESH_MS = 5 * 60_000;
function readMailboxCache(key: string): MailboxCache | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw) as MailboxCache;
    if (!Array.isArray(value.messages) || typeof value.savedAt !== "number") return null;
    return value;
  } catch { return null; }
}
function writeMailboxCache(key: string, value: MailboxCache) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); }
  catch {
    try { window.localStorage.removeItem(key); window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
  }
}

export type MailboxRexContext = {
  profileId: string;
  folder: string;
  selectedIds: string[];
  selectedCount: number;
  openMessageId: string | null;
  folderTotal: number;
  unreadCount: number;
  loadedCount: number;
  updatedAt: number;
};

export function ProfessionalStudio({ profiles, onBack, onMailboxContextChange, onNotify }: {
  profiles: GmailProfile[];
  onBack: () => void;
  onNotify?: (message: string, kind: NotificationKind) => void;
  // Publishes the live folder + selection so Rex can prepare a mailbox
  // approval card for exactly what the owner selected here. Read-only:
  // Rex still cannot move/delete anything until the owner taps Approve.
  onMailboxContextChange?: (context: MailboxRexContext) => void;
}) {
  const [profileId, setProfileId] = useState("__all__");
  const [folder, setFolder] = useState<Folder>("Inbox");
  const [query, setQuery] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [selected, setSelected] = useState<MailDetail | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionProgress, setActionProgress] = useState<{ label: string; percent: number | null; done: number; total: number } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const requestSequenceRef = useRef(0);
  // In-memory mailbox memory: every folder/search visited this session stays
  // here, so switching back shows it instantly — no spinner, no reload from
  // the beginning. Only the folder the user is looking at is ever fetched.
  const memoryRef = useRef(new Map<string, MailboxCache>());
  const activeKeyRef = useRef("");
  // Latest rendered list, so background refreshes/appends never resurrect
  // stale rows from a closure.
  const messagesRef = useRef<MailRow[]>([]);
  const inFlightRef = useRef(new Set<string>());
  // Remember known Inbox message IDs per connected Gmail account so background
  // refreshes notify only for genuinely new arrivals, not the initial mailbox load.
  const knownIncomingIdsRef = useRef(new Map<string, Set<string>>());

  const isAllInboxes = profileId === "__all__";
  const activeProfile = useMemo(() => profiles.find((profile) => profile.id === profileId), [profiles, profileId]);
  const [messages, setMessages] = useState<MailRow[]>([]);
  const [mailboxStats, setMailboxStats] = useState({ total: 0, unread: 0, loaded: 0, searchActive: false });
  // Gmail sidebar numbers for EVERY folder (total + unread), refreshed from
  // Gmail directly — independent of which folder is open or how much of it
  // has been scrolled into memory.
  const [folderCounts, setFolderCounts] = useState<Record<string, { total: number; unread: number }>>({});
  const folderCountsBusyRef = useRef(false);
  async function refreshFolderCounts() {
    if (!profileId || folderCountsBusyRef.current) return;
    folderCountsBusyRef.current = true;
    try {
      const result = await getProfessionalFolderCounts({ data: { profileId } });
      if (result?.counts) setFolderCounts(result.counts);
    } catch { /* keep last known counts; the message list itself still loads */ }
    finally { folderCountsBusyRef.current = false; }
  }
  const [loading, setLoading] = useState(false);

  function remember(key: string, value: MailboxCache) {
    memoryRef.current.set(key, value);
    writeMailboxCache(key, value);
  }

  function recall(key: string): MailboxCache | null {
    return memoryRef.current.get(key) ?? readMailboxCache(key);
  }

  async function loadMessages(offset = 0, append = false, force = false) {
    if (!profileId) {
      setMessages([]);
      messagesRef.current = [];
      setMailboxStats({ total: 0, unread: 0, loaded: 0, searchActive: false });
      setHasMore(false);
      setNextOffset(0);
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    const cacheKey = mailboxCacheKey(profileId, folder, query);
    const flightKey = cacheKey + ":" + offset + ":" + (append ? "append" : "first");
    if (inFlightRef.current.has(flightKey)) return; // never fetch twice at once
    const cached = recall(cacheKey);
    // Fresh remembered folder + not a manual refresh: show it instantly and
    // skip the network entirely. This is what makes folder switching feel
    // like Gmail instead of reloading from the beginning every time.
    if (!append && !force && cached && Date.now() - cached.savedAt < MEMORY_FRESH_MS) {
      setMessages(cached.messages);
      messagesRef.current = cached.messages;
      if (folder === "Inbox" && !query && !knownIncomingIdsRef.current.has(profileId)) {
        knownIncomingIdsRef.current.set(profileId, new Set(cached.messages.map((message) => `${message.profileId}:${message.id}`)));
      }
      setMailboxStats({ total: cached.total, unread: cached.unread, loaded: cached.loaded, searchActive: cached.searchActive });
      setHasMore(cached.hasMore);
      setNextOffset(cached.nextOffset);
      setLoading(false);
      return;
    }
    inFlightRef.current.add(flightKey);
    const requestSequence = ++requestSequenceRef.current;
    if (append) setLoadingMore(true);
    else {
      if (!cached) setLoading(true);
      else setLoading(false);
      setHasMore(cached?.hasMore ?? false);
      setNextOffset(cached?.nextOffset ?? 0);
    }
    setError("");
    try {
      const result = await listProfessionalMessages({ data: { profileId, folder, query, offset } });
      // Ignore late responses from a folder/account/search that is no longer active.
      if (requestSequence !== requestSequenceRef.current) return;
      if (isAllInboxes && result.skippedAccounts?.length) {
        setNotice(`Some accounts were skipped because their mailbox credentials are missing or unavailable: ${result.skippedAccounts.map((item) => item.email).join(", ")}. Add or verify each account's Google App Password in Inbox Cleanup to include it.`);
      }
      if (!append && folder === "Inbox" && !query) {
        const known = knownIncomingIdsRef.current.get(profileId);
        if (known) {
          const arrivals = result.messages.filter((message) => !known.has(`${message.profileId}:${message.id}`));
          for (const message of result.messages) known.add(`${message.profileId}:${message.id}`);
          if (arrivals.length > 0) {
            onNotify?.(`Professional Inbox: ${arrivals.length} new email${arrivals.length === 1 ? "" : "s"} received in ${activeProfile?.email ?? "your connected Gmail account"}.`, "professionalInboxIncoming");
          }
        } else {
          knownIncomingIdsRef.current.set(profileId, new Set(result.messages.map((message) => `${message.profileId}:${message.id}`)));
        }
      }
      const base = append ? messagesRef.current : [];
      // A fresh first-page response is authoritative: do not re-append cached
      // rows that Gmail has since moved, deleted, or removed from this folder.
      // Cached rows remain visible while this background refresh is in flight.
      const merged = append
        ? [...base, ...result.messages.filter((item) => !base.some((existing) => existing.profileId === item.profileId && existing.id === item.id))]
        : result.messages;
      setMessages(merged);
      messagesRef.current = merged;
      const loaded = append ? Math.max(merged.length, offset + result.loaded) : result.loaded;
      const more = result.hasMore;
      const next = result.nextOffset;
      const stats = { total: result.total, unread: result.unread, loaded, searchActive: result.searchActive };
      setMailboxStats(stats);
      setHasMore(more);
      setNextOffset(next);
      remember(cacheKey, { savedAt: Date.now(), messages: merged, ...stats, hasMore: more, nextOffset: next });
    } catch (reason) {
      if (requestSequence !== requestSequenceRef.current) return;
      setError(reason instanceof Error ? reason.message : "Mailbox could not be loaded.");
      // Keep the last locally cached mailbox visible if Gmail is temporarily unavailable.
      if (!append && !cached) setMessages([]);
    } finally {
      inFlightRef.current.delete(flightKey);
      // Always clear the spinner for this request. When a newer request has
      // superseded this one, the newer request owns the spinner state, so
      // only clear the flag this request set — otherwise switching folders
      // mid-load leaves "Loading messages…" stuck on screen forever.
      if (append) setLoadingMore(false);
      else setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchDraft), 350);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  // Credential-skip notices are useful, but should not keep taking up
  // valuable mobile mailbox space after the user has read them.
  useEffect(() => {
    if (!notice.startsWith("Some accounts were skipped because their mailbox credentials")) return;
    const timer = window.setTimeout(() => setNotice((current) => current.startsWith("Some accounts were skipped because their mailbox credentials") ? "" : current), 9000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    activeKeyRef.current = profileId ? mailboxCacheKey(profileId, folder, query) : "";
    setSelectedIds([]); setSelected(null); setNotice(""); setError("");
    setLoadingMore(false);
    const key = activeKeyRef.current;
    const cached = key ? recall(key) : null;
    if (cached) {
      // Instant: show the remembered folder right away, before any network.
      setMessages(cached.messages);
      messagesRef.current = cached.messages;
      if (folder === "Inbox" && !query && !knownIncomingIdsRef.current.has(profileId)) {
        knownIncomingIdsRef.current.set(profileId, new Set(cached.messages.map((message) => `${message.profileId}:${message.id}`)));
      }
      setMailboxStats({ total: cached.total, unread: cached.unread, loaded: cached.loaded, searchActive: cached.searchActive });
      setHasMore(cached.hasMore);
      setNextOffset(cached.nextOffset);
      setLoading(false);
    } else {
      setMessages([]);
      messagesRef.current = [];
      setMailboxStats({ total: 0, unread: 0, loaded: 0, searchActive: Boolean(query) });
      setHasMore(false);
      setNextOffset(0);
    }
    // Manual refresh (refreshKey) always forces a fetch; a plain folder
    // switch only fetches when the remembered copy is missing or stale —
    // and then it refreshes quietly behind the remembered messages.
    void loadMessages(0, false, refreshKey > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, folder, refreshKey, query]);

  // Quiet background refresh of the visible folder only, every minute —
  // the way Gmail keeps the open folder current. Remembered folders are
  // never re-fetched here, so switching between them stays instant. Coming
  // back to the app (visibility) refreshes immediately instead of waiting.
  useEffect(() => {
    if (!profileId) return;
    void refreshFolderCounts();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadMessages(0, false, true);
      void refreshFolderCounts();
    }, 60_000);
    const onVisible = () => {
      if (!document.hidden) {
        void loadMessages(0, false, true);
        void refreshFolderCounts();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, folder, query]);

  // Publish the live selection to the workspace so Rex receives the exact
  // folder + selected Gmail IDs. This is what lets "move these to Trash"
  // in Rex prepare the mailbox approval card for this selection.
  useEffect(() => {
    if (!onMailboxContextChange) return;
    onMailboxContextChange({
      profileId,
      folder,
      selectedIds: [...selectedIds],
      selectedCount: selectedIds.length,
      openMessageId: selected?.id ?? null,
      folderTotal: mailboxStats.total,
      unreadCount: mailboxStats.unread,
      loadedCount: Math.min(mailboxStats.loaded, mailboxStats.total),
      updatedAt: Date.now(),
    });
  }, [onMailboxContextChange, profileId, folder, selectedIds, selected, mailboxStats.total, mailboxStats.unread, mailboxStats.loaded]);

  async function openMessage(message: MailRow) {
    setBusy(true); setError(""); setNotice("");
    // Show the message instantly from the preview already on screen, then
    // fill in the full body when Gmail answers — like tapping in Gmail,
    // where the message is just there instead of a blank wait.
    setSelected({ ...message, to: "", body: "", messageIdHeader: "", references: "" });
    try {
      const detail = await getProfessionalMessage({ data: { profileId: message.profileId, folder, messageId: message.id } });
      setSelected({ ...message, ...detail });
      const wasUnread = message.unread;
      setMessages((current) => current.map((item) => item.profileId === message.profileId && item.id === message.id ? { ...item, unread: false } : item));
      messagesRef.current = messagesRef.current.map((item) => item.profileId === message.profileId && item.id === message.id ? { ...item, unread: false } : item);
      if (wasUnread) {
        // Opening marks the message read in Gmail (server-side), so the
        // unread number drops instantly here too — and the remembered
        // folder copy is updated so switching away and back stays correct.
        setMailboxStats((stats) => ({ ...stats, unread: Math.max(0, stats.unread - 1) }));
        setFolderCounts((counts) => {
          const current = counts[folder];
          return current ? { ...counts, [folder]: { ...current, unread: Math.max(0, current.unread - 1) } } : counts;
        });
        const cacheKey = mailboxCacheKey(profileId, folder, query);
        const cached = memoryRef.current.get(cacheKey);
        if (cached) {
          const updatedCache = { ...cached, unread: Math.max(0, cached.unread - 1), messages: cached.messages.map((item) => item.profileId === message.profileId && item.id === message.id ? { ...item, unread: false } : item) };
          memoryRef.current.set(cacheKey, updatedCache);
          writeMailboxCache(cacheKey, updatedCache);
        }
      }
      setReply("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Message could not be opened."); }
    finally { setBusy(false); }
  }

  async function sendReply() {
    if (!selected || !reply.trim()) return;
    setReplyBusy(true); setError(""); setNotice("");
    try {
      await replyProfessionalMessage({ data: { profileId: selected.profileId, folder, messageId: selected.id, body: reply } });
      setNotice("Reply sent successfully.");
      onNotify?.(`Professional Inbox: your reply was sent from ${selected.accountEmail}.`, "professionalInboxReplySent");
      setReply("");
      setSelected(null);
      setRefreshKey((value) => value + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Reply could not be sent."); }
    finally { setReplyBusy(false); }
  }

  function selectDetectedBounces() {
    const bounceIds = messages.filter((message) => message.isBounce).map((message) => message.id);
    setSelectedIds((current) => [...new Set([...current, ...bounceIds])]);
    setNotice(bounceIds.length
      ? `Selected ${bounceIds.length} confirmed bounce-back message(s) currently loaded. Review the selection before moving anything.`
      : "No confirmed bounce-back messages were found in the messages currently loaded. Load more messages or refresh to check again.");
  }

  function changeProfile(id: string) { setProfileId(id); setSelected(null); setSelectedIds([]); setError(""); setNotice(""); }
  function changeFolder(name: Folder) { setFolder(name); setSelected(null); setSelectedIds([]); setError(""); setNotice(""); }

  async function runMailboxAction(action: "read" | "unread" | "trash" | "restore" | "delete" | "emptyTrash" | "markAllRead" | "trashAll" | "deleteAll") {
    const wholeFolder = action === "emptyTrash" || action === "markAllRead" || action === "trashAll" || action === "deleteAll";
    if (!profileId || actionBusy || (!wholeFolder && selectedIds.length === 0)) return;
    if ((action === "delete" || action === "emptyTrash" || action === "deleteAll") && !window.confirm(action === "emptyTrash" || action === "deleteAll" ? "Permanently delete everything currently in Trash? This cannot be undone." : "Permanently delete the selected messages? This cannot be undone.")) return;
    if (action === "trashAll" && !window.confirm("Move EVERY message currently in " + folder + " (" + mailboxStats.total + " emails) to Trash? This runs in batches until the folder is empty. You can restore them from Trash later.")) return;
    setActionBusy(true); setError(""); setNotice("");
    setActionProgress({ label: "Preparing Gmail action", percent: 0, done: 0, total: wholeFolder ? mailboxStats.total : selectedIds.length });
    // Safety timeout: if Gmail/the network ever stalls, stop waiting after
    // 120s with a clear message instead of hanging forever with every
    // button greyed out. The server action also stops itself at 90s.
    const timeoutId = window.setTimeout(() => {
      setActionBusy(false);
      setError("This is taking too long. Gmail may still finish in the background — tap the refresh button to check the folder.");
    }, 120_000);
    // Instant-live updates: as soon as Gmail confirms each batch, update
    // the screen right away — moved/deleted rows disappear, read/unread
    // flips, the selection clears, and the counts adjust — instead of
    // waiting for a slow reload that left moved mail sitting selected.
    const leavesFolder = action === "trash" || action === "delete" || action === "restore" || action === "emptyTrash" || action === "trashAll" || action === "deleteAll";
    const applyInstantly = (messageIds: string[]) => {
      const idSet = new Set(messageIds);
      if (action === "emptyTrash" || action === "deleteAll" || action === "trashAll") {
        setMessages([]); messagesRef.current = [];
        setMailboxStats((s) => ({ ...s, total: 0, unread: 0, loaded: 0 }));
      } else if (leavesFolder) {
        const next = messagesRef.current.filter((m) => !idSet.has(m.id));
        const removedUnread = messagesRef.current.filter((m) => idSet.has(m.id) && m.unread).length;
        setMessages(next); messagesRef.current = next;
        setMailboxStats((s) => ({
          ...s,
          total: Math.max(0, s.total - messageIds.length),
          unread: Math.max(0, s.unread - removedUnread),
          loaded: Math.max(0, s.loaded - messageIds.length),
        }));
      } else if (action === "read" || action === "markAllRead") {
        const next = messagesRef.current.map((m) => idSet.has(m.id) ? { ...m, unread: false } : m);
        const wasUnread = messagesRef.current.filter((m) => idSet.has(m.id) && m.unread).length;
        setMessages(next); messagesRef.current = next;
        setMailboxStats((s) => ({ ...s, unread: Math.max(0, s.unread - wasUnread) }));
      } else if (action === "unread") {
        const next = messagesRef.current.map((m) => idSet.has(m.id) ? { ...m, unread: true } : m);
        const wasRead = messagesRef.current.filter((m) => idSet.has(m.id) && !m.unread).length;
        setMessages(next); messagesRef.current = next;
        setMailboxStats((s) => ({ ...s, unread: s.unread + wasRead }));
      }
      setSelectedIds((current) => current.filter((id) => !idSet.has(id)));
      setSelected((current) => (current && idSet.has(current.id) && leavesFolder ? null : current));
    };
    try {
      // Whole-folder moves loop server-side batches until the folder is
      // empty (or Gmail stalls). One server call handles the loop for
      // trashAll/deleteAll/emptyTrash; selected actions chunk by 100 here.
      if (action === "trashAll" || action === "deleteAll" || action === "emptyTrash") {
        setActionProgress({ label: action === "emptyTrash" || action === "deleteAll" ? "Permanently deleting messages from Trash" : "Moving messages to Trash", percent: null, done: 0, total: mailboxStats.total });
        setNotice("Moving the whole folder in batches — this can take a few minutes for thousands of messages. Keep this screen open…");
        const result = await updateProfessionalMessages({ data: { profileId, folder, messageIds: [], action } }) as { updated?: number; remaining?: number; verified?: boolean };
        setActionProgress({ label: result.verified ? "Gmail confirmed the whole-folder action" : "Gmail batch paused — partial progress saved", percent: result.verified ? 100 : (mailboxStats.total > 0 ? Math.min(99, Math.round(((result.updated ?? 0) / mailboxStats.total) * 100)) : null), done: result.updated ?? 0, total: mailboxStats.total });
        if (result.verified) {
          applyInstantly([]);
          setNotice(action === "trashAll"
            ? "Done — " + (result.updated ?? 0) + " message(s) moved to Trash. The folder is now empty."
            : "Gmail confirmed Trash is empty. " + (result.updated ?? 0) + " message(s) permanently deleted.");
        } else {
          setNotice("Progress saved — " + (result.updated ?? 0) + " message(s) done, " + (result.remaining ?? 0) + " remain in " + folder + ". Tap the same button again to continue safely.");
        }
        setSelectedIds([]);
        setSelected(null);
        setRefreshKey((value) => value + 1);
        return;
      }
      const chunks = action === "markAllRead"
        ? [selectedIds]
        : Array.from({ length: Math.ceil(selectedIds.length / 100) }, (_, index) => selectedIds.slice(index * 100, (index + 1) * 100));
      const results = [];
      setActionProgress({ label: "Processing selected messages", percent: 0, done: 0, total: selectedIds.length });
      for (let index = 0; index < chunks.length; index += 1) {
        const messageIds = chunks[index]!;
        const doneCount = index * 100;
        setNotice(action === "markAllRead"
          ? "Working on the whole folder in Gmail…"
          : `Moving ${Math.min(doneCount + messageIds.length, selectedIds.length)} of ${selectedIds.length} message(s)…`);
        setActionProgress({ label: action === "delete" ? "Deleting selected messages" : action === "trash" ? "Moving selected messages to Trash" : action === "restore" ? "Restoring selected messages" : "Updating selected messages", percent: Math.round((doneCount / selectedIds.length) * 100), done: doneCount, total: selectedIds.length });
        const chunkResult = await updateProfessionalMessages({ data: { profileId, folder, messageIds, action } });
        results.push(chunkResult);
        // Gmail has confirmed this batch — reflect it on screen instantly.
        // For whole-folder actions the server reports how many it updated;
        // the forced recount below then makes the numbers exact.
        if (action !== "markAllRead") applyInstantly(messageIds);
        const completedCount = Math.min(doneCount + messageIds.length, selectedIds.length);
        setActionProgress({ label: "Gmail confirmed " + completedCount.toLocaleString() + " of " + selectedIds.length.toLocaleString() + " messages", percent: Math.round((completedCount / selectedIds.length) * 100), done: completedCount, total: selectedIds.length });
      }
      const result = {
        updated: results.reduce((sum, item) => sum + item.updated, 0),
        remaining: results.reduce((sum, item) => sum + ((item as { remaining?: number }).remaining ?? 0), 0),
        verified: results.every((item) => item.verified),
      };
      if ((action === "delete" || action === "trash" || action === "restore") && !result.verified) {
        setNotice(`Gmail did not confirm that every selected message was moved or deleted. Please refresh and check the mailbox.`);
      } else {
        setNotice(action === "markAllRead"
            ? `Marked ${result.updated} message(s) as read.`
            : `Gmail confirmed the mailbox update for ${result.updated} message(s).`);
      }
      // The selection is always cleared after an action — moved mail must
      // never stay selected (re-moving it caused "could not find every
      // selected message" errors).
      setSelectedIds([]);
      if (leavesFolder) setSelected(null);
      // Force a fresh Gmail recount so totals/unread are exact again.
      // The instant updates above keep the screen correct in the meantime;
      // the remembered folder is refreshed in the background, not reloaded
      // from the beginning.
      setRefreshKey((value) => value + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Mailbox action failed."); }
    finally { window.clearTimeout(timeoutId); setActionBusy(false); setActionProgress(null); }
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  return (
    <div className="fixed inset-0 z-[110] flex min-h-[100dvh] flex-col overflow-hidden bg-background text-ink">
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-6">
        <button type="button" onClick={onBack} aria-label="Back to Sending Workspace" className="grid size-10 shrink-0 place-items-center rounded-xl border border-line text-ink hover:bg-soft"><ArrowLeft className="size-4" /></button>
        <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand">Elite Connectere · Sending Workspace</p><h1 className="truncate text-[18px] font-bold">Inbox</h1></div>
        <button type="button" onClick={() => { setRefreshKey((value) => value + 1); void refreshFolderCounts(); }} disabled={!profileId} className="grid size-10 place-items-center rounded-xl border border-line text-ink disabled:opacity-40" aria-label="Refresh mailbox"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-line bg-white px-3 py-2 lg:w-64 lg:border-b-0 lg:border-r lg:p-4">
          <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-ink-soft">Connected Gmail account</label>
          <select value={profileId} onChange={(event) => changeProfile(event.target.value)} className="h-11 w-full rounded-xl border border-line bg-background px-3 text-[12px] font-semibold text-ink outline-none focus:border-brand">
            {profiles.length > 0 && <option value="__all__">All Inboxes · all connected Gmail accounts</option>}
            {profiles.length === 0 && <option value="">No connected accounts</option>}
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.email}</option>)}
          </select>
          <div className="mt-2 -mx-1 flex gap-2 overflow-x-auto overscroll-x-contain pb-1 lg:mx-0 lg:mt-4 lg:grid lg:grid-cols-1 lg:overflow-visible">
            {folders.map(({ name, icon: Icon }) => { const counts = folderCounts[name]; const unread = counts?.unread ?? 0; const active = folder === name; return <button key={name} type="button" onClick={() => changeFolder(name)} className={`flex min-h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-[11px] font-semibold transition-colors lg:min-h-10 lg:justify-start lg:text-[12px] ${active ? "bg-brand-soft text-brand" : "text-ink-soft hover:bg-soft"}`}><Icon className="size-4" /><span>{name}</span>{counts && unread > 0 && <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${active ? "bg-brand text-white" : "bg-brand-soft text-brand"}`}>{unread > 999 ? "999+" : unread}</span>}{counts && active && <span className="hidden text-[10px] font-semibold text-ink-soft lg:inline">{counts.total.toLocaleString()}</span>}</button>; })}
          </div>
          <p className="mt-4 hidden rounded-xl bg-soft p-3 text-[10px] leading-relaxed text-ink-soft lg:block">Live mailbox view for your connected Gmail accounts. Messages and activity are loaded from Gmail, not generated campaign estimates.</p>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-4 py-3">
            <div className="min-w-0 flex-1"><h2 className="text-[15px] font-bold">{folder}</h2><p className="truncate text-[11px] text-ink-soft">{isAllInboxes ? `All connected Gmail accounts (${profiles.length})` : activeProfile?.email ?? "Connect a Gmail account to begin"}</p></div>
            <form className="relative w-[min(52%,300px)]" onSubmit={(event) => { event.preventDefault(); setQuery(searchDraft); }}>
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
              <input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Search mailbox" aria-label="Search mailbox" className="h-10 w-full rounded-xl border border-line bg-background pl-9 pr-3 text-[12px] outline-none focus:border-brand" />
            </form>
          </div>

          {error && <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{error}</span></div>}
          {notice && <div role="status" aria-live="polite" className="mx-4 mt-2 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] leading-relaxed text-emerald-800"><span className="min-w-0 flex-1">{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss mailbox notice" className="grid size-6 shrink-0 place-items-center rounded-md text-emerald-900 hover:bg-emerald-100"><X className="size-3.5" /></button></div>}
          {actionProgress && (
            <div role="status" aria-live="polite" className="mx-4 mt-3 rounded-xl border border-line bg-soft p-3">
              <div className="mb-2 flex items-center justify-between gap-3 text-[11px] font-semibold text-ink">
                <span>{actionProgress.label}</span>
                {actionProgress.percent === null ? <span className="text-ink-soft">Working…</span> : <span className="tabular-nums">{actionProgress.percent}%</span>}
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white" role="progressbar" aria-label="Gmail message operation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={actionProgress.percent ?? undefined}>
                <div className={actionProgress.percent === null ? "h-full w-1/3 rounded-full bg-brand animate-pulse" : "h-full rounded-full bg-brand transition-[width] duration-300 ease-out"} style={actionProgress.percent === null ? undefined : { width: actionProgress.percent + "%" }} />
              </div>
              {actionProgress.total > 0 && <p className="mt-1.5 text-[10px] text-ink-soft">{actionProgress.done.toLocaleString()} of {actionProgress.total.toLocaleString()} confirmed</p>}
            </div>
          )}


          <div className="flex min-h-0 flex-1">
            <div ref={listScrollRef} onScroll={(event) => { const node = event.currentTarget; if (hasMore && !loading && !loadingMore && node.scrollHeight - node.scrollTop - node.clientHeight < 220) void loadMessages(nextOffset, true); }} style={{ WebkitOverflowScrolling: "touch" }} className={`min-h-0 overflow-y-auto overscroll-contain touch-pan-y border-r border-line bg-white ${selected ? "hidden w-full sm:block sm:w-[42%]" : "w-full"}`}>
              <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-white px-2 py-2 shadow-sm sm:p-3">
                <label className="flex items-center gap-2 text-[11px] font-semibold"><input type="checkbox" disabled={isAllInboxes} checked={!isAllInboxes && messages.length > 0 && messages.every((message) => selectedIds.includes(message.id))} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...new Set([...current, ...messages.map((message) => message.id)])] : current.filter((id) => !messages.some((message) => message.id === id)))} /> Select all on screen ({messages.length})</label>
                <span className="text-[10px] text-ink-soft">{isAllInboxes ? "Combined live view" : `${selectedIds.length} selected`} · {Math.min(mailboxStats.loaded, mailboxStats.total)} of {mailboxStats.total}{mailboxStats.searchActive ? " found" : " emails"}</span><button type="button" disabled={isAllInboxes || actionBusy || loading} onClick={() => void runMailboxAction("markAllRead")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40">Mark all read</button>
                <button type="button" disabled={isAllInboxes || actionBusy || !messages.some((message) => message.isBounce)} onClick={selectDetectedBounces} className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10px] font-semibold text-amber-900 disabled:opacity-40">Select detected bounce-backs ({messages.filter((message) => message.isBounce).length})</button>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" disabled={isAllInboxes || actionBusy || !selectedIds.length} onClick={() => void runMailboxAction("read")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40">Mark read</button>
                  <button type="button" disabled={actionBusy || !selectedIds.length} onClick={() => void runMailboxAction("unread")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40">Mark unread</button>
                  {isAllInboxes ? <span className="text-[10px] text-ink-soft">Select an individual Gmail account to manage messages.</span> : folder === "Trash" ? <>
                    <button type="button" disabled={actionBusy || !selectedIds.length} onClick={() => void runMailboxAction("restore")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40">Restore</button>
                    <button type="button" disabled={actionBusy || !selectedIds.length} onClick={() => void runMailboxAction("delete")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold text-red-600 disabled:opacity-40">Delete forever</button>
                    <button type="button" disabled={actionBusy} onClick={() => void runMailboxAction("emptyTrash")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold text-red-600 disabled:opacity-40">Empty Trash</button>
                  </> : <>
                    <button type="button" disabled={actionBusy || !selectedIds.length} onClick={() => void runMailboxAction("trash")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40">Move to Trash</button>
                    <button type="button" disabled={isAllInboxes || actionBusy || mailboxStats.total === 0} onClick={() => void runMailboxAction("trashAll")} className="rounded-lg border border-line px-2 py-1.5 text-[10px] font-semibold disabled:opacity-40">Move ALL to Trash ({mailboxStats.total})</button>
                  </>}
                </div>
              </div>
              <div className="hidden grid-cols-3 gap-2 border-b border-line bg-white p-3 sm:grid">
                <div className="rounded-lg bg-soft px-2 py-2"><p className="text-[15px] font-bold">{mailboxStats.total}</p><p className="text-[9px] text-ink-soft">{mailboxStats.searchActive ? "Found" : "Emails"}</p></div>
                <div className="rounded-lg bg-soft px-2 py-2"><p className="text-[15px] font-bold">{mailboxStats.unread}</p><p className="text-[9px] text-ink-soft">Unread</p></div>
                <div className="rounded-lg bg-soft px-2 py-2"><p className="text-[15px] font-bold">{Math.min(mailboxStats.loaded, mailboxStats.total)}</p><p className="text-[9px] text-ink-soft">On screen</p></div>
              </div>
              {loading ? <div className="p-8 text-center text-[12px] text-ink-soft">Loading messages…</div> :
                messages.length === 0 ? <div className="p-8 text-center text-[12px] text-ink-soft">{profileId ? "No messages found in this folder." : "Connect a Gmail account first."}</div> :
                <div className="divide-y divide-line">{messages.map((message) => <div key={`${message.profileId}:${message.id}`} className={`flex items-start gap-2 px-3 py-3 transition-colors hover:bg-soft ${selected?.profileId === message.profileId && selected?.id === message.id ? "bg-brand" : "bg-transparent"}`}><input aria-label={`Select ${message.subject}`} type="checkbox" disabled={isAllInboxes} checked={!isAllInboxes && selectedIds.includes(message.id)} onChange={() => toggleSelected(message.id)} className="mt-2 shrink-0" /><button type="button" onClick={() => void openMessage(message)} className="min-w-0 flex-1 text-left"><div className="flex items-start gap-2"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${message.unread ? "bg-brand" : "bg-transparent"}`} /><span className={`min-w-0 flex-1 truncate text-[12px] ${message.unread ? "font-bold text-ink" : "font-semibold text-ink-soft"}`}>{message.from || "Sender details unavailable"}</span><span className="shrink-0 text-[9px] text-ink-soft">{formatMailDate(message.date)}</span></div><p className={`ml-4 mt-1 truncate text-[12px] ${message.unread ? "font-bold text-ink" : "font-semibold text-ink-soft"}`}>{message.subject}{message.isBounce && <span className="ml-2 inline-flex rounded-md bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">BOUNCE BACK</span>}</p><p className="ml-4 mt-1 truncate text-[10px] font-semibold text-brand">{message.accountEmail}</p><p className="ml-4 mt-1 line-clamp-2 text-[11px] text-ink-soft">{message.snippet}</p></button></div>)}</div>}
              {loadingMore && <div className="p-4 text-center text-[11px] text-ink-soft">Loading the next 100 messages…</div>}
              {!loadingMore && hasMore && <div className="p-3 text-center text-[10px] text-ink-soft">Scroll down to load the next 100 messages.</div>}
              {!loadingMore && !hasMore && messages.length > 0 && <div className="p-3 text-center text-[10px] text-ink-soft">All {mailboxStats.total} messages in this folder have been loaded.</div>}
            </div>

            {selected ? <article className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-background p-4 sm:p-6">
              <div className="mx-auto max-w-3xl">
                <div className="mb-4 flex items-center justify-between gap-2"><button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand sm:hidden"><ArrowLeft className="size-4" /> Messages</button><button type="button" onClick={() => setSelected(null)} aria-label="Close message" className="ml-auto grid size-9 place-items-center rounded-lg border border-line bg-white"><X className="size-4" /></button></div>
                                <h2 className="break-words text-xl font-bold">{selected.subject}</h2>
                <div className="mt-3 rounded-xl border border-line bg-white p-3 text-[11px]"><p><strong>From:</strong> {selected.from}</p><p className="mt-1"><strong>To:</strong> {selected.to}</p><p className="mt-1"><strong>Received in:</strong> {selected.accountEmail}</p><p className="mt-1"><strong>Date:</strong> {selected.date}</p></div>
                {busy && !selected.body ? <div className="mt-4 rounded-xl border border-line bg-white p-8 text-center text-[12px] text-ink-soft">Opening message…</div> : <pre className="mt-4 whitespace-pre-wrap break-words rounded-xl border border-line bg-white p-4 text-[12px] leading-relaxed">{selected.body || selected.snippet || "The email was retrieved, but its message content could not be decoded into readable text. This can happen with an unsupported or attachment-only email format."}</pre>}
                {folder !== "Drafts" && <div className="mt-5 rounded-xl border border-line bg-white p-4">
                  <div className="mb-3 flex items-center gap-2"><Reply className="size-4 text-brand" /><h3 className="text-[13px] font-bold">Reply</h3></div>
                  <textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={6} placeholder="Write your reply…" className="w-full resize-y rounded-xl border border-line bg-white p-4 text-[12px] outline-none focus:border-brand" />
                  <div className="mt-3 flex justify-end"><button type="button" onClick={() => void sendReply()} disabled={replyBusy || !reply.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-[12px] font-bold text-white disabled:opacity-50"><Send className="size-4" />{replyBusy ? "Sending…" : "Send reply"}</button></div>
                </div>}
              </div>
            </article> : <div className="hidden flex-1 items-center justify-center p-8 text-center text-[12px] text-ink-soft sm:flex"><div><MailOpen className="mx-auto mb-3 size-8 opacity-40" /><p>Select a message to read it.</p></div></div>}
          </div>
        </section>
      </div>
    </div>
  );
}
