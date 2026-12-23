import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Mail } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { normalizeGmailAddress, isValidGmailAddress } from "@/lib/gmail-email";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in · Elite Connectere" },
      {
        name: "description",
        content:
          "Sign in to Elite Connectere to use your campaign workspace and Rex AI Workspace Agent.",
      },
      { property: "og:title", content: "Sign in · Elite Connectere" },
      {
        property: "og:description",
        content: "Sign in to your Elite Connectere workspace and use Rex AI Workspace Agent.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [authStep, setAuthStep] = useState<"credentials" | "signup-otp" | "recovery-otp" | "new-password">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const autoVerifyAttemptRef = useRef("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState(0);
  const [cooldownDeadline, setCooldownDeadline] = useState(0);
  const cooldownPurpose = authStep === "signup-otp" ? "signup" : "recovery";
  const cooldownStorageKey = "elite-auth-email-cooldown:" + cooldownPurpose + ":" + email.trim().toLowerCase();
  const cooldownActive = countdownSeconds > 0;

  const cooldownWindowMs = 24 * 60 * 60 * 1000;

  function readEmailCooldown(purpose: "signup" | "recovery", emailAddress: string) {
    const key = "elite-auth-email-cooldown:" + purpose + ":" + emailAddress.trim().toLowerCase();
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) || "{}");
      const storedAttempts = Math.max(0, Number(saved.attempts) || 0);
      // Migrate cooldown records created before windowStart was stored.
      const windowStart = Number(saved.windowStart) || (storedAttempts > 0 ? Date.now() : 0);
      if (!windowStart || Date.now() - windowStart >= cooldownWindowMs) {
        return { attempts: 0, windowStart: Date.now(), deadline: 0 };
      }
      return {
        attempts: storedAttempts,
        windowStart,
        deadline: Math.max(0, Number(saved.deadline) || 0),
      };
    } catch {
      return { attempts: 0, windowStart: Date.now(), deadline: 0 };
    }
  }

  function writeEmailCooldown(purpose: "signup" | "recovery", emailAddress: string, attempts: number, durationSeconds: number, windowStart: number) {
    const key = "elite-auth-email-cooldown:" + purpose + ":" + emailAddress.trim().toLowerCase();
    const deadline = Date.now() + durationSeconds * 1000;
    const state = { attempts, windowStart, deadline };
    try { window.localStorage.setItem(key, JSON.stringify(state)); } catch {}
    setCooldownDeadline(deadline);
    setCountdownSeconds(durationSeconds);
  }

  function startInitialEmailCooldown(purpose: "signup" | "recovery", emailAddress = email) {
    const saved = readEmailCooldown(purpose, emailAddress);
    // The first request gets 60 seconds. Once that cooldown has expired,
    // another successful request advances the same persisted escalation ladder.
    const isFirstRequest = saved.deadline === 0 && saved.attempts === 0;
    const nextAttempt = isFirstRequest ? 0 : saved.attempts + 1;
    const ladder = [60, 180, 300, 600, 1800, 3600];
    const duration = ladder[Math.min(nextAttempt, ladder.length - 1)] ?? 3600;
    writeEmailCooldown(purpose, emailAddress, nextAttempt, duration, saved.windowStart);
  }

  async function clearSuccessfulAuthCooldowns(emailAddress: string) {
    const normalizedEmail = emailAddress.trim().toLowerCase();
    try {
      const { error } = await supabase.rpc("clear_my_auth_email_cooldowns");
      if (error) {
        console.error("[auth-cooldown] Could not clear server cooldown after successful authentication:", error);
        return;
      }
      for (const purpose of ["recovery", "signup"] as const) {
        window.localStorage.removeItem(
          "elite-auth-email-cooldown:" + purpose + ":" + normalizedEmail,
        );
      }
      setCooldownDeadline(0);
      setCountdownSeconds(0);
    } catch (error) {
      console.error("[auth-cooldown] Could not clear local cooldown state:", error);
    }
  }

  function formatCountdown(totalSeconds: number) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes + ":" + String(seconds).padStart(2, "0");
  }

  // Restore the persisted deadline when the email or auth flow changes.
  useEffect(() => {
    let deadline = 0;
    try {
      const saved = JSON.parse(window.localStorage.getItem(cooldownStorageKey) || "{}");
      deadline = Number(saved.deadline) || 0;
    } catch {}
    setCooldownDeadline(deadline);
  }, [cooldownStorageKey]);

  // Drive the visible countdown from an in-memory deadline so it updates live,
  // rather than depending on a refresh or another button interaction.
  useEffect(() => {
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((cooldownDeadline - Date.now()) / 1000));
      setCountdownSeconds(remaining);
      // Keep the attempt history after the timer reaches zero. Removing this
      // record here reset the escalation ladder every time the user returned.
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [cooldownDeadline, cooldownStorageKey]);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn("[auth] Could not restore the existing session", error);
          return;
        }
        if (data.session) void navigate({ to: "/app" });
      })
      .catch((error: unknown) => {
        if (active) console.warn("[auth] Session restoration failed", error);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    setMessageIsError(false);
    const cleanEmail = normalizeGmailAddress(email);
    if (!isValidGmailAddress(cleanEmail)) {
      setMessage("Enter a Gmail username or a valid @gmail.com address.");
      setMessageIsError(true);
      return;
    }
    setEmail(cleanEmail);
    setBusy(true);

    try {
      if (mode === "up") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) throw error;

        // Supabase returns an empty identities array when this email already
        // belongs to an account. Do not show the new-account OTP flow again.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMode("in");
          setAuthStep("credentials");
          setEmail(cleanEmail);
          setMessage("An account already exists with this email address. Sign in with your password, or use Forgot password? if you cannot remember it.");
          return;
        }

        if (data.session) {
          void navigate({ to: "/app" });
          return;
        }

        setEmail(cleanEmail);
        setToken("");
        setAuthStep("signup-otp");
        startInitialEmailCooldown("signup", cleanEmail);
        setMessage("We sent a 6-digit verification code to " + cleanEmail + ". Enter it below to activate your account.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
        await clearSuccessfulAuthCooldowns(cleanEmail);
        void navigate({ to: "/app" });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (!/^\d{6}$/.test(token)) {
      setMessage("Enter the complete 6-digit verification code.");
      setMessageIsError(true);
      return;
    }

    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token,
        type: authStep === "recovery-otp" ? "recovery" : "signup",
      });
      if (error) throw error;
      if (authStep === "recovery-otp") {
        setToken("");
        setAuthStep("new-password");
        setMessage("Email verified. Choose your new password.");
        return;
      }
      toast.success("Email verified. Your account is ready.");
      void navigate({ to: "/app" });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not verify that code.");
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  // Automatically verify a complete OTP supplied by browser or OS autofill.
  // Attempt each code only once to avoid retry loops after an invalid code.
  useEffect(() => {
    if ((authStep !== "signup-otp" && authStep !== "recovery-otp") || token.length !== 6 || busy) return;
    if (autoVerifyAttemptRef.current === token) return;
    autoVerifyAttemptRef.current = token;
    void verifyCode();
  }, [token, authStep, busy]);

  async function resendCode() {
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const normalizedEmail = normalizeGmailAddress(email);
      if (!isValidGmailAddress(normalizedEmail)) throw new Error("Enter a valid @gmail.com address.");
      setEmail(normalizedEmail);
      const purpose = authStep === "recovery-otp" ? "recovery" : "signup";
      const { data, error } = await supabase.functions.invoke("auth-email-cooldown", {
        body: { email: normalizedEmail, purpose },
      });
      if (error) throw error;
      if (!data?.ok) {
        const retrySeconds = Math.max(1, Number(data?.retry_after_seconds) || 1);
        const saved = readEmailCooldown(purpose, normalizedEmail);
        writeEmailCooldown(
          purpose,
          normalizedEmail,
          Math.max(0, Number(data?.attempts) || saved.attempts),
          retrySeconds,
          saved.windowStart,
        );
        throw new Error("Please wait " + formatCountdown(retrySeconds) + " before requesting another code.");
      }
      const saved = readEmailCooldown(purpose, normalizedEmail);
      writeEmailCooldown(
        purpose,
        normalizedEmail,
        Number(data.attempts) || saved.attempts + 1,
        Math.max(1, Number(data.cooldown_seconds) || 60),
        saved.windowStart,
      );
      setToken("");
      setMessage("A new verification code has been requested. Check your inbox and spam folder.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not resend the code. Please try again later.");
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  async function forgot() {
    const cleanEmail = normalizeGmailAddress(email);
    if (!isValidGmailAddress(cleanEmail)) {
      setMessage("Enter a Gmail username or a valid @gmail.com address.");
      setMessageIsError(true);
      return;
    }
    setEmail(cleanEmail);
    if (!cleanEmail) {
      setMessage("Enter your email address to receive a recovery code.");
      setMessageIsError(true);
      return;
    }
    // Guard against the brief UI hydration window after reopening the app:
    // never issue another recovery email while the stored deadline is active.
    const persistedCooldown = readEmailCooldown("recovery", cleanEmail);
    if (persistedCooldown.deadline > Date.now()) {
      setCooldownDeadline(persistedCooldown.deadline);
      setCountdownSeconds(Math.ceil((persistedCooldown.deadline - Date.now()) / 1000));
      setAuthStep("recovery-otp");
      setMessage("Please wait for the existing resend timer to finish.");
      return;
    }
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const { data, error } = await supabase.functions.invoke("auth-email-cooldown", {
        body: { email: cleanEmail, purpose: "recovery" },
      });
      if (error) throw error;
      if (!data?.ok) {
        const retrySeconds = Math.max(1, Number(data?.retry_after_seconds) || 1);
        const saved = readEmailCooldown("recovery", cleanEmail);
        writeEmailCooldown(
          "recovery",
          cleanEmail,
          Math.max(0, Number(data?.attempts) || saved.attempts),
          retrySeconds,
          saved.windowStart,
        );
        setAuthStep("recovery-otp");
        throw new Error("Please wait " + formatCountdown(retrySeconds) + " before requesting another recovery code.");
      }
      setEmail(cleanEmail);
      setToken("");
      setAuthStep("recovery-otp");
      const saved = readEmailCooldown("recovery", cleanEmail);
      writeEmailCooldown(
        "recovery",
        cleanEmail,
        Number(data.attempts) || saved.attempts + 1,
        Math.max(1, Number(data.cooldown_seconds) || 60),
        saved.windowStart,
      );
      setMessage("If an account exists for that address, a 6-digit recovery code has been sent. Check your inbox and spam folder.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not request an account recovery code.");
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  async function saveNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      setMessage("Your new password must contain at least 6 characters.");
      setMessageIsError(true);
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("The new password and confirmation do not match.");
      setMessageIsError(true);
      return;
    }
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      await clearSuccessfulAuthCooldowns(email);
      await supabase.auth.signOut();
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setToken("");
      setMode("in");
      setAuthStep("credentials");
      setMessage("Your password has been changed. Sign in with your new password.");
      toast.success("Password updated successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update your password.");
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setMessage("");
    setMessageIsError(false);
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + "/auth/callback" },
      });
      if (error) throw error;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      toast.error("Google sign-in failed: " + msg);
      setMessage("Google sign-in failed: " + msg);
      setMessageIsError(true);
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-white">
      <header className="border-b border-line px-4 py-3.5">
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-full bg-ink">
            <div className="flex size-5 items-center justify-center rounded-[6px] bg-brand">
              <Mail className="size-3 text-white" />
            </div>
          </div>
          <span className="text-[15px] font-semibold text-ink">
            Elite <span className="text-brand">Connectere</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-6">
        {authStep === "signup-otp" || authStep === "recovery-otp" ? (
          <>
            <h1 className="text-[20px] font-bold leading-tight text-ink">{authStep === "recovery-otp" ? "Recover your account" : "Verify your email"}</h1>
            <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">
              Enter the 6-digit {authStep === "recovery-otp" ? "recovery" : "verification"} code sent to {email}. If you do not see it, check your spam folder.
            </p>
            <form onSubmit={verifyCode} className="mt-4 space-y-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={token}
                onChange={(e) => setToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                aria-label="6-digit verification code"
                className="w-full rounded-xl border border-line px-3 py-3 text-center text-[20px] tracking-[0.45em] text-ink outline-none focus:border-ink/30"
              />
              <button
                type="submit"
                disabled={busy || token.length !== 6}
                className="w-full rounded-xl bg-brand px-3 py-2.5 text-[13px] font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Verifying…" : authStep === "recovery-otp" ? "Verify code" : "Verify email"}
              </button>
            </form>
            <button
              type="button"
              onClick={resendCode}
              disabled={busy || cooldownActive}
              className="mt-3 text-[12px] font-semibold text-brand disabled:opacity-50"
            >
              {cooldownActive ? (
                <>Resend code in <span className="inline-block font-bold tabular-nums">{formatCountdown(countdownSeconds)}</span></>
              ) : authStep === "recovery-otp" ? "Resend recovery code" : "Resend verification code"}
            </button>
            <div>
              <button
                type="button"
                onClick={() => {
                  setToken("");
                  setMessage("");
                  setMessageIsError(false);
                  setAuthStep("credentials");
                }}
                disabled={busy}
                className="mt-3 block text-[12px] font-semibold text-ink-soft"
              >
                Back to sign in
              </button>
            </div>
          </>
        ) : authStep === "new-password" ? (
          <>
            <h1 className="text-[20px] font-bold leading-tight text-ink">Choose a new password</h1>
            <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">Your email is verified. Enter your new password twice to finish recovery.</p>
            <form onSubmit={saveNewPassword} className="mt-4 space-y-2">
              <PasswordInput required minLength={6} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" className="w-full rounded-xl border border-line px-3 py-2.5 text-[13px] text-ink outline-none focus:border-ink/30" />
              <PasswordInput required minLength={6} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" className="w-full rounded-xl border border-line px-3 py-2.5 text-[13px] text-ink outline-none focus:border-ink/30" />
              <button type="submit" disabled={busy || !newPassword || !confirmPassword} className="w-full rounded-xl bg-brand px-3 py-2.5 text-[13px] font-semibold text-white disabled:opacity-50">{busy ? "Updating…" : "Save new password"}</button>
            </form>
            <button type="button" onClick={() => { setAuthStep("credentials"); setToken(""); setMessage(""); setMessageIsError(false); }} className="mt-3 text-[12px] font-semibold text-ink-soft">Back to sign in</button>
          </>
        ) : (

          <>
            <h1 className="text-[20px] font-bold leading-tight text-ink">
              {mode === "in" ? "Sign in" : "Create your account"}
            </h1>
            <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">
              This is your Master Login. Campaign Gmail profiles are connected separately inside your workspace. Rex is designed to operate across your own Elite Connectere workspace. Rex works directly on routine tasks and asks for approval only before sending an email campaign or Private Chat message.
            </p>

            <button
              type="button"
              onClick={google}
              disabled={busy}
              className="mt-4 w-full rounded-xl border border-line px-3 py-2.5 text-[13px] font-semibold text-ink disabled:opacity-50"
            >
              Continue with Google
            </button>

            <div className="my-3 flex items-center gap-2">
              <span className="h-px flex-1 bg-line" />
              <span className="text-[11px] text-ink-soft">or</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={submit} className="space-y-2">
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setEmail((value) => normalizeGmailAddress(value))}
                placeholder="yourname or yourname@gmail.com"
                className="w-full rounded-xl border border-line px-3 py-2.5 text-[13px] text-ink outline-none focus:border-ink/30"
              />
              <PasswordInput
                required
                minLength={6}
                autoComplete={mode === "up" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-line px-3 py-2.5 text-[13px] text-ink outline-none focus:border-ink/30"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-brand px-3 py-2.5 text-[13px] font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
              </button>
            </form>

            {mode === "in" && (
              <button
                type="button"
                onClick={forgot}
                disabled={busy || cooldownActive}
                className="mt-2 text-[12px] font-semibold text-ink-soft disabled:opacity-50"
              >
                {cooldownActive ? `Request available in ${formatCountdown(countdownSeconds)}` : "Forgot password?"}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMode(mode === "in" ? "up" : "in");
                setMessage("");
                setMessageIsError(false);
              }}
              className="mt-3 block text-[12.5px] font-semibold text-brand"
            >
              {mode === "in" ? "Need an account? Create one" : "Already have an account? Sign in"}
            </button>
          </>
        )}

        {message && (
          <p role="status" className={"mt-3 text-[12px] " + (messageIsError ? "text-red-600" : "text-brand")}>
            {message}
          </p>
        )}
      </main>
    </div>
  );
}
