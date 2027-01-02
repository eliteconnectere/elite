import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Eye, EyeOff, KeyRound, ShieldCheck, ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { listAccountGmailCredentials, revealAccountGmailAppPassword, setAccountCredentialRevealPin } from "@/lib/account-credentials.functions";
import { supabase } from "@/integrations/supabase/client";

export function GmailCredentialVault({ onBack }: { onBack: () => void }) {
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [pinEntry, setPinEntry] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [editingPin, setEditingPin] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const credentials = useQuery({ queryKey: ["account-gmail-credentials"], queryFn: () => listAccountGmailCredentials(), refetchOnWindowFocus: true });
  const data = credentials.data;

  async function savePin() {
    if (!/^\d{6}$/.test(pin) || pin !== confirmPin) { toast.error("Enter and confirm the same six-digit PIN."); return; }
    setBusy(true);
    try {
      await setAccountCredentialRevealPin({ data: { pin, confirmPin, ...(data?.pinConfigured ? { currentPin } : {}) } });
      setPin(""); setConfirmPin(""); setCurrentPin(""); setEditingPin(false); setForgotMode(false); setOtpSent(false);
      toast.success("Credential reveal PIN saved.");
      await credentials.refetch();
    } catch (error) { toast.error(error instanceof Error ? error.message : "PIN could not be saved."); }
    finally { setBusy(false); }
  }

  async function sendRecoveryCode() {
    setBusy(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user?.email) throw new Error("Your verified account email could not be confirmed.");
      const { error } = await supabase.auth.signInWithOtp({ email: userData.user.email, options: { shouldCreateUser: false } });
      if (error) throw error;
      setOtpSent(true);
      toast.success("A recovery code was sent to your registered email.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not send recovery code."); }
    finally { setBusy(false); }
  }

  async function recoverPin() {
    if (!/^\d{6}$/.test(otp)) { toast.error("Enter the six-digit email verification code."); return; }
    setBusy(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user?.email) throw new Error("Your verified account email could not be confirmed.");
      const { error } = await supabase.auth.verifyOtp({ email: userData.user.email, token: otp, type: "email" });
      if (error) throw error;
      setForgotMode(false); setEditingPin(true); setOtp(""); setOtpSent(false); setCurrentPin("");
      toast.success("Email verified. Create a new reveal PIN.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Email verification failed."); }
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
    finally { setBusy(false); await credentials.refetch(); }
  }

  async function copy(profileId: string) {
    const value = revealed[profileId];
    if (!value) return;
    try { await navigator.clipboard.writeText(value); toast.success("Google App Password copied."); }
    catch { toast.error("Clipboard access was blocked. You can copy the revealed password manually."); }
  }

  return <main className="mx-auto w-full max-w-xl flex-1 space-y-4 p-4 pb-10">
    <button type="button" onClick={onBack} className="flex items-center gap-2 text-sm font-semibold text-brand"><ChevronLeft className="size-4" /> Account Management</button>
    <section className="space-y-3 rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-full bg-brand/10"><KeyRound className="size-4 text-brand" /></span><div><h2 className="text-sm font-bold text-ink">Gmail Credential Vault</h2><p className="text-[11px] text-ink-soft">Saved passwords for Inbox Cleanup Gmail accounts only.</p></div></div>
      {credentials.isLoading ? <p className="rounded-xl bg-soft p-3 text-xs text-ink-soft">Loading Inbox Cleanup credentials…</p> : credentials.isError ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">Could not load saved credentials. Refresh and try again.</p> : <>
        {(!data?.pinConfigured || editingPin) && <div className="space-y-2 rounded-xl border border-line p-3">
          <p className="text-xs font-semibold text-ink">{data?.pinConfigured ? "Change reveal PIN" : "Create reveal PIN"}</p>
          {data?.pinConfigured && !forgotMode && <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={currentPin} onChange={e => setCurrentPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Current six-digit PIN" className="min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" />}
          {forgotMode ? <>{!otpSent ? <button type="button" disabled={busy} onClick={() => void sendRecoveryCode()} className="min-h-10 w-full rounded-lg border border-line text-xs font-semibold">{busy ? "Sending…" : "Send email verification code"}</button> : <><input value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" maxLength={6} placeholder="Email verification code" className="min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /><button type="button" disabled={busy || otp.length!==6} onClick={() => void recoverPin()} className="min-h-10 w-full rounded-lg bg-brand text-xs font-bold text-white">{busy ? "Verifying…" : "Verify email"}</button></>}</> : <><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="New six-digit PIN" className="min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={confirmPin} onChange={e=>setConfirmPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Confirm new PIN" className="min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /><button type="button" disabled={busy || pin.length!==6 || confirmPin.length!==6 || (data?.pinConfigured && currentPin.length!==6)} onClick={() => void savePin()} className="min-h-11 w-full rounded-lg bg-brand px-3 text-xs font-bold text-white disabled:opacity-40">{busy ? "Saving…" : "Save reveal PIN"}</button></>}
          {data?.pinConfigured && <button type="button" onClick={() => { setForgotMode(true); setOtpSent(false); setOtp(""); }} className="text-xs font-semibold text-brand">Forgot reveal PIN?</button>}
          <button type="button" onClick={() => { setEditingPin(false); setForgotMode(false); setCurrentPin(""); setPin(""); setConfirmPin(""); }} className="ml-3 text-xs text-ink-soft">Cancel</button>
        </div>}
        {data?.pinConfigured && !editingPin && <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-[11px] text-emerald-800"><ShieldCheck className="size-4 shrink-0" /> Reveal protection is enabled.</div>}
        <div className="space-y-2">{(data?.profiles ?? []).length === 0 ? <p className="rounded-xl bg-soft p-3 text-xs text-ink-soft">No Gmail accounts are currently linked to Inbox Cleanup.</p> : (data?.profiles ?? []).map((profile: { id: string; email: string; hasSavedCredential: boolean; enabled: boolean; connectionStatus: string; lastCheckedAt: string | null }) => <div key={profile.id} onClick={() => { setSelected(current => current === profile.id ? null : profile.id); setPinEntry(""); }} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(current => current === profile.id ? null : profile.id); setPinEntry(""); } }} role="button" tabIndex={0} aria-expanded={selected === profile.id} className="cursor-pointer rounded-xl border border-line p-3 text-left focus:outline-none focus:ring-2 focus:ring-brand/30">
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="break-all text-xs font-semibold text-ink">{profile.email}</p><p className="mt-1 text-[10px] text-ink-soft">{profile.hasSavedCredential ? "Saved Inbox Cleanup App Password · Tap to reveal" : "No App Password saved · Tap for setup instructions"} · {profile.enabled ? "Enabled" : "Disconnected"} · {profile.connectionStatus}</p></div>{profile.hasSavedCredential && (revealed[profile.id] ? <button type="button" onClick={event => { event.stopPropagation(); setRevealed(current=>{const next={...current};delete next[profile.id];return next;}); }} aria-label="Hide password" className="grid size-9 shrink-0 place-items-center rounded-lg border border-line"><EyeOff className="size-4" /></button> : <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg border border-line"><Eye className="size-4" /></span>)}</div>
          {selected === profile.id && (profile.hasSavedCredential ? <div className="mt-3 space-y-2 border-t border-line pt-3"><label className="block text-[11px] font-semibold">Enter six-digit reveal PIN<input onClick={event => event.stopPropagation()} type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pinEntry} onChange={e=>setPinEntry(e.target.value.replace(/\D/g,"").slice(0,6))} className="mt-1 min-h-11 w-full rounded-lg border border-line px-3 text-base tracking-[0.3em]" /></label><div className="flex gap-2"><button type="button" onClick={event=>{event.stopPropagation();setSelected(null);setPinEntry("");}} className="min-h-10 flex-1 rounded-lg border border-line text-xs font-semibold">Cancel</button><button type="button" disabled={busy || pinEntry.length!==6} onClick={event=>{event.stopPropagation();void reveal(profile.id);}} className="min-h-10 flex-1 rounded-lg bg-brand text-xs font-bold text-white disabled:opacity-40">{busy ? "Checking…" : "Verify & Reveal"}</button></div></div> : <div className="mt-3 space-y-1 border-t border-line pt-3 text-[11px] text-amber-800"><p className="font-semibold">There is currently no password to reveal for this Gmail account.</p><p>Open Inbox Cleanup → account connection, enter a Google App Password for this Gmail address, and save/verify it. Return here, tap this account, and enter your six-digit reveal PIN.</p></div>)}
          {revealed[profile.id] && <div onClick={event=>event.stopPropagation()} className="mt-3 flex items-center gap-2 rounded-lg bg-soft p-2"><code className="min-w-0 flex-1 break-all text-sm font-semibold tracking-wider">{revealed[profile.id]?.replace(/(.{4})/g,"$1 ").trim() ?? ""}</code><button type="button" onClick={()=>void copy(profile.id)} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-brand px-3 text-[11px] font-bold text-white"><Copy className="size-3.5" /> Copy</button></div>}
        </div>)}</div>
        {data?.pinConfigured && !editingPin && <button type="button" onClick={()=>{setPin("");setConfirmPin("");setCurrentPin("");setRevealed({});setEditingPin(true);}} className="w-full border-t border-line pt-3 text-left text-[11px] font-semibold text-brand">Change reveal PIN</button>}
      </>}
    </section>
  </main>;
}
