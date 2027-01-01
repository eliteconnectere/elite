import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getInboxCleanupProfileStatus, saveInboxCleanupAppPassword } from "@/lib/inbox-cleanup.functions";
import { setBackgroundWorkerEnabled } from "@/lib/worker.functions";

export function InboxCleanupPasswordSetup({ profileId, email, enabled }: { profileId: string; email: string; enabled: boolean }) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [workerMessage, setWorkerMessage] = useState("");
  const [workerBusy, setWorkerBusy] = useState(false);
  const status = useQuery({ queryKey: ["inbox-cleanup-profile-status", profileId], queryFn: () => getInboxCleanupProfileStatus({ data: { profileId } }), enabled, refetchInterval: 60_000 });
  if (!enabled) return null;
  return (
    <div className="mt-2 rounded-lg border border-line bg-white p-2.5">
      <p className="text-[10px] font-semibold text-ink">App Password · {email}</p>
      <p className="mt-0.5 text-[10px] leading-relaxed text-ink-soft">Google App Passwords are 16 characters. This is stored encrypted on the server and is never sent back to this screen.</p>
      <div className="mt-2 flex gap-2">
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => { setPassword(event.target.value); setError(""); setSaved(false); }}
          placeholder="16-character App Password"
          aria-label={`Google App Password for ${email}`}
          className="min-w-0 flex-1 rounded-lg border border-line px-2.5 py-2 text-[11px] text-ink"
        />
        <button
          type="button"
          disabled={saving || password.replace(/\s+/g, "").length !== 16}
          onClick={() => {
            setSaving(true);
            setError("");
            void saveInboxCleanupAppPassword({ data: { profileId, appPassword: password } })
              .then(() => { setSaved(true); setPassword(""); void status.refetch(); })
              .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not save the App Password."))
              .finally(() => setSaving(false));
          }}
          className="shrink-0 rounded-lg bg-brand px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40"
        >{saving ? "Saving…" : "Save securely"}</button>
      </div>
      {saved && <p className="mt-1 text-[10px] font-semibold text-emerald-700">Encrypted credential saved.</p>}
      {error && <p className="mt-1 text-[10px] text-red-600">{error}</p>}
      <div className="mt-2 rounded-md bg-soft px-2.5 py-2">
        <p className="text-[10px] font-semibold text-ink">Mailbox monitor: {status.data?.connectionStatus === "connected" ? "Connected" : status.data?.connectionStatus === "error" ? "Needs attention" : "Waiting for worker check"}</p>
        {status.data?.lastCheckedAt && <p className="mt-0.5 text-[9px] text-ink-soft">Last checked: {new Date(status.data.lastCheckedAt).toLocaleString()}</p>}
        {status.data?.lastError && <p className="mt-0.5 text-[9px] text-red-600">{status.data.lastError}</p>}
        <button type="button" disabled={workerBusy} onClick={() => {
          setWorkerBusy(true); setWorkerMessage("");
          void setBackgroundWorkerEnabled({ data: { enabled: true } })
            .then(() => setWorkerMessage("Background Worker enabled. Mailbox checks will run during your saved schedule."))
            .catch((reason: unknown) => setWorkerMessage(reason instanceof Error ? reason.message : "Background Worker could not be enabled."))
            .finally(() => setWorkerBusy(false));
        }} className="mt-2 rounded-lg border border-brand px-2.5 py-1.5 text-[10px] font-bold text-brand disabled:opacity-50">{workerBusy ? "Enabling…" : "Enable Background Worker"}</button>
        {workerMessage && <p className="mt-1 text-[9px] text-ink-soft">{workerMessage}</p>}
      </div>
    </div>
  );
}
