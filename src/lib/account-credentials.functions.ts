import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const validPin = (value: unknown): value is string => typeof value === "string" && /^\\d{6}$/.test(value);

export const listAccountGmailCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => ({}))
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: profiles, error: profileError }, { data: security, error: securityError }] = await Promise.all([
      db.from("gmail_profiles").select("id,account_email,connector_id").eq("user_id", context.userId).eq("connector_id", "google_mail").order("position", { ascending: true }),
      db.from("account_credential_reveal_security").select("pin_hash,locked_until").eq("user_id", context.userId).maybeSingle(),
    ]);
    if (profileError) throw profileError;
    if (securityError) throw securityError;
    const ids = (profiles ?? []).map((row: { id: string }) => row.id);
    let configured = new Set<string>();
    if (ids.length) {
      const { data, error } = await db.from("inbox_cleanup_profiles").select("gmail_profile_id").eq("user_id", context.userId).not("app_password_ciphertext", "is", null).in("gmail_profile_id", ids);
      if (error) throw error;
      configured = new Set((data ?? []).map((row: { gmail_profile_id: string }) => row.gmail_profile_id));
    }
    return {
      pinConfigured: Boolean(security?.pin_hash),
      lockedUntil: security?.locked_until ?? null,
      profiles: (profiles ?? []).map((row: { id: string; account_email: string }) => ({
        id: row.id,
        email: row.account_email,
        credentialType: configured.has(row.id) ? "google_app_password" as const : "oauth" as const,
      })),
    };
  });

export const setAccountCredentialRevealPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { pin: string; confirmPin: string }) => {
    if (!validPin(input?.pin) || !validPin(input?.confirmPin) || input.pin !== input.confirmPin) throw new Error("Enter and confirm the same six-digit PIN.");
    return { pin: input.pin };
  })
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashCredentialRevealPin } = await import("@/server/credentialRevealSecurity");
    const { error } = await (supabaseAdmin as any).from("account_credential_reveal_security").upsert({
      user_id: context.userId, pin_hash: hashCredentialRevealPin(data.pin), failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw error;
    return { ok: true as const };
  });

export const revealAccountGmailAppPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; pin: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    if (!profileId || !validPin(input?.pin)) throw new Error("Choose a Gmail account and enter your six-digit reveal PIN.");
    return { profileId, pin: input.pin };
  })
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: security, error: securityError } = await db.from("account_credential_reveal_security")
      .select("pin_hash,failed_attempts,locked_until").eq("user_id", context.userId).maybeSingle();
    if (securityError) throw securityError;
    if (!security?.pin_hash) throw new Error("Set your six-digit credential reveal PIN in Account Management first.");
    if (security.locked_until && new Date(security.locked_until).getTime() > Date.now()) throw new Error("Credential reveal is temporarily locked after repeated incorrect PIN attempts. Try again later.");
    const { verifyCredentialRevealPin } = await import("@/server/credentialRevealSecurity");
    if (!verifyCredentialRevealPin(data.pin, String(security.pin_hash))) {
      const attempts = Number(security.failed_attempts ?? 0) + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
      await db.from("account_credential_reveal_security").update({ failed_attempts: attempts >= 5 ? 0 : attempts, locked_until: lockedUntil, updated_at: new Date().toISOString() }).eq("user_id", context.userId);
      throw new Error(lockedUntil ? "Five incorrect attempts. Credential reveal is locked for 15 minutes." : `Incorrect PIN. ${5 - attempts} attempt(s) remaining.`);
    }
    await db.from("account_credential_reveal_security").update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }).eq("user_id", context.userId);
    const { data: row, error } = await db.from("inbox_cleanup_profiles").select("app_password_ciphertext")
      .eq("user_id", context.userId).eq("gmail_profile_id", data.profileId).not("app_password_ciphertext", "is", null).maybeSingle();
    if (error) throw error;
    if (!row?.app_password_ciphertext) throw new Error("This Gmail account has no saved Google App Password. OAuth-only connections cannot be revealed as passwords.");
    const { decryptConnectionKey } = await import("@/server/connectionKeyCrypto");
    const appPassword = decryptConnectionKey(String(row.app_password_ciphertext));
    if (!/^[A-Za-z0-9]{16}$/.test(appPassword)) throw new Error("The saved credential format is invalid. Reconnect this account in Inbox Cleanup.");
    return { appPassword };
  });
