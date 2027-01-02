import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, KeyRound, ShieldAlert, LockKeyhole, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Entitlements } from "@/lib/billing.functions";
import { PasswordInput } from "@/components/PasswordInput";
import { GmailCredentialVault } from "@/components/GmailCredentialVault";

type Props = { email: string; profileName?: string | null; profileAvatarUrl?: string | null; entitlements?: Entitlements | null; onBack: () => void; onDeleteAccount: () => void; onOpenSubscription: () => void; initialPage?: AccountPage };
type AccountPage = "overview" | "changePassword" | "resetPassword" | "gmailCredentials";
const fieldClass = "mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-3 text-base text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

export function AccountDetailsPanel({ email, profileName, profileAvatarUrl, entitlements, onBack, onDeleteAccount, onOpenSubscription, initialPage = "overview" }: Props) {
  const [page, setPage] = useState<AccountPage>(initialPage);
  useEffect(() => { setPage(initialPage); }, [initialPage]);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changeBusy, setChangeBusy] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  async function changePassword() {
    if (!email) { toast.error("Your sign-in email could not be confirmed. Refresh and try again."); return; }
    if (!oldPassword) { toast.error("Enter your current password first."); return; }
    if (newPassword.length < 8) { toast.error("Your new password must be at least 8 characters."); return; }
    if (newPassword !== confirmPassword) { toast.error("The new passwords do not match."); return; }
    setChangeBusy(true);
    try {
      const { error: checkError } = await supabase.auth.signInWithPassword({ email, password: oldPassword });
      if (checkError) throw new Error("Your current password is incorrect.");
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setOldPassword(""); setNewPassword(""); setConfirmPassword("");
      toast.success("Your password has been changed.");
      setPage("overview");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Password could not be changed. Try again.");
    } finally { setChangeBusy(false); }
  }

  async function sendResetCode() {
    if (!email) { toast.error("Your sign-in email could not be confirmed. Refresh and try again."); return; }
    setResetBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false } });
      if (error) throw error;
      setResetRequested(true); setResetCode("");
      toast.success("A verification code has been sent to your account email.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the verification code.");
    } finally { setResetBusy(false); }
  }

  async function verifyAndResetPassword() {
    if (!/^\\d{6}$/.test(resetCode)) { toast.error("Enter the complete 6-digit verification code."); return; }
    if (resetPassword.length < 8) { toast.error("Your new password must be at least 8 characters."); return; }
    if (resetPassword !== resetConfirm) { toast.error("The new passwords do not match."); return; }
    setResetBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: resetCode, type: "email" });
      if (verifyError) throw verifyError;
      const { error } = await supabase.auth.updateUser({ password: resetPassword });
      if (error) throw error;
      setResetRequested(false); setResetCode(""); setResetPassword(""); setResetConfirm("");
      toast.success("Your password has been reset successfully.");
      setPage("overview");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Verification or password reset failed.");
    } finally { setResetBusy(false); }
  }

  const heading = page === "overview" ? "Account Management" : page === "changePassword" ? "Change Password" : page === "resetPassword" ? "Reset Password" : "Gmail Credentials";

  return (
    <div className="fixed inset-0 z-[60] flex min-h-[100dvh] w-full flex-col overflow-y-auto bg-white text-ink animate-fade-in">
      <header className="sticky top-0 z-10 flex min-h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-4">
        <button type="button" onClick={page === "overview" ? onBack : () => setPage("overview")} aria-label="Go back" className="flex size-10 shrink-0 items-center justify-center rounded-full active:bg-soft">
          <ChevronLeft className="size-5 text-brand" />
        </button>
        <h1 className="text-base font-bold text-ink">{heading}</h1>
      </header>

      {page === "overview" && (
        <main className="mx-auto w-full max-w-xl flex-1 space-y-4 p-4 pb-10">
          <section className="flex items-center gap-3 rounded-2xl border border-line bg-soft/40 p-4">
            <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-soft shadow-sm" aria-label="Your account profile">
              {profileAvatarUrl ? (
                <img src={profileAvatarUrl} alt={profileName ? `${profileName}'s Google profile photo` : "Google profile photo"} referrerPolicy="no-referrer" className="size-full object-cover" />
              ) : (
                <span className="text-lg font-bold text-brand">{(profileName || email || "?").trim().charAt(0).toUpperCase()}</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{profileName || email.split("@")[0] || "Your account"}</p>
              <p className="mt-0.5 break-all text-sm text-ink-soft">{email || "Email unavailable"}</p>
              <p className="mt-1 text-xs text-ink-soft">Your Google account profile.</p>
            </div>
          </section>

          {(() => {
            const plan = entitlements?.plan ?? "free";
            const labels: Record<string, string> = { starter: "Starter", standard: "Standard", premium: "Premium", promaxx: "Elite Studio ProMaxx", company: "Company", free: entitlements?.trialActive ? "Free Trial" : "Free Plan" };
            const active = plan !== "free" && (!entitlements?.planEndsAt || new Date(entitlements.planEndsAt).getTime() > Date.now());
            return (
              <button type="button" onClick={onOpenSubscription} className="flex min-h-[82px] w-full items-center gap-3 rounded-2xl border border-line bg-white p-4 text-left active:bg-soft">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10"><ShieldCheck className="size-5 text-brand" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-ink-soft">Subscription</span>
                  <span className="mt-1 block text-sm font-bold text-ink">{labels[plan] ?? plan}</span>
                  <span className="mt-1 block text-xs text-ink-soft">{active ? "Active subscription · Tap to view expiry and plan details" : entitlements?.trialActive ? "Trial active · Tap to view details" : "No active paid subscription · Tap to view plans"}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-soft" />
              </button>
            );
          })()}
          <button type="button" onClick={() => setPage("gmailCredentials")} className="flex min-h-[76px] w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left active:bg-soft">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10"><KeyRound className="size-5 text-brand" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Gmail Credentials</span><span className="mt-1 block text-xs text-ink-soft">Reveal or copy saved Inbox Cleanup App Passwords.</span></span>
            <ChevronRight className="size-5 shrink-0 text-ink-soft" />
          </button>
          <section className="overflow-hidden rounded-2xl border border-line divide-y divide-line">
            <button type="button" onClick={() => setPage("changePassword")} className="flex min-h-[76px] w-full items-center gap-3 px-4 py-3 text-left active:bg-soft">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10"><KeyRound className="size-5 text-brand" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Change Password</span><span className="mt-1 block text-xs text-ink-soft">Enter your current password to choose a new one.</span></span>
              <ChevronRight className="size-5 shrink-0 text-ink-soft" />
            </button>
            <button type="button" onClick={() => { setResetRequested(false); setPage("resetPassword"); }} className="flex min-h-[76px] w-full items-center gap-3 px-4 py-3 text-left active:bg-soft">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10"><LockKeyhole className="size-5 text-brand" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Reset Password</span><span className="mt-1 block text-xs text-ink-soft">Verify your email if you no longer know your current password.</span></span>
              <ChevronRight className="size-5 shrink-0 text-ink-soft" />
            </button>
          </section>
          <section className="rounded-2xl border border-red-200 bg-red-50/50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-700"><ShieldAlert className="size-4" /> Danger Zone</div>
            <p className="mt-2 text-xs leading-relaxed text-red-700/80">Account removal is separate from erasing workspace data. Your existing email confirmation and 15-day pending period remain in effect.</p>
            <button type="button" onClick={onDeleteAccount} className="mt-4 flex min-h-11 w-full items-center justify-between rounded-xl border border-red-600 px-4 text-sm font-semibold text-red-700 active:bg-red-100">
              Delete Account <ChevronRight className="size-5" />
            </button>
          </section>
        </main>
      )}

      {page === "gmailCredentials" && <GmailCredentialVault onBack={() => setPage("overview")} />}

      {page === "changePassword" && (
        <main className="mx-auto w-full max-w-xl flex-1 p-4">
          <p className="mb-5 text-sm leading-relaxed text-ink-soft">Enter your current password first. Once it is verified, you can set a new password.</p>
          <div className="space-y-4">
            <label className="block text-sm font-medium">Current password<PasswordInput value={oldPassword} onChange={e => setOldPassword(e.target.value)} autoComplete="current-password" className={fieldClass} /></label>
            <label className="block text-sm font-medium">New password<PasswordInput value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" className={fieldClass} /></label>
            <label className="block text-sm font-medium">Confirm new password<PasswordInput value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" className={fieldClass} /></label>
            <button type="button" disabled={changeBusy} onClick={() => void changePassword()} className="mt-2 min-h-12 w-full rounded-full bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">{changeBusy ? "Changing password…" : "Change Password"}</button>
          </div>
        </main>
      )}

      {page === "resetPassword" && (
        <main className="mx-auto w-full max-w-xl flex-1 p-4">
          <p className="mb-5 text-sm leading-relaxed text-ink-soft">If you don't know your current password, verify that you own this account through your registered email before choosing a new password.</p>
          {!resetRequested ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-line p-4"><p className="text-xs text-ink-soft">Verification code will be sent to</p><p className="mt-1 break-all text-sm font-semibold">{email || "Email unavailable"}</p></div>
              <button type="button" disabled={resetBusy} onClick={() => void sendResetCode()} className="min-h-12 w-full rounded-full bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">{resetBusy ? "Sending verification…" : "Send Verification Code"}</button>
            </div>
          ) : (
            <div className="space-y-4">
              <label className="block text-sm font-medium">Email verification code<input value={resetCode} onChange={e => setResetCode(e.target.value.replace(/\\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={fieldClass} /></label>
              <label className="block text-sm font-medium">New password<PasswordInput value={resetPassword} onChange={e => setResetPassword(e.target.value)} autoComplete="new-password" className={fieldClass} /></label>
              <label className="block text-sm font-medium">Confirm new password<PasswordInput value={resetConfirm} onChange={e => setResetConfirm(e.target.value)} autoComplete="new-password" className={fieldClass} /></label>
              <button type="button" disabled={resetBusy} onClick={() => void verifyAndResetPassword()} className="min-h-12 w-full rounded-full bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">{resetBusy ? "Verifying…" : "Verify & Reset Password"}</button>
              <button type="button" disabled={resetBusy} onClick={() => void sendResetCode()} className="w-full py-3 text-sm font-medium text-brand disabled:opacity-50">Send a new code</button>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
