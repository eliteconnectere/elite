import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Persist the selected profiles as an authoritative bulk-sending exclusion list. */
export const syncInboxCleanupProfiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { enabled: boolean; profileIds: string[]; schedule?: { activeDays: number[]; startHour: number; endHour: number; dailyStart: number; dailyIncrease: number; dailyMaximum: number; timezone: string } }) => {
    if (typeof input?.enabled !== "boolean" || !Array.isArray(input.profileIds)) {
      throw new Error("Invalid Inbox Cleanup profile selection.");
    }
    const profileIds = [...new Set(input.profileIds.map((id) => String(id)).filter(Boolean))].slice(0, 75);
    const schedule = input.schedule ?? { activeDays: [1,2,3,4,5], startHour: 9, endHour: 17, dailyStart: 3, dailyIncrease: 2, dailyMaximum: 25, timezone: "UTC" };
    if (!Array.isArray(schedule.activeDays) || !schedule.activeDays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) throw new Error("Invalid active days.");
    if (![schedule.startHour, schedule.endHour].every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23)) throw new Error("Invalid monitoring hours.");
    if (!Number.isInteger(schedule.dailyStart) || schedule.dailyStart < 1 || schedule.dailyStart > 25) throw new Error("Invalid daily check start.");
    if (!Number.isInteger(schedule.dailyIncrease) || schedule.dailyIncrease < 0 || schedule.dailyIncrease > 10) throw new Error("Invalid daily check increase.");
    if (!Number.isInteger(schedule.dailyMaximum) || schedule.dailyMaximum < 1 || schedule.dailyMaximum > 100) throw new Error("Invalid daily check maximum.");
    if (typeof schedule.timezone !== "string" || schedule.timezone.length > 100) throw new Error("Invalid time zone.");
    try { new Intl.DateTimeFormat("en", { timeZone: schedule.timezone }); } catch { throw new Error("Invalid time zone."); }
    return { enabled: input.enabled, profileIds, schedule };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const selected = data.profileIds;
    const { data: existing, error: existingError } = await db.from("inbox_cleanup_profiles")
      .select("gmail_profile_id")
      .eq("user_id", context.userId);
    if (existingError) throw existingError;
    const existingIds = new Set<string>((existing ?? []).map((row: { gmail_profile_id: string }) => row.gmail_profile_id));
    const now = new Date().toISOString();

    // Update only non-secret settings on existing rows. Never upsert an existing
    // row with omitted ciphertext fields: Postgres upsert can overwrite them
    // with NULL/default values and silently destroy a previously saved password.
    for (const gmail_profile_id of existingIds) {
      const { error: updateError } = await db.from("inbox_cleanup_profiles")
        .update({
          enabled: data.enabled && selected.includes(gmail_profile_id),
          active_days: data.schedule.activeDays,
          start_hour: data.schedule.startHour,
          end_hour: data.schedule.endHour,
          daily_start: data.schedule.dailyStart,
          daily_increase: data.schedule.dailyIncrease,
          daily_maximum: data.schedule.dailyMaximum,
          timezone: data.schedule.timezone,
          updated_at: now,
        })
        .eq("user_id", context.userId)
        .eq("gmail_profile_id", gmail_profile_id);
      if (updateError) throw updateError;
    }

    // Insert only genuinely new profile rows. Existing encrypted credentials
    // and their verification status are never overwritten by settings sync.
    const newIds = selected.filter((id) => !existingIds.has(id));
    if (newIds.length) {
      const { error: insertError } = await db.from("inbox_cleanup_profiles").insert(newIds.map((gmail_profile_id) => ({
        user_id: context.userId,
        gmail_profile_id,
        enabled: data.enabled,
        active_days: data.schedule.activeDays,
        start_hour: data.schedule.startHour,
        end_hour: data.schedule.endHour,
        daily_start: data.schedule.dailyStart,
        daily_increase: data.schedule.dailyIncrease,
        daily_maximum: data.schedule.dailyMaximum,
        timezone: data.schedule.timezone,
        updated_at: now,
      })));
      if (insertError) throw insertError;
    }
    return { ok: true as const, lockedProfileIds: selected };
  });


