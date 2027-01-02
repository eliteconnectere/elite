import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { listAccountGmailCredentials, revealAccountGmailAppPassword, setAccountCredentialRevealPin } from "@/lib/account-credentials.functions";

export function GmailCredentialVault() {
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinEntry, setPinEntry] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [editingPin, setEditingPin] = useState(false);
  const credentials = useQuery({ queryKey: ["account-gmail-credentials"], queryFn: () => listAccountGmailCredentials(), refetchOnWindowFocus: true });
  const data = credentials.data;

  async function savePin() {
    if (!/^\d{6}$/.test(pin) || pin !== confirmPin) { toast.error("Enter and confirm the same six-digit PIN."); return; }
    setBusy(true);
    try {
      await setAccountCredentialRevealPin({ data: { pin, confirmPin } });
      setPin(""); setConfirmPin(""); setEditingPin(false);
      toast.success("Credential reveal PIN saved.");
      await credentials.refetch();
    } catch (error) { toast.error(error instanceof Error ? error.message : "PIN could not be saved."); }
    finally { setBusy(false); }
  }

  async function reveal(profileId: string) {
    if (!/^\d{6}$/.test(pinEntry)) { toast.error("Enter your six-digit reveal PIN."); return; }
    setBusy(true);
    try {
      const result = await revealAccountGmailAppPassword({ data: { profileId, pin: pinEntry } });
      setRevealed(current => ({ ...current, [profileId]: result.appPassword }));
      setPinEntry(""); setSelected(null);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Credential could not be revealed."); }
    finally { setBusy(false); }
  }

  async function copy(profileId: string) {
    const value = revealed[profileId];
    if (!value) return;
    try { await navigator.clipboard.writeText(value); toast.success("Google App Password copied."); }
    catch { toast.error("Clipboard access was blocked. Reveal the code and copy it manually."); }
  }

  return <section className="space-y-3 rounded-2xl border border-line bg-white p-4">
    <div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-full bg-brand/10"><KeyRound className="size-4 text-brand" /></span><div><h2 className="text-sm font-bold text-ink">Gmail Credentials</h2><p className="text-[11px] text-ink-soft">View and copy saved Inbox Cleanup App Passwords.</p></div></div>
    {credentials.isLoading ? <p className="rounded-xl bg-soft p-3 text-xs text-ink-soft">Loading connected Gmail credentials…</p> : credentials.isError ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">Could not load credential details. Refresh and try again.</p> : <>
      {(!data?.pinConfigured || editingPin) ? <div className="space-y-2 rounded-xl border border-line p-3"><p className="text-xs font-semibold text-ink">Set a six-digit reveal PIN</p><p className="text-[11px] leading-relaxed text-ink-soft">This PIN protects the reveal and copy action. It is stored as a salted server-side hash, not as plain text. Five incorrect attempts trigger a 15-minute lockout.</p><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0,6))} placeholder="Create 6-digit PIN" className="min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0,6))} placeholder="Confirm PIN" className="min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /><button type="button" disabled={busy || pin.length!==6 || confirmPin.length!==6} onClick={() => void savePin()} className="min-h-11 w-full rounded-lg bg-brand px-3 text-xs font-bold text-white disabled:opacity-40">{busy ? "Saving…" : "Save reveal PIN"}</button></div> : <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-[11px] text-emerald-800"><ShieldCheck className="size-4 shrink-0" /> Six-digit credential reveal protection is enabled.</div>}
      <div className="space-y-2">{(data?.profiles ?? []).length === 0 ? <p className="rounded-xl bg-soft p-3 text-xs text-ink-soft">No connected Gmail accounts found.</p> : (data?.profiles ?? []).map((profile: { id: string; email: string; credentialType: "google_app_password" | "oauth" }) => <div key={profile.id} className="rounded-xl border border-line p-3"><div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="break-all text-xs font-semibold text-ink">{profile.email}</p><p className="mt-1 text-[10px] text-ink-soft">{profile.credentialType === "google_app_password" ? "Google App Password · saved in Inbox Cleanup" : "Google OAuth connection · no App Password stored"}</p></div>{profile.credentialType === "google_app_password" && (revealed[profile.id] ? <button type="button" onClick={() => setRevealed(current => { const next={...current}; delete next[profile.id]; return next; })} aria-label="Hide password" className="grid size-9 shrink-0 place-items-center rounded-lg border border-line"><EyeOff className="size-4" /></button> : <button type="button" onClick={() => setSelected(profile.id)} aria-label="Reveal password" disabled={!data?.pinConfigured} className="grid size-9 shrink-0 place-items-center rounded-lg border border-line disabled:opacity-40"><Eye className="size-4" /></button>)}</div>
        {selected === profile.id && <div className="mt-3 space-y-2 border-t border-line pt-3"><label className="block text-[11px] font-semibold">Enter six-digit reveal PIN<input type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pinEntry} onChange={e => setPinEntry(e.target.value.replace(/\D/g, "").slice(0,6))} className="mt-1 min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /></label><div className="flex gap-2"><button type="button" onClick={() => { setSelected(null); setPinEntry(""); }} className="min-h-10 flex-1 rounded-lg border border-line text-xs font-semibold">Cancel</button><button type="button" disabled={busy || pinEntry.length!==6} onClick={() => void reveal(profile.id)} className="min-h-10 flex-1 rounded-lg bg-brand text-xs font-bold text-white disabled:opacity-40">{busy ? "Checking…" : "Verify & Reveal"}</button></div></div>}
        {revealed[profile.id] && <div className="mt-3 flex items-center gap-2 rounded-lg bg-soft p-2"><code className="min-w-0 flex-1 break-all text-sm font-semibold tracking-wider">{(revealed[profile.id] ?? "").replace(/(.{4})/g,"$1 ").trim()}</code><button type="button" onClick={() => void copy(profile.id)} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-brand px-3 text-[11px] font-bold text-white"><Copy className="size-3.5" /> Copy</button></div>}
      </div>)}</div>
      {data?.pinConfigured && <button type="button" onClick={() => { setPin(""); setConfirmPin(""); setRevealed({}); setEditingPin(true); }} className="w-full border-t border-line pt-3 text-left text-[11px] font-semibold text-brand">Change reveal PIN</button>}
    </>}
  </section>;
}
