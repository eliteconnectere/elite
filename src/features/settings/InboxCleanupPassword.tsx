import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getInboxCleanupProfileStatus, saveInboxCleanupAppPassword } from "@/lib/inbox-cleanup.functions";

const GOOGLE_APP_PASSWORDS_URL = "https://myaccount.google.com/apppasswords";

export function InboxCleanupPasswordSetup({ profileId, email, enabled }: { profileId: string; email: string; enabled: boolean }) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const status = useQuery({
    queryKey: ["inbox-cleanup-profile-status", profileId],
    queryFn: () => getInboxCleanupProfileStatus({ data: { profileId } }),
    enabled,
    refetchInterval: 30_000,
  });
  if (!enabled) return null;
  const normalizedPassword = password.replace(/\s+/g, "");
  const canSave = normalizedPassword.length === 16 && /^[A-Za-z0-9]{16}$/.test(normalizedPassword);

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setError("");
    try {
      await saveInboxCleanupAppPassword({ data: { profileId, appPassword: normalizedPassword } });
      setSaved(true);
      setPassword("");
      await status.refetch();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the App Password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-3 rounded-xl border border-line bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-bold text-ink">Google App Password</p>
          <p className="mt-0.5 break-all text-[11px] text-ink-soft">{email}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${status.data?.connectionStatus === "connected" ? "bg-emerald-50 text-emerald-700" : status.data?.connectionStatus === "error" ? "bg-red-50 text-red-700" : "bg-soft text-ink-soft"}`}>
          {status.data?.connectionStatus === "connected" ? "Connected" : status.data?.connectionStatus === "error" ? "Needs attention" : "Awaiting check"}
        </span>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">Create this 16-character code inside your Google Account. Elite Connectere encrypts it on the server and never displays the saved code again.</p>
      <form onSubmit={submitPassword} className="mt-3 space-y-2.5">
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={email}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
        />
        <a
          href={GOOGLE_APP_PASSWORDS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-brand/30 bg-brand-soft px-3 py-2.5 text-[12px] font-bold text-brand hover:bg-brand/10"
        >
          Get 16-char code from Google <span aria-hidden="true">↗</span>
        </a>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-ink">16-character Google App Password</span>
          <div className="relative">
          <input
            type={showPassword ? "text" : "password"}
            name="google-app-password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => { const compact = event.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 16); setPassword(compact.match(/.{1,4}/g)?.join(" ") ?? ""); setError(""); setSaved(false); }}
            placeholder="xxxx xxxx xxxx xxxx"
            aria-label={`Google App Password for ${email}`}
            maxLength={19}
            inputMode="text"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            required
            className="min-h-12 w-full rounded-lg border border-line bg-white py-2.5 pl-3 pr-12 text-[14px] tracking-[0.12em] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          />
          <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide Google App Password" : "Show Google App Password"} aria-pressed={showPassword} className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-ink-soft hover:bg-soft">
            {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </button>
          </div>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] text-ink-soft">{normalizedPassword.length}/16 characters · Paste or type the code; spaces are added automatically.</p>
          <button
            type="submit"
            disabled={saving || !canSave}
            className="min-h-10 rounded-lg bg-brand px-4 py-2 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >{saving ? "Saving securely…" : "Save securely"}</button>
        </div>
      </form>
      {saved && <p role="status" className="mt-2 text-[11px] font-semibold text-emerald-700">Encrypted App Password saved successfully.</p>}
      {error && <p role="alert" className="mt-2 text-[11px] text-red-600">{error}</p>}
      {status.data?.lastCheckedAt && <p className="mt-2 text-[10px] text-ink-soft">Last connection check: {new Date(status.data.lastCheckedAt).toLocaleString()}</p>}
      {status.data?.lastError && <p className="mt-1 break-words text-[10px] text-red-600">{status.data.lastError}</p>}
    </section>
  );
}