/** Store a Google App Password encrypted on the server; never return or log it. */
export const saveInboxCleanupAppPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; appPassword: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    const appPassword = String(input?.appPassword ?? "").replace(/\s+/g, "");
    if (!profileId) throw new Error("Choose a Gmail profile first.");
    if (!/^[A-Za-z0-9]{16}$/.test(appPassword)) {
      throw new Error("Enter the 16-character Google App Password. Remove spaces; it is not a 16-digit number.");
    }
    return { profileId, appPassword };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: profile, error: profileError } = await db.from("gmail_profiles")
      .select("id").eq("id", data.profileId).eq("user_id", context.userId)
      .eq("connector_id", "google_mail").maybeSingle();
    if (profileError) throw profileError;
    if (!profile) throw new Error("That Gmail profile does not belong to this account.");
    // Verify credentials against Google's live SMTP and IMAP endpoints BEFORE persisting.
    // The plaintext password remains server-side and is never logged or returned.
    const { data: gmailProfile, error: emailError } = await db.from("gmail_profiles")
      .select("account_email").eq("id", data.profileId).eq("user_id", context.userId).maybeSingle();
    if (emailError) throw emailError;
    const email = String(gmailProfile?.account_email ?? "").trim();
    if (!email) throw new Error("This Gmail profile has no account email address.");
    const { verifyGmailSmtpLogin, inspectGmailMailbox } = await import("@/worker/inboxCleanupMail");
    const markVerificationFailure = async (stage: "SMTP" | "IMAP", cause: unknown): Promise<never> => {
      const detail = cause instanceof Error ? cause.message : "Unknown verification error.";
      const safeDetail = detail.replace(/[^\\x20-\\x7E]/g, " ").slice(0, 220);
      const message = `${stage} verification failed: ${safeDetail}`;
      // Store only a safe diagnostic. The submitted App Password is never persisted on failure.
      await db.from("inbox_cleanup_profiles")
        .update({ connection_status: "error", last_checked_at: new Date().toISOString(), last_error: message, updated_at: new Date().toISOString() })
        .eq("user_id", context.userId).eq("gmail_profile_id", data.profileId);
      throw new Error(message);
    };
    try {
      await verifyGmailSmtpLogin(email, data.appPassword);
    } catch (cause) {
      await markVerificationFailure("SMTP", cause);
    }
    try {
      await inspectGmailMailbox(email, data.appPassword);
    } catch (cause) {
      await markVerificationFailure("IMAP", cause);
    }
    const { encryptConnectionKey } = await import("@/server/connectionKeyCrypto");
    const ciphertext = encryptConnectionKey(data.appPassword);
    const checkedAt = new Date().toISOString();
    // Save the verified secret independently of the profile's enabled state.
    // Disabling, deselecting, or temporarily disconnecting Inbox Cleanup must
    // never prevent credential storage or overwrite an existing secret.
    const { data: existingRow, error: existingError } = await db.from("inbox_cleanup_profiles")
      .select("gmail_profile_id")
      .eq("user_id", context.userId)
      .eq("gmail_profile_id", data.profileId)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existingRow) {
      const { error: updateError } = await db.from("inbox_cleanup_profiles")
        .update({ app_password_ciphertext: ciphertext, connection_status: "connected", last_checked_at: checkedAt, last_error: null, updated_at: checkedAt })
        .eq("user_id", context.userId).eq("gmail_profile_id", data.profileId);
      if (updateError) throw updateError;
    } else {
      const { error: insertError } = await db.from("inbox_cleanup_profiles").insert({
        user_id: context.userId,
        gmail_profile_id: data.profileId,
        enabled: false,
        active_days: [1, 2, 3, 4, 5],
        start_hour: 9,
        end_hour: 17,
        daily_start: 3,
        daily_increase: 2,
        daily_maximum: 25,
        timezone: "UTC",
        app_password_ciphertext: ciphertext,
        connection_status: "connected",
        last_checked_at: checkedAt,
        last_error: null,
        updated_at: checkedAt,
      });
      if (insertError) throw insertError;
    }
    return { ok: true as const };
  });

export const removeInboxCleanupAppPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string }) => {
    const profileId = String(input?.profileId ?? "").trim();
    if (!profileId) throw new Error("Choose a Gmail profile first.");
    return { profileId };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("inbox_cleanup_profiles")
      .update({ enabled: false, app_password_ciphertext: null, connection_status: "not_configured", last_error: null, updated_at: new Date().toISOString() })
      .eq("user_id", context.userId).eq("gmail_profile_id", data.profileId);
    if (error) throw error;
    return { ok: true as const };
  });

export const getInboxCleanupProfileStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string }) => ({ profileId: String(input?.profileId ?? "").trim() }))
  .handler(async ({ data, context }) => {
    if (!data.profileId) throw new Error("Choose a Gmail profile first.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await (supabaseAdmin as any).from("inbox_cleanup_profiles")
      .select("connection_status,last_checked_at,last_error,checks_today,checks_date")
      .eq("user_id", context.userId).eq("gmail_profile_id", data.profileId).maybeSingle();
    if (error) throw error;
    return row ? {
      connectionStatus: String(row.connection_status),
      lastCheckedAt: row.last_checked_at as string | null,
      lastError: row.last_error as string | null,
      checksToday: Number(row.checks_today ?? 0),
      checksDate: row.checks_date as string | null,
    } : null;
  });

export const getInboxCleanupSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => ({}))
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any).from("inbox_cleanup_profiles")
      .select("gmail_profile_id,enabled,active_days,start_hour,end_hour,timezone,daily_start,daily_increase,daily_maximum")
      .eq("user_id", context.userId);
    if (error) throw error;
    const first = rows?.[0];
    return {
      enabled: Boolean(rows?.some((row: { enabled: boolean }) => row.enabled)),
      profileIds: (rows ?? []).map((row: { gmail_profile_id: string }) => row.gmail_profile_id),
      activeDays: first?.active_days?.map(Number) ?? [1,2,3,4,5],
      startHour: Number(first?.start_hour ?? 9), endHour: Number(first?.end_hour ?? 17),
      dailyStart: Number(first?.daily_start ?? 3), dailyIncrease: Number(first?.daily_increase ?? 2),
      dailyMaximum: Number(first?.daily_maximum ?? 25),
    };
  });
