import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { X, Shield, Search, ArrowLeft, RefreshCw, Crown, UsersRound } from "lucide-react";
import { CompanyTeamSeats } from "@/features/admin/CompanyTeamSeats";
import { adminApiProtection, adminDecide, adminListSubmissions, adminPulse, adminListActiveSubscribers, adminListAccounts, adminAccountOperationalTracker } from "@/lib/admin.functions";

type Row = Awaited<ReturnType<typeof adminListSubmissions>>[number];
type Pulse = Awaited<ReturnType<typeof adminPulse>>;
type SubscriberList = Awaited<ReturnType<typeof adminListActiveSubscribers>>;
type AccountDirectory = Awaited<ReturnType<typeof adminListAccounts>>;
type AccountFilter = "registered" | "paid" | "online" | "offline";
type AccountSort = "registered-newest" | "registered-oldest" | "active-newest" | "active-oldest" | "online-first" | "offline-first";

function readAdminPreference<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value == null ? fallback : JSON.parse(value) as T;
  } catch { return fallback; }
}

export function AdminPanel({ onClose, isOwner = false, userId = "current" }: { onClose: () => void; isOwner?: boolean; userId?: string }) {
  const preferenceKey = `elite.admin.directory:${userId}`;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const saved = readAdminPreference<number>(`${preferenceKey}:scrollTop`, 0);
    if (scrollRef.current) scrollRef.current.scrollTop = saved;
  }, [preferenceKey]);
  const [tab, setTab] = useState<"queue" | "pulse" | "seats" | "api">(() => readAdminPreference(`${preferenceKey}:tab`, "queue"));
  useEffect(() => { try { window.localStorage.setItem(`${preferenceKey}:tab`, JSON.stringify(tab)); } catch {} }, [preferenceKey, tab]);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2 font-semibold">
          <Shield className="size-5 text-brand" /> Company
        </div>
        <button aria-label="Close" onClick={onClose} className="rounded-full p-2 hover:bg-muted">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex gap-2 border-b border-line px-4 py-2">
        {(["queue", "pulse", ...(isOwner ? ["seats" as const, "api" as const] : [])] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              tab === t ? "bg-brand text-primary-foreground" : "bg-muted text-foreground"
            }`}
          >
            {t === "queue" ? "Complaints & Appeals" : t === "pulse" ? "Live Subscriber Pulse" : t === "seats" ? "Team Seats" : "API Protection"}
          </button>
        ))}
      </div>
      <div ref={scrollRef} data-admin-scroll className="flex-1 overflow-y-auto p-4" onScroll={(event) => {
        try { window.localStorage.setItem(`${preferenceKey}:scrollTop`, JSON.stringify(event.currentTarget.scrollTop)); } catch {}
      }}>{tab === "queue" ? <Queue /> : tab === "pulse" ? <PulseTab storageKey={preferenceKey} /> : tab === "seats" && isOwner ? <CompanyTeamSeats /> : tab === "api" && isOwner ? <ApiProtectionTab /> : <p className="text-sm text-muted-foreground">Only the Company owner can access this section.</p>}</div>
    </div>
  );
}

function Queue() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await adminListSubmissions());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load queue");
      setRows([]);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function decide(id: string, decision: "approved" | "declined", why = "") {
    setBusy(true);
    try {
      const r = await adminDecide({ data: { id, decision, reason: why } });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success('Saved. The user sees “Under Review” for 24 hours, then gets notified.');
        setDeclining(null);
        setReason("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (!rows) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!rows.length) return <p className="text-sm text-muted-foreground">No submissions yet.</p>;

  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const held = r.status === "under_review";
        const done = r.status === "approved" || r.status === "declined";
        return (
          <li key={r.id} className="rounded-xl border border-line bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold uppercase">{r.type}</span>
              <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
            </div>
            <p className="mt-2 line-clamp-4 whitespace-pre-wrap">{r.body}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              Status: <b>{r.status.replace("_", " ")}</b>
              {held && r.final_decision && r.release_at && (
                <>
                  {" "}
                  · {r.final_decision} — releases {new Date(r.release_at).toLocaleString()}
                </>
              )}
              {done && r.decision_reason && <> · Reason: {r.decision_reason}</>}
            </p>
            <p className="mt-1 font-mono text-[10px] text-muted-foreground">#{r.id}</p>
            {!done && (
              <div className="mt-3 space-y-2">
                {declining === r.id ? (
                  <>
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Reason for declining (sent to the user)"
                      className="w-full rounded-lg border border-line bg-background p-2"
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <button
                        disabled={busy || !reason.trim()}
                        onClick={() => decide(r.id, "declined", reason)}
                        className="rounded-lg bg-destructive px-3 py-1.5 font-medium text-destructive-foreground disabled:opacity-50"
                      >
                        Confirm decline
                      </button>
                      <button onClick={() => setDeclining(null)} className="rounded-lg bg-muted px-3 py-1.5">
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex gap-2">
                    <button
                      disabled={busy}
                      onClick={() => decide(r.id, "approved")}
                      className="rounded-lg bg-brand px-3 py-1.5 font-medium text-primary-foreground disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setDeclining(r.id);
                        setReason("");
                      }}
                      className="rounded-lg bg-muted px-3 py-1.5 font-medium"
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PulseTab({ storageKey }: { storageKey: string }) {
  const [p, setP] = useState<Pulse | null>(null);
  const [showSubscribers, setShowSubscribers] = useState(false);
  const [subscriberData, setSubscriberData] = useState<SubscriberList | null>(null);
  const [subscriberQuery, setSubscriberQuery] = useState("");
  const [loadingSubscribers, setLoadingSubscribers] = useState(false);
  const [subscriberError, setSubscriberError] = useState<string | null>(null);
  const [directoryFilter, setDirectoryFilter] = useState<AccountFilter>(() => readAdminPreference<AccountFilter>(`${storageKey}:filter`, "registered"));
  const [directoryOpen, setDirectoryOpen] = useState(() => readAdminPreference<boolean>(`${storageKey}:directoryOpen`, false));
  const [directoryData, setDirectoryData] = useState<AccountDirectory | null>(null);
  const [directoryQuery, setDirectoryQuery] = useState(() => readAdminPreference<string>(`${storageKey}:query`, ""));
  const [directorySort, setDirectorySort] = useState<AccountSort>(() => readAdminPreference<AccountSort>(`${storageKey}:sort`, "registered-newest"));
  useEffect(() => { try { window.localStorage.setItem(`${storageKey}:filter`, JSON.stringify(directoryFilter)); } catch {} }, [storageKey, directoryFilter]);
  useEffect(() => { try { window.localStorage.setItem(`${storageKey}:query`, JSON.stringify(directoryQuery)); } catch {} }, [storageKey, directoryQuery]);
  useEffect(() => { try { window.localStorage.setItem(`${storageKey}:sort`, JSON.stringify(directorySort)); } catch {} }, [storageKey, directorySort]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [trackedAccount, setTrackedAccount] = useState<AccountDirectory["accounts"][number] | null>(null);
  const [tracker, setTracker] = useState<Awaited<ReturnType<typeof adminAccountOperationalTracker>> | null>(null);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const loadTracker = useCallback(async (userId: string) => { setTrackerLoading(true); try { setTracker(await adminAccountOperationalTracker({ data: { userId } })); setTrackerError(null); } catch (e) { setTrackerError(e instanceof Error ? e.message : "Could not load operational tracker."); } finally { setTrackerLoading(false); } }, []);
  useEffect(() => { if (!trackedAccount) return; void loadTracker(trackedAccount.id); const timer = setInterval(() => void loadTracker(trackedAccount.id), 5000); return () => clearInterval(timer); }, [trackedAccount, loadTracker]);

  const loadPulse = useCallback(async () => {
    try {
      setP(await adminPulse());
    } catch {
      setP({
        totalRegistered: 0, total: 0, online: 0, offline: 0, onlineAll: 0, dots: [],
      } as Pulse);
    }
  }, []);

  useEffect(() => {
    void loadPulse();
    const timer = setInterval(() => void loadPulse(), 15_000);
    return () => clearInterval(timer);
  }, [loadPulse]);

  const loadSubscribers = useCallback(async () => {
    setLoadingSubscribers(true);
    setSubscriberError(null);
    try {
      setSubscriberData(await adminListActiveSubscribers());
    } catch (error) {
      setSubscriberError(error instanceof Error ? error.message : "Could not load active subscribers.");
    } finally {
      setLoadingSubscribers(false);
    }
  }, []);
  const loadDirectory = useCallback(async (filter: AccountFilter) => {
    setDirectoryLoading(true);
    setDirectoryError(null);
    try { setDirectoryData(await adminListAccounts({ data: { filter } })); }
    catch (error) { setDirectoryError(error instanceof Error ? error.message : "Could not load account details."); }
    finally { setDirectoryLoading(false); }
  }, []);

  async function openDirectory(filter: AccountFilter) {
    setDirectoryOpen(true);
    try { window.localStorage.setItem(`${storageKey}:directoryOpen`, "true"); } catch {}
    setDirectoryFilter(filter);
    setDirectoryQuery("");
    setShowSubscribers(false);
    setDirectoryData(null);
    await loadDirectory(filter);
  }

  useEffect(() => { if (directoryOpen && !directoryData && !directoryLoading && !directoryError) void loadDirectory(directoryFilter); }, [directoryOpen, directoryData, directoryLoading, directoryError, directoryFilter, loadDirectory]);

  if (!p) return <p className="text-sm text-muted-foreground">Loading live pulse…</p>;

  const registered = (p as { totalRegistered?: number }).totalRegistered ?? p.total;
  const online = p.online ?? 0;
  const offline = (p as { offline?: number }).offline ?? Math.max(0, p.total - online);

  if (trackedAccount) {
    const t = tracker;
    return <div className="fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-background">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-background px-4 py-3">
        <button type="button" onClick={() => { setTrackedAccount(null); setTracker(null); }} className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-2 text-sm font-semibold"><ArrowLeft className="size-4"/> Back to accounts</button>
        <button type="button" onClick={() => void loadTracker(trackedAccount.id)} disabled={trackerLoading} className="rounded-full border border-line p-2"><RefreshCw className={`size-4 ${trackerLoading ? "animate-spin" : ""}`}/></button>
      </header>
      <main className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-10">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h1 className="text-xl font-bold">{trackedAccount.name}</h1><p className="break-all text-sm text-ink-soft">{trackedAccount.email}</p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><p className="text-ink-soft">Presence</p><p className="font-semibold">{trackedAccount.presence === "online" ? "Online (heartbeat)" : "Offline"}</p></div><div><p className="text-ink-soft">Last seen</p><p className="font-semibold">{trackedAccount.lastSeen ? new Date(trackedAccount.lastSeen).toLocaleString() : "Not recorded"}</p></div><div><p className="text-ink-soft">Plan</p><p className="font-semibold">{trackedAccount.plan} · {trackedAccount.subscriptionStatus}</p></div><div><p className="text-ink-soft">Account</p><p className="font-semibold">{trackedAccount.accountStatus}</p></div></div>
          <p className="mt-3 text-xs text-ink-soft">Auto-refreshes every 5 seconds. Presence indicates recent app heartbeat, not necessarily active sending.</p>
        </section>
        {trackerError && <p className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{trackerError}</p>}
        {!t && trackerLoading && <p className="text-sm text-ink-soft">Loading live operational details…</p>}
        <section className="rounded-2xl border border-line bg-card p-4"><div className="flex items-center justify-between"><h2 className="font-bold">Current browser & device</h2><span className="text-xs text-ink-soft">Live presence</span></div>
          {t?.device ? <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-ink-soft">Device</p><p className="font-semibold">{t.device}</p></div><div><p className="text-xs text-ink-soft">Browser</p><p className="font-semibold">{t.browser || "Unknown browser"}</p></div><div className="col-span-2"><p className="text-xs text-ink-soft">Last reported</p><p className="font-medium">{t.lastSeen ? new Date(t.lastSeen).toLocaleString() : "Not available"}</p></div></div> : <p className="mt-3 text-sm text-ink-soft">No current browser/device report yet. It appears after the account next opens or refreshes the app.</p>}
          <p className="mt-2 text-xs text-ink-soft">This is the latest device report only. It replaces the previous report for this account; no browser/device history is collected.</p>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4"><div className="flex items-center justify-between"><h2 className="font-bold">Connected Gmail profiles</h2><span className="rounded-full bg-muted px-2 py-1 text-sm">{t?.gmail.length ?? "—"}</span></div>
          {!t?.gmail.length && t && <p className="mt-3 text-sm text-ink-soft">No connected Gmail profiles recorded.</p>}
          <div className="mt-3 space-y-2">{t?.gmail.map(g => <article key={g.id} className="rounded-xl border border-line p-3"><div className="flex flex-wrap justify-between gap-2"><p className="break-all text-sm font-semibold">{g.email}</p><span className="text-xs font-medium">{g.status}</span></div><p className="mt-1 text-xs text-ink-soft">Slot {g.slot + 1} · {g.sentRolling24h} sends in rolling 24h {g.dailyLimit ? `of ${g.dailyLimit}` : ""}</p>{g.exhaustedUntil && <p className="text-xs text-amber-700">Cooling until {new Date(g.exhaustedUntil).toLocaleString()}</p>}{g.suspensionUntil && <p className="text-xs text-destructive">Restriction until {new Date(g.suspensionUntil).toLocaleString()}</p>}</article>)}</div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4"><div className="flex items-center justify-between gap-2"><h2 className="font-bold">Campaign activity</h2><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${t?.campaignExecuting || t?.campaignInProgress ? "bg-emerald-500/10 text-emerald-700" : "bg-muted"}`}>{t ? t.campaignExecuting ? "Sending now" : t.campaignInProgress ? "Campaign in progress" : "No unfinished campaign" : "Checking…"}</span></div>
          {!t?.campaigns.length && t && <p className="mt-3 text-sm text-ink-soft">No campaign records were found for this account.</p>}
          <div className="mt-3 space-y-3">{t?.campaigns.map(c => <article key={c.id} className="rounded-xl border border-line p-3"><div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{c.subject}</p><span className="rounded-full bg-muted px-2 py-1 text-xs font-medium">{c.isExecuting ? "Sending now" : c.isInProgress ? `${c.status} · recipients remain` : c.status}</span></div><p className="mt-1 text-xs text-ink-soft">{c.mode === "group" ? "CC/BCC mode" : "Elite Engine"} · Updated {c.updatedAt ? new Date(c.updatedAt).toLocaleString() : "unknown"}</p><div className="mt-3 flex items-center justify-between text-xs"><span>{c.progressPercent}% sent</span><span>{c.sent.toLocaleString()} of {c.total.toLocaleString()} recipients</span></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${c.progressPercent}%` }} /></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs"><div>Total recipients<strong className="block text-base">{c.total.toLocaleString()}</strong></div><div>Sent<strong className="block text-base">{c.sent.toLocaleString()}</strong></div><div>Pending<strong className="block text-base">{c.pending.toLocaleString()}</strong></div><div>Sending<strong className="block text-base">{c.sending.toLocaleString()}</strong></div><div>Failed<strong className="block text-base">{c.failed.toLocaleString()}</strong></div><div>Skipped<strong className="block text-base">{c.skipped.toLocaleString()}</strong></div><div>Uncertain<strong className="block text-base">{c.uncertain.toLocaleString()}</strong></div></div></article>)}</div>
          <p className="mt-3 text-xs text-ink-soft">Campaigns remain visible across Ready, paused, sending and completed states. “Sending now” means recipients are actively claimed for sending; “Campaign in progress” also includes unfinished recipients waiting for the next worker run.</p>
        </section>
        {t?.checkedAt && <p className="text-right text-xs text-ink-soft">Snapshot updated {new Date(t.checkedAt).toLocaleTimeString()}</p>}
      </main>
    </div>;
  }

  if (directoryData || directoryLoading || directoryError || directoryOpen) {
    const query = directoryQuery.trim().toLowerCase();
    const filteredAccounts = (directoryData?.accounts ?? []).filter((account) =>
      [account.name, account.email, account.plan, account.accountStatus, account.subscriptionStatus].some((value) => value.toLowerCase().includes(query)),
    );
    const sortedAccounts = [...filteredAccounts].sort((a, b) => {
      const registeredA = a.registeredAt ? new Date(a.registeredAt).getTime() : 0;
      const registeredB = b.registeredAt ? new Date(b.registeredAt).getTime() : 0;
      const activeA = a.lastSeen ? new Date(a.lastSeen).getTime() : 0;
      const activeB = b.lastSeen ? new Date(b.lastSeen).getTime() : 0;
      if (directorySort === "registered-oldest") return registeredA - registeredB;
      if (directorySort === "active-newest") return activeB - activeA;
      if (directorySort === "active-oldest") return activeA - activeB;
      if (directorySort === "online-first") return Number(b.presence === "online") - Number(a.presence === "online") || registeredB - registeredA;
      if (directorySort === "offline-first") return Number(a.presence === "online") - Number(b.presence === "online") || registeredB - registeredA;
      return registeredB - registeredA;
    });
    const title = directoryFilter === "registered" ? "All registered accounts" : directoryFilter === "paid" ? "Paid subscribers" : directoryFilter === "online" ? "People online now" : "People currently offline";
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => { setDirectoryOpen(false); try { window.localStorage.setItem(`${storageKey}:directoryOpen`, "false"); } catch {} setDirectoryData(null); setDirectoryError(null); }} className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-2 text-sm font-semibold"><ArrowLeft className="size-4" /> Back to pulse</button>
          <button type="button" onClick={() => void loadDirectory(directoryFilter)} disabled={directoryLoading} aria-label="Refresh account list" className="rounded-full border border-line p-2 disabled:opacity-50"><RefreshCw className={`size-4 ${directoryLoading ? "animate-spin" : ""}`} /></button>
        </div>
        <div><h2 className="text-lg font-bold text-ink">{title}</h2><p className="text-xs text-ink-soft">{directoryData?.total ?? 0} accounts in this category</p></div>
        <div className="flex flex-wrap gap-2">
          {(["registered", "paid", "online", "offline"] as AccountFilter[]).map((filter) => (
            <button key={filter} type="button" onClick={() => void openDirectory(filter)} className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${directoryFilter === filter ? "bg-brand text-primary-foreground" : "bg-muted text-foreground"}`}>
              {filter === "registered" ? "Registered" : filter === "paid" ? "Paid" : filter === "online" ? "Online" : "Offline"}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1.5 rounded-xl border border-line bg-card px-3 py-2"><span className="text-xs font-semibold text-ink-soft">Organize accounts</span><select value={directorySort} onChange={(event) => setDirectorySort(event.target.value as AccountSort)} className="w-full bg-transparent text-sm font-medium text-ink outline-none"><option value="registered-newest">Registration · Newest first</option><option value="registered-oldest">Registration · Oldest first</option><option value="active-newest">Last active · Most recent first</option><option value="active-oldest">Last active · Least recent first</option><option value="online-first">Status · Online first</option><option value="offline-first">Status · Offline first</option></select></label>
        <label className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2"><Search className="size-4 shrink-0 text-ink-soft" /><input value={directoryQuery} onChange={(event) => setDirectoryQuery(event.target.value)} placeholder="Search by name, email, plan or status" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
        {directoryError && <p className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{directoryError}</p>}
        {directoryLoading && !directoryData && <p className="text-sm text-muted-foreground">Loading account details…</p>}
        {directoryData && <p className="text-xs text-ink-soft">Showing {filteredAccounts.length} of {directoryData.total} accounts. Online means activity within the last 2 minutes.</p>}
        {directoryData && !directoryData.presenceAvailable && <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-800">Account details loaded, but live online/offline information is currently unavailable because the presence records could not be read. Registered and paid account details are still available.</p>}
        {directoryData && !directoryData.presenceAvailable && (directoryFilter === "online" || directoryFilter === "offline") && <p className="text-sm text-ink-soft">This category cannot be accurately listed until live presence tracking is available.</p>}
        <div className="space-y-2">
          {sortedAccounts.map((account) => (
            <button key={account.id} type="button" onClick={() => { setTrackedAccount(account); setTracker(null); setTrackerError(null); }} className="w-full rounded-xl border border-line bg-card p-3 text-left hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><p className="break-words text-sm font-bold text-ink">{account.name}</p><p className="break-all text-xs text-ink-soft">{account.email || "No email available"}</p></div>
                <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${account.presence === "online" ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-ink-soft"}`}>{!directoryData?.presenceAvailable ? "Unknown" : account.presence === "online" ? "Online" : "Offline"}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div><p className="text-ink-soft">Registered</p><p className="font-medium text-ink">{formatSubscriberDate(account.registeredAt)}</p></div>
                <div><p className="text-ink-soft">Account status</p><p className="font-semibold text-ink">{account.accountStatus}</p></div>
                <div><p className="text-ink-soft">Plan</p><p className="font-semibold text-ink">{account.plan}</p></div>
                <div><p className="text-ink-soft">Subscription</p><p className="font-semibold text-ink">{account.subscriptionStatus}</p></div>
                <div><p className="text-ink-soft">Plan started</p><p className="font-medium text-ink">{formatSubscriberDate(account.startedAt)}</p></div>
                <div><p className="text-ink-soft">Plan expires</p><p className="font-medium text-ink">{formatSubscriberDate(account.expiresAt)}</p></div>
                <div className="col-span-2"><p className="text-ink-soft">Last seen</p><p className="font-medium text-ink">{account.lastSeen ? new Date(account.lastSeen).toLocaleString() : "No recent activity recorded"}</p></div>
              </div>
              <p className="mt-2 text-xs font-semibold text-brand">Open live account tracker →</p>
            </button>
          ))}
          {directoryData && filteredAccounts.length === 0 && <p className="rounded-xl border border-line p-4 text-center text-sm text-ink-soft">No accounts found in this category.</p>}
        </div>
      </div>
    );
  }

  if (showSubscribers) {
    const query = subscriberQuery.trim().toLowerCase();
    const filtered = (subscriberData?.subscribers ?? []).filter((subscriber) =>
      [subscriber.name, subscriber.email, subscriber.plan].some((value) => value.toLowerCase().includes(query)),
    );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => setShowSubscribers(false)} className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-2 text-sm font-semibold">
            <ArrowLeft className="size-4" /> Back to pulse
          </button>
          <button type="button" onClick={() => void loadSubscribers()} disabled={loadingSubscribers} aria-label="Refresh subscribers" className="rounded-full border border-line p-2 disabled:opacity-50">
            <RefreshCw className={`size-4 ${loadingSubscribers ? "animate-spin" : ""}`} />
          </button>
        </div>
        <div>
          <h2 className="text-lg font-bold text-ink">Active subscribers</h2>
          <p className="text-xs text-ink-soft">{subscriberData?.total ?? p.total} active paid subscriptions</p>
        </div>
        <label className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2">
          <Search className="size-4 shrink-0 text-ink-soft" />
          <input value={subscriberQuery} onChange={(event) => setSubscriberQuery(event.target.value)} placeholder="Search by name, email or plan" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
        {subscriberError && <p className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{subscriberError}</p>}
        {loadingSubscribers && !subscriberData && <p className="text-sm text-muted-foreground">Loading subscribers…</p>}
        {subscriberData && (
          <p className="text-xs text-ink-soft">Showing {filtered.length} of {subscriberData.subscribers.length} loaded subscribers.</p>
        )}
        <div className="space-y-2">
          {filtered.map((subscriber) => (
            <article key={subscriber.id} className="rounded-xl border border-line bg-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold text-ink">{subscriber.name}</p>
                  <p className="break-all text-xs text-ink-soft">{subscriber.email || "No email available"}</p>
                </div>
                <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700">Active</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div><p className="text-ink-soft">Plan</p><p className="font-semibold text-ink">{subscriber.plan}</p></div>
                <div><p className="text-ink-soft">Started</p><p className="font-medium text-ink">{formatSubscriberDate(subscriber.startedAt)}</p></div>
                <div className="col-span-2"><p className="text-ink-soft">Expires</p><p className="font-medium text-ink">{formatSubscriberDate(subscriber.expiresAt)}</p></div>
              </div>
            </article>
          ))}
          {subscriberData && filtered.length === 0 && <p className="rounded-xl border border-line p-4 text-center text-sm text-ink-soft">No matching subscribers found.</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Registered accounts" value={registered} hint="Tap to view every registered account" onClick={() => void openDirectory("registered")} />
        <StatCard label="Paid membership" value={p.total} hint="Tap to manage active subscribers" featured="paid" onClick={() => void openDirectory("paid")} />
        <StatCard label="Online now" value={online} hint="Tap to view currently active accounts" presence="online" onClick={() => void openDirectory("online")} />
        <StatCard label="Offline" value={offline} hint="Tap to view accounts currently offline" presence="offline" onClick={() => void openDirectory("offline")} />
      </div>

      <p className="text-[10px] leading-snug text-ink-soft">
        Registered account details and presence are available only to authorized Company admins.
      </p>
    </div>
  );
}

