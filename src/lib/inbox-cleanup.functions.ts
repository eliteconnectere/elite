import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Persist the selected profiles as an authoritative bulk-sending exclusion list. */
export const syncInboxCleanupProfiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { enabled: boolean; profileIds: string[] }) => {
    if (typeof input?.enabled !== "boolean" || !Array.isArray(input.profileIds)) {
      throw new Error("Invalid Inbox Cleanup profile selection.");
    }
    const profileIds = [...new Set(input.profileIds.map((id) => String(id)).filter(Boolean))].slice(0, 75);
    return { enabled: input.enabled, profileIds };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const selected = data.enabled ? data.profileIds : [];
    if (selected.length) {
      const { data: owned, error: ownedError } = await db.from("gmail_profiles")
        .select("id").eq("user_id", context.userId).eq("connector_id", "google_mail").in("id", selected);
      if (ownedError) throw ownedError;
      if ((owned ?? []).length !== selected.length) {
        throw new Error("One or more selected Gmail profiles do not belong to this account.");
      }
    }
    const { error: clearError } = await db.from("inbox_cleanup_profiles")
      .delete().eq("user_id", context.userId);
    if (clearError) throw clearError;
    if (selected.length) {
      const { error: insertError } = await db.from("inbox_cleanup_profiles").insert(
        selected.map((gmail_profile_id) => ({
          user_id: context.userId, gmail_profile_id, enabled: true, updated_at: new Date().toISOString(),
        })),
      );
      if (insertError) throw insertError;
    }
    return { ok: true as const, lockedProfileIds: selected };
  });
