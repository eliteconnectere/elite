import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Activity, CalendarDays, Clock3, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { InboxCleanupPasswordSetup } from "@/features/settings/InboxCleanupPassword";
import { getBackgroundWorkerEvents, getBackgroundWorkerStatus, setBackgroundWorkerEnabled } from "@/lib/worker.functions";

type CleanupSchedule = {
  activeDays: number[];
  startHour: number;
  endHour: number;
  dailyStart: number;
  dailyIncrease: number;
  dailyMaximum: number;
};
type CleanupProfile = { id: string; email: string };

export function InboxCleanupStudio({
  profiles,
  enabled,
  profileIds,
  schedule,
  onEnabledChange,
  onProfileIdsChange,
  onScheduleChange,
  onClose,
}: {
  profiles: CleanupProfile[];
  enabled: boolean;
  profileIds: string[];
  schedule: CleanupSchedule;
  onEnabledChange: (enabled: boolean) => void;
  onProfileIdsChange: (ids: string[]) => void;
  onScheduleChange: (schedule: CleanupSchedule) => void;
  onClose: () => void;
}) {
  const [workerBusy, setWorkerBusy] = useState(false);
  const [workerMessage, setWorkerMessage] = useState("");
  const workerStatus = useQuery({
    queryKey: ["inbox-cleanup-studio-worker-status"],
    queryFn: () => getBackgroundWorkerStatus(),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const workerEvents = useQuery({
    queryKey: ["inbox-cleanup-studio-worker-events"],
    queryFn: () => getBackgroundWorkerEvents({ data: { limit: 40 } }),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const status = workerStatus.data;
  const events = workerEvents.data?.events ?? [];
  const changeSchedule = (patch: Partial<CleanupSchedule>) => onScheduleChange({ ...schedule, ...patch });
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  async function toggleWorker() {
    setWorkerBusy(true);
    setWorkerMessage("");
    try {
      const result = await setBackgroundWorkerEnabled({ data: { enabled: !status?.enabled } });
      setWorkerMessage(result.enabled ? "Background Worker enabled." : "Background Worker disabled.");
      await Promise.all([workerStatus.refetch(), workerEvents.refetch()]);
    } catch (reason) {
      setWorkerMessage(reason instanceof Error ? reason.message : "Background Worker setting could not be updated.");
    } finally {
      setWorkerBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex min-h-[100dvh] flex-col overflow-hidden bg-background text-ink">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={onClose} aria-label="Back to Settings" className="grid size-10 shrink-0 place-items-center rounded-xl border border-line text-ink hover:bg-soft">
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand">Elite Connectere · Settings</p>
            <h1 className="truncate text-[17px] font-bold sm:text-xl">Inbox Cleanup Studio</h1>
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${enabled ? "bg-emerald-50 text-emerald-700" : "bg-soft text-ink-soft"}`}>{enabled ? "Mode ON" : "Mode OFF"}</span>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto grid w-full max-w-6xl gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
          <div className="space-y-4">
            <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-brand" /><h2 className="text-[15px] font-bold">Inbox Cleanup Mode</h2></div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">Choose the connected Gmail profiles reserved for inbox monitoring. Selected profiles are excluded from Elite Engine bulk campaign sending while this mode is enabled.</p>
                </div>
                <button type="button" role="switch" aria-checked={enabled} onClick={() => onEnabledChange(!enabled)} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${enabled ? "bg-brand" : "bg-slate-300"}`}>
                  <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-6" : "translate-x-1"}`} />
                </button>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                <div className="flex items-center gap-2 text-[11px] text-ink-soft"><Users className="size-4" /> {profileIds.length} selected · {profiles.length} connected</div>
                <button type="button" onClick={() => void Promise.all([workerStatus.refetch(), workerEvents.refetch()])} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[10px] font-semibold text-ink"><RefreshCw className="size-3.5" /> Refresh</button>
              </div>
            </section>

            <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="text-[14px] font-bold">Connected Gmail profiles</h2><p className="mt-1 text-[11px] text-ink-soft">Select a Gmail account for Inbox Cleanup. Reserving or pausing it does not revoke Elite access or delete its saved password.</p></div>
                <span className="rounded-full bg-soft px-2.5 py-1 text-[10px] font-semibold text-ink-soft">{profileIds.length} selected</span>
              </div>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {profiles.length === 0 ? <p className="rounded-xl bg-soft p-4 text-[12px] text-ink-soft md:col-span-2">No connected Gmail profiles found. Connect a Gmail account in the workspace first.</p> : profiles.map((profile) => {
                  const selected = profileIds.includes(profile.id);
                  return (
                    <label key={profile.id} className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors ${selected ? "border-brand/50 bg-brand-soft/40" : "border-line bg-white hover:bg-soft"}`}>
                      <input type="checkbox" checked={selected} onChange={() => onProfileIdsChange(selected ? profileIds.filter((id) => id !== profile.id) : [...profileIds, profile.id])} className="size-4 shrink-0 accent-brand" />
                      <span className="min-w-0 flex-1 break-all text-[12px] font-semibold text-ink">{profile.email}</span>
                      {selected && <span className="shrink-0 rounded-full bg-brand/10 px-2 py-1 text-[9px] font-bold text-brand">Selected for cleanup</span>}
                    </label>
                  );
                })}
              </div>
              {profiles.filter((profile) => profileIds.includes(profile.id)).map((profile) => (
                <InboxCleanupPasswordSetup key={profile.id} profileId={profile.id} email={profile.email} enabled={enabled} />
              ))}
            </section>

            <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2"><CalendarDays className="size-5 text-brand" /><h2 className="text-[14px] font-bold">Monitoring schedule</h2></div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">The worker follows these settings in your device's detected time zone.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {([
                  ["dailyStart", "Checks per day · start", 1, 25],
                  ["dailyIncrease", "Daily increase", 0, 10],
                  ["dailyMaximum", "Daily maximum", 1, 100],
                ] as const).map(([key, label, min, max]) => (
                  <label key={key} className="min-w-0"><span className="mb-1.5 block text-[11px] font-semibold text-ink-soft">{label}</span><input type="number" min={min} max={max} value={schedule[key]} onChange={(event) => changeSchedule({ [key]: Math.max(min, Math.min(max, Number(event.target.value) || min)) })} className="min-h-11 w-full rounded-lg border border-line px-3 text-[13px] text-ink" /></label>
                ))}
              </div>
              <div className="mt-4"><p className="mb-2 text-[11px] font-semibold text-ink">Active days</p><div className="grid grid-cols-7 gap-1.5">{days.map((day, index) => <button key={day} type="button" aria-pressed={schedule.activeDays.includes(index)} onClick={() => changeSchedule({ activeDays: schedule.activeDays.includes(index) ? schedule.activeDays.filter((value) => value !== index) : [...schedule.activeDays, index].sort() })} className={`min-h-10 rounded-lg border text-[10px] font-bold ${schedule.activeDays.includes(index) ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-soft"}`}>{day}</button>)}</div></div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label><span className="mb-1.5 block text-[11px] font-semibold text-ink-soft">Start time</span><input type="time" value={String(schedule.startHour).padStart(2, "0") + ":00"} onChange={(event) => changeSchedule({ startHour: Number(event.target.value.slice(0, 2)) })} className="min-h-11 w-full rounded-lg border border-line px-3 text-[13px] text-ink" /></label>
                <label><span className="mb-1.5 block text-[11px] font-semibold text-ink-soft">End time</span><input type="time" value={String(schedule.endHour).padStart(2, "0") + ":00"} onChange={(event) => changeSchedule({ endHour: Number(event.target.value.slice(0, 2)) })} className="min-h-11 w-full rounded-lg border border-line px-3 text-[13px] text-ink" /></label>
              </div>
            </section>
          </div>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2"><Activity className="size-5 text-brand" /><h2 className="text-[14px] font-bold">Background Worker</h2></div>
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-soft p-3">
                <div className="min-w-0"><p className="text-[12px] font-bold text-ink">{status?.enabled ? "Worker enabled" : "Worker disabled"}</p><p className="mt-1 text-[10px] leading-relaxed text-ink-soft">{status?.liveMessage ?? (workerStatus.isLoading ? "Checking worker status…" : status?.allowed ? "Worker is ready to be enabled." : "A paid plan is required to enable the worker.")}</p></div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-bold ${status?.liveStatus === "online" ? "bg-emerald-50 text-emerald-700" : "bg-white text-ink-soft"}`}>{status?.liveStatus ?? "Unknown"}</span>
              </div>
              <button type="button" disabled={workerBusy || (!status?.enabled && !status?.allowed)} onClick={() => void toggleWorker()} className="mt-3 min-h-11 w-full rounded-lg bg-brand px-3 text-[12px] font-bold text-white disabled:opacity-40">{workerBusy ? "Updating…" : status?.enabled ? "Turn Background Worker off" : "Enable Background Worker"}</button>
              {workerMessage && <p role="status" className="mt-2 text-[11px] text-ink-soft">{workerMessage}</p>}
              {status?.lastSeenAt && <p className="mt-2 text-[10px] text-ink-soft">Last worker heartbeat: {new Date(status.lastSeenAt).toLocaleString()}</p>}
            </section>

            <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2"><div><h2 className="text-[14px] font-bold">Live worker activity</h2><p className="mt-1 text-[10px] text-ink-soft">Automatically refreshes every 15 seconds.</p></div><Clock3 className="size-5 text-brand" /></div>
              <div className="mt-3 space-y-2">
                {workerEvents.isLoading ? <p className="rounded-lg bg-soft p-3 text-[11px] text-ink-soft">Loading worker activity…</p> : events.length === 0 ? <p className="rounded-lg bg-soft p-3 text-[11px] text-ink-soft">No worker activity has been recorded yet.</p> : events.map((event: any) => (
                  <div key={event.id} className="rounded-lg border border-line p-3">
                    <div className="flex items-start justify-between gap-2"><p className="text-[11px] font-semibold text-ink">{event.message}</p><span className="shrink-0 text-[9px] text-ink-soft">{new Date(event.created_at).toLocaleTimeString()}</span></div>
                    <p className="mt-1 text-[9px] uppercase tracking-wide text-ink-soft">{String(event.event_type).replaceAll("_", " ")}</p>
                  </div>
                ))}
                {workerEvents.isError && <p role="alert" className="text-[11px] text-red-600">Worker activity could not be loaded.</p>}
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