function formatSubscriberDate(value: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function StatCard({
  label,
  value,
  hint,
  presence,
  featured,
  onClick,
}: {
  label: string;
  value: number;
  hint: string;
  presence?: "online" | "offline";
  featured?: "paid";
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-wide text-ink-soft">{label}</p>
        {featured === "paid" && (
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand ring-1 ring-brand/15" aria-label="Paid membership badge">
            <Crown className="size-4" />
          </span>
        )}
      </div>
      {featured === "paid" && (
        <div className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-brand">
          <UsersRound className="size-3.5" />
          <span>MEMBERSHIP COMMUNITY</span>
        </div>
      )}
      {presence && (
        <div className="mt-2.5 flex items-center gap-2" aria-label={presence === "online" ? "Online presence indicator" : "Offline presence indicator"}>
          <span
            aria-hidden="true"
            className={`relative inline-flex size-3 shrink-0 rounded-full animate-pulse ${presence === "online" ? "bg-emerald-600 shadow-[0_0_0_4px_rgba(5,150,105,0.12),0_0_12px_rgba(5,150,105,0.55)]" : "bg-destructive shadow-[0_0_0_4px_rgba(220,38,38,0.10),0_0_12px_rgba(220,38,38,0.45)]"}`}
          />
          <span className={`h-1.5 flex-1 rounded-full animate-pulse ${presence === "online" ? "bg-emerald-600/80" : "bg-destructive/80"}`} />
        </div>
      )}
      <p className={`mt-1 text-2xl font-bold ${presence === "online" ? "text-emerald-600" : "text-ink"}`}>{value}</p>
      {featured === "paid" && (
        <p className="mt-0.5 text-xs font-semibold text-ink">{value === 1 ? "1 active member" : `${value} active members`}</p>
      )}
      <p className="mt-1 text-[10px] text-ink-soft">{featured === "paid" && value === 0 ? "No active memberships yet · " : ""}{hint}</p>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="rounded-2xl border border-brand/40 bg-card p-3 text-left transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
      {content}
    </button>
  ) : (
    <div className="rounded-2xl border border-line bg-card p-3">{content}</div>
  );
}


type ApiProtection = Awaited<ReturnType<typeof adminApiProtection>>;

function ApiProtectionTab() {
  const [data, setData] = useState<ApiProtection | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => adminApiProtection().then((value) => {
      if (alive) { setData(value); setError(null); }
    }).catch((e) => {
      if (alive) setError(e instanceof Error ? e.message : "Could not load API protection.");
    });
    void load();
    const timer = setInterval(load, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  if (error) return <p className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading Google API protection…</p>;
  return <div className="space-y-4">
    <div className="rounded-xl border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">Google Gmail API status</p>
        <span className="rounded-full bg-muted px-2 py-1 text-xs">{data.pause.status.replaceAll("_", " ")}</span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        The extra internal minute-quota reservation gate has been disabled. Gmail sends now proceed through the normal Gmail API request path, while Google-reported quota and rate-limit responses are still handled.
      </p>
      {data.pause.reason && <p className="mt-3 text-sm text-destructive">{data.pause.reason}</p>}
      {data.pause.resume_at && <p className="mt-1 text-xs text-muted-foreground">Resume after: {new Date(data.pause.resume_at).toLocaleString()}</p>}
      {!data.pause.reason && <p className="mt-3 text-sm text-emerald-600">No active Google-reported project pause.</p>}
    </div>
  </div>;
}
