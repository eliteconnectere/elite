import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const validPin = (value: unknown): value is string => typeof value === "string" && /^\\d{6}$/.test(value);

export const listAccountGmailCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => ({}))
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: cleanupRows, error: cleanupError }, { data: security, error: securityError }] = await Promise.all([
      db.from("inbox_cleanup_profiles").select("gmail_profile_id,app_password_ciphertext,enabled,connection_status,last_checked_at").eq("user_id", context.userId),
      db.from("account_credential_reveal_security").select("pin_hash,locked_until").eq("user_id", context.userId).maybeSingle(),
    ]);
    if (cleanupError) throw cleanupError;
    if (securityError) throw securityError;
    const ids = (cleanupRows ?? []).map((row: { gmail_profile_id: string }) => row.gmail_profile_id);
    const { data: profiles, error: profileError } = ids.length
      ? await db.from("gmail_profiles").select("id,account_email").eq("user_id", context.userId).eq("connector_id", "google_mail").in("id", ids).order("position", { ascending: true })
      : { data: [], error: null };
    if (profileError) throw profileError;
    const cleanupById = new Map((cleanupRows ?? []).map((row: { gmail_profile_id: string }) => [row.gmail_profile_id, row]));
    return {
      pinConfigured: Boolean(security?.pin_hash),
      lockedUntil: security?.locked_until ?? null,
      profiles: (profiles ?? []).map((row: { id: string; account_email: string }) => {
        const cleanup = cleanupById.get(row.id) as { app_password_ciphertext?: string | null; enabled?: boolean; connection_status?: string; last_checked_at?: string | null } | undefined;
        return {
          id: row.id,
          email: row.account_email,
          hasSavedCredential: Boolean(cleanup?.app_password_ciphertext),
          enabled: Boolean(cleanup?.enabled),
          connectionStatus: cleanup?.connection_status ?? "not_configured",
          lastCheckedAt: cleanup?.last_checked_at ?? null,
        };
      }),
    };
  });

export const setAccountCredentialRevealPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { pin: string; confirmPin: string; currentPin?: string }) => {
    if (!validPin(input?.pin) || !validPin(input?.confirmPin) || input.pin !== input.confirmPin) throw new Error("Enter and confirm the same six-digit PIN.");
    if (input.currentPin !== undefined && !validPin(input.currentPin)) throw new Error("Enter your current six-digit PIN.");
    return { pin: input.pin, currentPin: input.currentPin };
  })
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashCredentialRevealPin } = await import("@/server/credentialRevealSecurity");
    const db = supabaseAdmin as any;
    const { data: existing, error: readError } = await db.from("account_credential_reveal_security").select("pin_hash,failed_attempts,locked_until").eq("user_id", context.userId).maybeSingle();
    if (readError) throw readError;
    if (existing?.pin_hash) {
      if (existing.locked_until && new Date(existing.locked_until).getTime() > Date.now()) throw new Error("PIN changes are locked until the security cooldown ends.");
      const { verifyCredentialRevealPin } = await import("@/server/credentialRevealSecurity");
      if (data.currentPin) {
        if (!verifyCredentialRevealPin(data.currentPin, String(existing.pin_hash))) throw new Error("Your current reveal PIN is incorrect. Use Forgot reveal PIN to verify your email.");
      } else {
        const { data: authUser, error: authError } = await db.auth.admin.getUserById(context.userId);
        if (authError) throw authError;
        const verifiedAt = authUser?.user?.last_sign_in_at ? new Date(authUser.user.last_sign_in_at).getTime() : 0;
        if (!verifiedAt || Date.now() - verifiedAt > 10 * 60_000) throw new Error("Verify your account email again before resetting the reveal PIN.");
      }
    }
    const { error } = await db.from("account_credential_reveal_security").upsert({
      user_id: context.userId, pin_hash: hashCredentialRevealPin(data.pin), failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw error;
    return { ok: true as const };
  });

export const revealAccountGmailAppPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; pin: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    if (!profileId || !validPin(input?.pin)) throw new Error("Choose an Inbox Cleanup Gmail account and enter your six-digit reveal PIN.");
    return { profileId, pin: input.pin };
  })
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: security, error: securityError } = await db.from("account_credential_reveal_security")
      .select("pin_hash,failed_attempts,locked_until").eq("user_id", context.userId).maybeSingle();
    if (securityError) throw securityError;
    if (!security?.pin_hash) throw new Error("Set your six-digit credential reveal PIN first.");
    if (security.locked_until && new Date(security.locked_until).getTime() > Date.now()) throw new Error("Credential reveal is temporarily locked after repeated incorrect PIN attempts. Try again later.");
    const { verifyCredentialRevealPin } = await import("@/server/credentialRevealSecurity");
    if (!verifyCredentialRevealPin(data.pin, String(security.pin_hash))) {
      const attempts = Number(security.failed_attempts ?? 0) + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 10 * 60_000).toISOString() : null;
      await db.from("account_credential_reveal_security").update({ failed_attempts: attempts >= 5 ? 0 : attempts, locked_until: lockedUntil, updated_at: new Date().toISOString() }).eq("user_id", context.userId);
      throw new Error(lockedUntil ? "Five incorrect attempts. Credential reveal is locked for 10 minutes." : `Incorrect PIN. ${5 - attempts} attempt(s) remaining.`);
    }
    await db.from("account_credential_reveal_security").update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }).eq("user_id", context.userId);
    const { data: row, error } = await db.from("inbox_cleanup_profiles").select("app_password_ciphertext")
      .eq("user_id", context.userId).eq("gmail_profile_id", data.profileId).not("app_password_ciphertext", "is", null).maybeSingle();
    if (error) throw error;
    if (!row?.app_password_ciphertext) throw new Error("No saved App Password exists for this Inbox Cleanup account. Re-enter and verify it in Inbox Cleanup to store it.");
    const { decryptConnectionKey } = await import("@/server/connectionKeyCrypto");
    const appPassword = decryptConnectionKey(String(row.app_password_ciphertext));
    if (!/^[A-Za-z0-9]{16}$/.test(appPassword)) throw new Error("The saved credential could not be decrypted with the current server key. Re-enter and verify this account's App Password in Inbox Cleanup.");
    return { appPassword };
  });
