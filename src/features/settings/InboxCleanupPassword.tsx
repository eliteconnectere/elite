import { useState } from "react";
import { saveInboxCleanupAppPassword } from "@/lib/inbox-cleanup.functions";

export function InboxCleanupPasswordSetup({ profileId, email, enabled }: { profileId: string; email: string; enabled: boolean }) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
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
          disabled={saving || password.replace(/\\s+/g, "").length !== 16}
          onClick={() => {
            setSaving(true);
            setError("");
            void saveInboxCleanupAppPassword({ data: { profileId, appPassword: password } })
              .then(() => { setSaved(true); setPassword(""); })
              .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not save the App Password."))
              .finally(() => setSaving(false));
          }}
          className="shrink-0 rounded-lg bg-brand px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40"
        >{saving ? "Saving…" : "Save securely"}</button>
      </div>
      {saved && <p className="mt-1 text-[10px] font-semibold text-emerald-700">Encrypted credential saved.</p>}
      {error && <p className="mt-1 text-[10px] text-red-600">{error}</p>}
    </div>
  );
}
