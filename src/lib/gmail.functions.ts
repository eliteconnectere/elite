import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { rawEmail, rawGroupEmail, parseGoogleQuotaError, readGmailProjectQuotaStatus, type GmailProjectQuotaStatus } from "@/lib/gmailMessage";

export type { GmailProjectQuotaStatus };

const CONNECTOR_ID = "google_mail";

export type GmailProfile = {
  id: string;
  email: string;
  slot: number;
  used: number;
  limit: number;
  exhausted: boolean;
  exhaustedUntil: string | null;
};

export const prepareGmailConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<
    | { locked: true; reason: "trial_expired" | "profile_limit" | "daily_connect"; limit: number }
    | { locked: false; attempt: string; authorizeUrl: string }
  > => {
    // Public launch access: do not block Gmail connections on plan, trial,
    // daily-connect, team-seat, or subscription profile-count restrictions.
    // OAuth consent, account ownership, token security and Google's own limits
    // continue to apply.
    const request = getRequest();
    const url = new URL(request.url);
    // Gmail OAuth must always return to Elite Connectere's own deployed property.
    // Do not derive this from the incoming Host header: users may open the app
    // through an old/aliased Elite Connectere property that does not serve this
    // project's callback route.
    const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
    const configuredPublicUrl = process.env['VITE_SITE_URL']?.trim();
    const origin = sandboxHost
      ? `https://${sandboxHost}`
      : url.hostname === "localhost"
        ? url.origin
        : configuredPublicUrl
          ? new URL(configuredPublicUrl).origin
          : "https://eliteconnectere.site";
    const redirectUri = `${origin}/api/public/gmail/callback`;

    const { googleClientId } = await import("@/server/google.server");
    const { googleAuthorizeUrl } = await import("@/server/gmailConnect.server");
    const attempt = crypto.randomUUID();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("gmail_connect_attempts" as never)
      .insert({ id: attempt, user_id: context.userId, redirect_uri: redirectUri } as never);
    if (error) throw error;
    return {
      locked: false as const,
      attempt,
      authorizeUrl: googleAuthorizeUrl(googleClientId(), redirectUri, attempt),
    };
  });

type GmailConnectAttemptStatus =
  | "pending"
  | "connected"
  | "no_send_scope"
  | "no_identity"
  | "limit_reached"
  | "suspended"
  | "banned"
  | "declined"
  | "no_offline"
  | "error"
  | "expired"
  | "cancelled"
  | "missing"
  | (string & {});

export const getGmailConnectAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { attempt: string }) => ({ attempt: String(input?.attempt ?? "") }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ATTEMPT_TTL_MS } = await import("@/server/gmailConnect.server");
    const { data: row } = await supabaseAdmin
      .from("gmail_connect_attempts" as never)
      .select("status, email, message, created_at")
      .eq("id", data.attempt)
      .eq("user_id", context.userId)
      .maybeSingle();
    const r = row as
      | { status: GmailConnectAttemptStatus; email: string | null; message: string | null; created_at: string }
      | null;
    if (!r) return { status: "missing", email: null, message: null };
    if (r.status === "pending" && Date.now() - new Date(r.created_at).getTime() > ATTEMPT_TTL_MS) {
      await supabaseAdmin
        .from("gmail_connect_attempts" as never)
        .update({ status: "expired" } as never)
        .eq("id", data.attempt)
        .eq("status", "pending");
      return { status: "expired", email: null, message: null };
    }
    // Preserve the server's exact penalty/suspension message for the client UI.
    return { status: r.status, email: r.email, message: r.message };
  });

export const cancelGmailConnectAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { attempt: string }) => ({ attempt: String(input?.attempt ?? "") }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("gmail_connect_attempts" as never)
      .update({ status: "cancelled", completed_at: new Date().toISOString() } as never)
      .eq("id", data.attempt)
      .eq("user_id", context.userId)
      .eq("status", "pending");
    return { ok: true as const };
  });

export const testGmailProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string }) => {
    if (!input?.profileId) throw new Error("A profile is required.");
    return { profileId: input.profileId };
  })
  .handler(async ({ data, context }) => {
    const { getProfileRow, decryptKey } = await import("@/server/gmailProfiles.server");
    const google = await import("@/server/google.server");
    const row = await getProfileRow(context.userId, CONNECTOR_ID, data.profileId);
    if (!row) return { ok: false as const, reason: "missing" as const };
    try {
      const { token } = await google.accessTokenFor(decryptKey(row));
      const res = await google.gmailSend(
        token,
        rawEmail(
          row.account_email,
          "Elite Connectere test email",
          "This Gmail profile is connected and can send from Elite Connectere.",
        ),
      );
      if (res.status === 401 || res.status === 403) return { ok: false as const, reason: "reconnect" as const };
      if (!res.ok) return { ok: false as const, reason: "error" as const };
      return { ok: true as const, reason: "sent" as const, email: row.account_email };
    } catch (e) {
      if (e instanceof google.GoogleReconnect) return { ok: false as const, reason: "reconnect" as const };
      console.error("Test send failed", e);
      return { ok: false as const, reason: "error" as const };
    }
  });

export const listGmailProfiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ profiles: GmailProfile[] }> => {
    const { listProfileViews } = await import("@/server/gmailProfiles.server");
    return { profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
  });

export const disconnectGmailProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string }) => {
    if (!input?.profileId) throw new Error("A profile is required.");
    return { profileId: input.profileId };
  })
  .handler(async ({ data, context }): Promise<{ profiles: GmailProfile[] }> => {
    const { getProfileRow, deleteProfile, decryptKey, listProfileViews } = await import(
      "@/server/gmailProfiles.server"
    );
    const row = await getProfileRow(context.userId, CONNECTOR_ID, data.profileId);
    if (row) {
      try {
        const { revoke } = await import("@/server/google.server");
        await revoke(decryptKey(row));
      } catch (error) {
        console.error(error);
      }
      await deleteProfile(context.userId, CONNECTOR_ID, data.profileId);
    }
    return { profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
  });


export const getGmailProjectQuotaStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return readGmailProjectQuotaStatus(supabaseAdmin as any);
  });

export type SendResult =
  | {
      ok: true;
      profileId: string;
      email: string;
      rotated: boolean;
      profiles: GmailProfile[];
    }
  | {
      ok: false;
      reason: "no_profiles" | "all_exhausted" | "reconnect" | "error" | "allowance_exhausted" | "trial_expired" | "already_sent" | "project_daily_quota" | "project_rate_limited" | "user_rate_limited";
      profileId?: string | undefined;
      message?: string | undefined;
      retryAfterMs?: number | undefined;
      profiles: GmailProfile[];
    };

/** Exact-delivery history preflight, scoped to the authenticated account. */
export const findPreviouslyDeliveredMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidates: Array<{ recipientEmail: string; subject: string; bodyHash: string }> }) => {
    if (!Array.isArray(input?.candidates) || input.candidates.length > 5000) throw new Error("Preflight accepts up to 5,000 fingerprints.");
    const candidates = input.candidates.map((c) => {
      const recipientEmail = String(c?.recipientEmail ?? "").trim().toLowerCase();
      const subject = String(c?.subject ?? "").slice(0, 500);
      const bodyHash = String(c?.bodyHash ?? "").toLowerCase();
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(recipientEmail) || !/^[a-f0-9]{64}$/.test(bodyHash)) throw new Error("Invalid delivery fingerprint.");
      return { recipientEmail, subject, bodyHash };
    });
    return { candidates };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const requested = new Set(data.candidates.map((c) => JSON.stringify([c.recipientEmail, c.subject, c.bodyHash])));
    const emails = [...new Set(data.candidates.map((c) => c.recipientEmail))];
    const matchedKeys = new Set<string>();
    for (let i = 0; i < emails.length; i += 100) {
      const batch = emails.slice(i, i + 100);
      for (let offset = 0; ; offset += 1000) {
        const { data: rows, error } = await supabaseAdmin.from("campaign_delivery_history")
          .select("recipient_email, subject, body_hash").eq("user_id", context.userId)
          .in("recipient_email", batch).range(offset, offset + 999);
        if (error) throw new Error("Could not check saved campaign delivery history.");
        for (const row of rows ?? []) {
          const key = JSON.stringify([String(row.recipient_email ?? "").trim().toLowerCase(), String(row.subject ?? ""), String(row.body_hash ?? "").toLowerCase()]);
          if (requested.has(key)) matchedKeys.add(key);
        }
        if (!rows || rows.length < 1000) break;
      }
    }
    return { matchedKeys: [...matchedKeys] };
  });


/** Sends one real Gmail CC/BCC message per selected profile allocation. */
export const sendGmailGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { campaignId: string; recipients: string[]; subject?: string; body: string; visibility?: "bcc" | "cc"; permanentSendProtection?: boolean; paceSeconds?: number }) => {
    if (!input?.campaignId || !Array.isArray(input.recipients) || input.recipients.length < 1 || input.recipients.length > 500)
      throw new Error("A group send must contain between 1 and 500 recipients.");
    const recipients = [...new Set(input.recipients.map((value) => String(value ?? "").trim().toLowerCase()))];
    if (recipients.length !== input.recipients.length || recipients.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
      throw new Error("Group recipients must be valid, unique email addresses.");
    return { campaignId: input.campaignId, recipients, subject: String(input.subject ?? "").slice(0, 500),
      body: String(input.body ?? "").slice(0, 20000), visibility: input.visibility === "cc" ? "cc" as const : "bcc" as const, permanentSendProtection: input.permanentSendProtection === true,
      paceSeconds: Math.max(3, Math.min(8, Math.floor(Number(input.paceSeconds ?? 3)))) };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: campaign, error: campaignError } = await db.from("workspace_campaigns").select("id,subject,body")
      .eq("id", data.campaignId).eq("user_id", context.userId).maybeSingle();
    if (campaignError || !campaign) throw new Error("The shared campaign could not be verified.");
    // The campaign row proves ownership and anchors the shared recipient ledger.
    // A prepared campaign may contain multiple Elite Engine variants; each
    // request sends one exact-content group. Validate every group's content
    // independently below rather than requiring it to equal the first template.
    const { scanCampaignContent } = await import("@/lib/contentSafety");
    const risk = scanCampaignContent(data.subject, data.body);
    if (risk.blocked) throw new Error("Rex stopped this group message before delivery: " + risk.reasons.join("; "));
    let requestedRecipients = [...data.recipients];
    const previouslyDelivered: string[] = [];
    const bodyHash = (await import("node:crypto")).createHash("sha256").update(data.body).digest("hex").slice(0, 64);
    if (data.permanentSendProtection && requestedRecipients.length) {
      const { data: priorRows, error: priorError } = await db.from("campaign_delivery_history")
        .select("recipient_email").eq("user_id", context.userId).eq("subject", data.subject)
        .eq("body_hash", bodyHash).in("recipient_email", requestedRecipients);
      if (priorError) throw new Error("Could not verify duplicate protection. No group message was sent.");
      const prior = new Set<string>((priorRows ?? []).map((row: { recipient_email: string }) => String(row.recipient_email).trim().toLowerCase()));
      for (const email of prior) previouslyDelivered.push(email);
      if (prior.size) {
        // A historical match is a duplicate skip, NOT a delivery in this campaign.
        // Keep sent_at and Gmail message/profile fields untouched: this campaign did not send it.
        const { error: skipError } = await db.from("workspace_campaign_recipients")
          .update({ status: "skipped", last_error: "Skipped: this exact recipient/subject/content was already delivered previously.", claim_token: null, claim_expires_at: null })
          .eq("campaign_id", data.campaignId).in("normalized_email", [...prior]).eq("status", "pending");
        if (skipError) throw new Error("Could not record duplicate recipients as skipped.");
        requestedRecipients = requestedRecipients.filter((email) => !prior.has(email));
      }
    }
    if (!requestedRecipients.length) {
      await db.rpc("refresh_workspace_campaign_counts", { p_campaign_id: data.campaignId });
      return { ok: true as const, sent: 0, sentEmails: [] as string[], reconciledEmails: previouslyDelivered, skipped: previouslyDelivered.length, pending: 0, uncertain: 0, profiles: [] as GmailProfile[] };
    }
    const { data: claims, error: claimError } = await db.rpc("claim_workspace_campaign_recipient_batch", {
      p_campaign_id: data.campaignId, p_recipient_emails: requestedRecipients, p_lease_seconds: 300,
    });
    if (claimError) throw claimError;
    const claimed = (claims ?? []) as Array<{ id: string; recipient_email: string; normalized_email: string; claim_token: string }>;
    if (!claimed.length) {
      const { data: existingRows, error: existingError } = await db.from("workspace_campaign_recipients")
        .select("normalized_email,status,claim_expires_at").eq("campaign_id", data.campaignId).in("normalized_email", data.recipients);
      if (existingError) throw existingError;
      const states = existingRows ?? [];
      const sentEmails = states.filter((row: any) => row.status === "sent").map((row: any) => String(row.normalized_email).toLowerCase());
      const uncertainCount = states.filter((row: any) => row.status === "uncertain").length;
      const pendingStates = states.filter((row: any) => row.status === "pending" || row.status === "sending");
      const pendingCount = pendingStates.length;
      const now = Date.now();
      const claimRetryAt = pendingStates
        .map((row: any) => row.claim_expires_at ? new Date(row.claim_expires_at).getTime() : 0)
        .filter((time: number) => Number.isFinite(time) && time > now)
        .sort((a: number, b: number) => a - b)[0] ?? null;
      return {
        ok: true as const, sent: 0, sentEmails: [] as string[],
        reconciledEmails: [...new Set([...previouslyDelivered, ...sentEmails])],
        skipped: requestedRecipients.length - pendingCount - uncertainCount + previouslyDelivered.length,
        pending: pendingCount, uncertain: uncertainCount,
        stopReason: pendingCount ? "recipients_claimed_or_waiting" : null,
        retryAt: claimRetryAt ? new Date(claimRetryAt).toISOString() : null,
        profiles: [] as GmailProfile[],
      };
    }
    const apiRequestStartedIds = new Set<string>();
    const activeRequestReservations: Array<{ profileReservationId: string; accountReservationId: string | null; recipientCount: number; recipientIds: string[] }> = [];
    const clearActiveRequestReservation = (profileReservationId: string) => {
      const index = activeRequestReservations.findIndex((item) => item.profileReservationId === profileReservationId);
      if (index >= 0) activeRequestReservations.splice(index, 1);
    };
    try {
    const { ensureBilling, entitlementsFor, reserveSendAllowance, commitSendAllowance, releaseSendAllowance } = await import("@/server/billing.server");
    const masterEmail = (context.claims as { email?: string } | undefined)?.email;
    const billingRow = await ensureBilling(context.userId);
    const ent = await entitlementsFor(billingRow, masterEmail);
    if (!ent.premium && !ent.trialActive && !ent.communityPromo) {
      await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null }).in("id", claimed.map((row) => row.id));
      throw new Error("Your sending access has expired.");
    }

    const { listProfileRows, listProfileViews, batchEnsureIdentityUsage, usageOf, decryptKey,
      reserveSendCapacity, commitSendCapacity, releaseSendCapacity, markIdentityCooling } =
      await import("@/server/gmailProfiles.server");
    const rows = await listProfileRows(context.userId, CONNECTOR_ID);
    const usage = await batchEnsureIdentityUsage(rows.map((row) => row.email_key));
    const google = await import("@/server/google.server");
    let sent = 0, uncertain = 0;
    const sentEmails: string[] = [];
    let remaining = [...claimed];
    let successfulMessages = 0;
    let lastMessageStartedAt: number | null = null;
    let stopReason: string | null = null;
    let stopMessage: string | null = null;
    const commitGroupAccountUsage = async (reservationId: string | null, recipientCount: number) => {
      if (reservationId) {
        await commitSendAllowance(reservationId, "group");
      } else {
        const { logSend } = await import("@/server/billing.server");
        await logSend(context.userId, "group", recipientCount);
      }
    };
    for (const profile of rows) {
      if (!remaining.length) break;
      const identity = usage.get(profile.email_key);
      if (!identity) continue;
      const profileUsage = usageOf(identity);
      if (profileUsage.exhausted) continue;
      const available = Math.max(0, identity.daily_limit - profileUsage.used);
      // Gmail counts To, Cc and Bcc together. BCC uses the sending mailbox in
      // To, so allow at most 499 additional audience addresses unless that
      // mailbox is itself one of the 500 claimed audience recipients.
      const candidateBatch = remaining.slice(0, 500);
      const senderIsInAudience = candidateBatch.some((row) => row.normalized_email.trim().toLowerCase() === profile.account_email.trim().toLowerCase());
      const perMessageRecipientCap = data.visibility === "bcc" && !senderIsInAudience ? 499 : 500;
      const count = Math.min(remaining.length, available, perMessageRecipientCap);
      if (!count) continue;
      const allocation = remaining.slice(0, count);
      // Pace between actual Gmail API messages, not between individual BCC/CC recipients.
      if (successfulMessages > 0) await new Promise((resolve) => setTimeout(resolve, data.paceSeconds * 1000));
      let accountReservation: Awaited<ReturnType<typeof reserveSendAllowance>>;
      try {
        accountReservation = await reserveSendAllowance(context.userId, masterEmail, allocation.length, ent, billingRow);
      } catch (error) {
        // No Gmail request has started: release the entire unprocessed claim set safely.
        await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null })
          .in("id", remaining.map((row) => row.id));
        throw error;
      }
      if (!accountReservation.reserved) {
        stopReason = "account_allowance_exhausted";
        await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null }).in("id", allocation.map((row) => row.id));
        break;
      }
      let reservation: Awaited<ReturnType<typeof reserveSendCapacity>>;
      try {
        reservation = await reserveSendCapacity(profile.email_key, allocation.length);
      } catch (error) {
        if (accountReservation.reservationId) {
          try { await releaseSendAllowance(accountReservation.reservationId); } catch (releaseError) { console.error("Could not release group allowance after profile reservation error", releaseError); }
        }
        await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null })
          .in("id", remaining.map((row) => row.id));
        throw error;
      }
      if (!reservation.reserved) {
        if (accountReservation.reservationId) await releaseSendAllowance(accountReservation.reservationId);
        stopReason = stopReason ?? "profile_capacity_temporarily_reserved";
        continue;
      }
      let token: string;
      try {
        token = (await google.accessTokenFor(decryptKey(profile))).token;
      } catch (error) {
        for (const row of allocation) apiRequestStartedIds.delete(row.id);
        await releaseSendCapacity(reservation.reservationId);
        if (accountReservation.reservationId) await releaseSendAllowance(accountReservation.reservationId);
        if (error instanceof google.GoogleReconnect) continue;
        console.error("Group sender token acquisition failed", error);
        continue;
      }
      let response: Response;
      try {
        for (const row of allocation) apiRequestStartedIds.add(row.id);
        activeRequestReservations.push({
          profileReservationId: reservation.reservationId,
          accountReservationId: accountReservation.reservationId,
          recipientCount: allocation.length,
          recipientIds: allocation.map((row) => row.id),
        });
        lastMessageStartedAt = Date.now();
        response = await google.gmailSend(token, rawGroupEmail(allocation.map((row) => row.normalized_email), data.visibility, data.subject, data.body, profile.account_email));
      } catch (error) {
        try { await commitSendCapacity(reservation.reservationId); } catch (e) { console.error("Uncertain group reservation commit failed", e); }
        try { await commitGroupAccountUsage(accountReservation.reservationId, allocation.length); }
        catch (e) { console.error("Uncertain group account allowance commit failed", e); }
        await db.from("workspace_campaign_recipients").update({
          status: "uncertain", last_error: error instanceof Error ? error.message : String(error),
          claim_token: null, claim_expires_at: null,
        }).in("id", allocation.map((row) => row.id));
        uncertain += allocation.length;
        clearActiveRequestReservation(reservation.reservationId);
        remaining = remaining.slice(count);
        break;
      }
      if (!response.ok) {
        const text = await response.text();
        // A server-side 5xx can happen after Gmail has accepted the message.
        // Treat it as uncertain and never retry these recipients through another profile.
        if (response.status >= 500) {
          try { await commitSendCapacity(reservation.reservationId); } catch (e) { console.error("Uncertain 5xx group profile usage commit failed", e); }
          try { await commitGroupAccountUsage(accountReservation.reservationId, allocation.length); }
          catch (e) { console.error("Uncertain 5xx group account usage commit failed", e); }
          await db.from("workspace_campaign_recipients").update({
            status: "uncertain", last_error: `Gmail returned HTTP ${response.status}; acceptance could not be ruled out. Manual reconciliation is required.`,
            claim_token: null, claim_expires_at: null,
          }).in("id", allocation.map((row) => row.id));
          uncertain += allocation.length;
          clearActiveRequestReservation(reservation.reservationId);
          remaining = remaining.slice(count);
          break;
        }
        await releaseSendCapacity(reservation.reservationId);
        clearActiveRequestReservation(reservation.reservationId);
        for (const row of allocation) apiRequestStartedIds.delete(row.id);
        if (accountReservation.reservationId) await releaseSendAllowance(accountReservation.reservationId);
        let profileQuotaRejected = false;
        if (response.status === 403 || response.status === 429) {
          let payload: unknown = {}; try { payload = JSON.parse(text); } catch {}
          const quota = parseGoogleQuotaError(response.status, payload, response.headers.get("Retry-After"));
          if (quota.classification === "identity_daily" || quota.classification === "user_rate") {
            await markIdentityCooling(profile.email_key, Math.ceil(quota.retryAfterMs / 1000));
            profileQuotaRejected = true;
          } else if (quota.classification === "project_daily") {
            await db.rpc("set_gmail_project_quota_state", { p_status: "daily_limit", p_reason: "Google Gmail API daily project quota reached.", p_resume_at: null });
            await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null }).in("id", remaining.map((row) => row.id));
            remaining = [];
            break;
          } else if (quota.classification === "project_rate") {
            await db.rpc("set_gmail_project_quota_state", { p_status: "project_rate_limit", p_reason: "Google Gmail API project rate limit reached.", p_resume_at: new Date(Date.now() + quota.retryAfterMs).toISOString() });
            await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null }).in("id", remaining.map((row) => row.id));
            remaining = [];
            break;
          }
        }
        console.warn("Gmail group send rejected", response.status, text.slice(0, 500));
        // A mailbox-specific quota/rate rejection cools only this Gmail identity.
        // Continue rotation to the next connected profile instead of stopping the
        // whole Multi-Recipient campaign on the first exhausted mailbox.
        if (profileQuotaRejected) continue;
        // A malformed request (for example Gmail rejecting the To header) is not
        // a capacity cooldown. Stop immediately instead of trying every profile
        // and returning a misleading retryAt based on unrelated profile state.
        if (response.status >= 400 && response.status < 500) {
          let rejection = "Gmail rejected the group message (HTTP " + response.status + ").";
          try {
            const parsed = JSON.parse(text);
            const message = parsed?.error?.message;
            if (typeof message === "string" && message.trim()) rejection += " " + message.trim();
          } catch {}
          stopReason = "gmail_request_rejected";
          stopMessage = rejection;
          break;
        }
        continue;
      }
      const payload = await response.json().catch(() => ({}));
      const ids = allocation.map((row) => row.id);
      const { error: sentError } = await db.from("workspace_campaign_recipients").update({
        status: "sent", sent_at: new Date().toISOString(), gmail_profile_email: profile.account_email,
        gmail_message_id: typeof payload?.id === "string" ? payload.id : null,
        claim_token: null, claim_expires_at: null, last_error: null,
      }).in("id", ids);
      if (sentError) {
        // Gmail confirmed delivery but the ledger write failed. Hold these rows as uncertain;
        // never make a confirmed external send retryable.
        await db.from("workspace_campaign_recipients").update({
          status: "uncertain", last_error: "Gmail confirmed the group message, but the delivery ledger update failed and needs reconciliation.",
          claim_token: null, claim_expires_at: null,
        }).in("id", ids);
        try { await commitSendCapacity(reservation.reservationId); } catch (e) { console.error("Could not commit confirmed group send capacity", e); }
        try { await commitGroupAccountUsage(accountReservation.reservationId, allocation.length); }
        catch (e) { console.error("Could not commit confirmed group account allowance", e); }
        clearActiveRequestReservation(reservation.reservationId);
        throw sentError;
      }
      for (const row of allocation) apiRequestStartedIds.delete(row.id);
      await commitSendCapacity(reservation.reservationId);
      if (data.permanentSendProtection) {
        const historyRows = allocation.map((row) => ({ user_id: context.userId, recipient_email: row.normalized_email,
          subject: data.subject, body_hash: bodyHash, gmail_profile_email: profile.account_email, sent_at: new Date().toISOString() }));
        const { error: historyError } = await db.from("campaign_delivery_history").insert(historyRows);
        if (historyError && historyError.code !== "23505") console.error("Confirmed group delivery could not be copied to duplicate-protection history", historyError);
      }
      await commitGroupAccountUsage(accountReservation.reservationId, allocation.length);
      clearActiveRequestReservation(reservation.reservationId);
      sent += allocation.length;
      successfulMessages += 1;
      sentEmails.push(...allocation.map((row) => row.normalized_email));
      remaining = remaining.slice(count);
    }
    if (remaining.length) {
      await db.from("workspace_campaign_recipients").update({ status: "pending", claim_token: null, claim_expires_at: null })
        .in("id", remaining.map((row) => row.id));
    }
    await db.rpc("refresh_workspace_campaign_counts", { p_campaign_id: data.campaignId });
    const profiles = await listProfileViews(context.userId, CONNECTOR_ID);
    const now = Date.now();
    const retryAt = profiles
      .map((profile) => profile.exhaustedUntil ? new Date(profile.exhaustedUntil).getTime() : 0)
      .filter((time) => Number.isFinite(time) && time > now)
      .sort((a, b) => a - b)[0] ?? null;
    if (remaining.length && !stopReason) {
      stopReason = rows.length === 0
        ? "no_gmail_profiles_connected"
        : profiles.length && profiles.every((profile) => profile.exhausted)
          ? "all_gmail_profiles_at_daily_limit"
          : "no_profile_capacity_available";
    }
    return {
      ok: true as const, sent, sentEmails, reconciledEmails: previouslyDelivered,
      skipped: data.recipients.length - requestedRecipients.length,
      pending: remaining.length, uncertain, stopReason, stopMessage,
      lastMessageStartedAt,
      retryAt: retryAt ? new Date(retryAt).toISOString() : null,
      profiles,
    };
    } catch (error) {
      // Never strand claimed rows in "sending". Anything whose Gmail request started
      // is held as uncertain; commit its reservations so quota is not accidentally reset.
      const { commitSendCapacity } = await import("@/server/gmailProfiles.server");
      const { commitSendAllowance, logSend } = await import("@/server/billing.server");
      for (const active of activeRequestReservations) {
        try { await commitSendCapacity(active.profileReservationId); }
        catch (settleError) { console.error("Could not commit profile usage for uncertain group request", settleError); }
        try {
          if (active.accountReservationId) await commitSendAllowance(active.accountReservationId, "group");
          else await logSend(context.userId, "group", active.recipientCount);
        } catch (settleError) { console.error("Could not commit account usage for uncertain group request", settleError); }
      }
      try {
        const uncertainIds = [...apiRequestStartedIds];
        if (uncertainIds.length) {
          await db.from("workspace_campaign_recipients").update({
            status: "uncertain", last_error: "The group send stopped after a Gmail request began; delivery needs reconciliation.",
            claim_token: null, claim_expires_at: null,
          }).in("id", uncertainIds).eq("status", "sending");
        }
        await db.from("workspace_campaign_recipients").update({
          status: "pending", claim_token: null, claim_expires_at: null,
        }).in("id", claimed.map((row) => row.id)).eq("status", "sending");
        await db.rpc("refresh_workspace_campaign_counts", { p_campaign_id: data.campaignId });
      } catch (cleanupError) {
        console.error("Could not safely settle all claimed group recipients after an error", cleanupError);
      }
      throw error;
    }
  });

export const sendGmailMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { to: string; subject?: string; body: string; profileId?: string | null; permanentSendProtection?: boolean; preferredProfileId?: string | null; workspaceCampaignId?: string | null }) => {
      if (!input || typeof input.to !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.to)) {
        throw new Error("A valid recipient address is required.");
      }
      return {
        to: input.to,
        subject: String(input.subject ?? "").slice(0, 500),
        body: String(input.body ?? "").slice(0, 20000),
        profileId: input.profileId ?? null,
        permanentSendProtection: input.permanentSendProtection === true,
        preferredProfileId: input.preferredProfileId ?? input.profileId ?? null,
        workspaceCampaignId: input.workspaceCampaignId ?? null,
      };
    },
  )
  .handler(async ({ data, context }): Promise<SendResult> => {
    let failureStage = "initializing";
    try {
    failureStage = "loading_server_dependencies";
    const { createHash } = await import("node:crypto");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const recipientEmail = data.to.trim().toLowerCase();
    let workspaceClaim: { id: string; claim_token: string } | null = null;
    if (data.workspaceCampaignId) {
      failureStage = "verifying_campaign_and_claiming_recipient";
      const { data: ownedCampaign, error: ownerError } = await (supabaseAdmin as any)
        .from("workspace_campaigns").select("id").eq("id", data.workspaceCampaignId)
        .eq("user_id", context.userId).maybeSingle();
      if (ownerError || !ownedCampaign) return { ok: false, reason: "error", message: "The shared campaign could not be verified. No email was sent.", profiles: [] };
      const { data: claimedRows, error: ledgerClaimError } = await (supabaseAdmin as any)
        .rpc("claim_workspace_campaign_recipient", {
          p_campaign_id: data.workspaceCampaignId, p_recipient_email: recipientEmail, p_lease_seconds: 240,
        });
      if (ledgerClaimError) throw ledgerClaimError;
      const claimed = (claimedRows ?? [])[0];
      if (!claimed) {
        const { data: state } = await (supabaseAdmin as any).from("workspace_campaign_recipients")
          .select("status").eq("campaign_id", data.workspaceCampaignId).eq("normalized_email", recipientEmail).maybeSingle();
        return { ok: false, reason: state?.["status"] === "sent" ? "already_sent" : "error",
          message: state?.["status"] === "sent" ? "This recipient is already confirmed in the shared campaign and was skipped." : "This recipient is not currently claimable in the shared campaign. No email was sent.", profiles: [] };
      }
      workspaceClaim = { id: claimed.id, claim_token: claimed.claim_token };
    }
    const settleWorkspaceClaim = async (status: "pending" | "sent" | "skipped" | "uncertain", details: Record<string, unknown> = {}) => {
      if (!workspaceClaim || !data.workspaceCampaignId) return;
      const { error } = await (supabaseAdmin as any).from("workspace_campaign_recipients")
        .update({ status,
          ...(status === "sent" ? { sent_at: new Date().toISOString(), gmail_profile_email: details['gmail_profile_email'] ?? null, gmail_message_id: details['gmail_message_id'] ?? null } : {}),
          ...(status === "uncertain" ? { last_error: String(details['last_error'] ?? "Gmail response was not received; delivery requires reconciliation.") } : {}),
          claim_token: null, claim_expires_at: null, updated_at: new Date().toISOString() })
        .eq("id", workspaceClaim.id).eq("claim_token", workspaceClaim.claim_token);
      if (error) throw error;
      await (supabaseAdmin as any).rpc("refresh_workspace_campaign_counts", { p_campaign_id: data.workspaceCampaignId });
    };
    failureStage = "checking_message_safety";
    // Load trusted, account-owned Rex preferences on the server; never trust client toggles.
    const { data: rexRow } = await (supabaseAdmin as any).from("rex_settings").select("config").eq("user_id", context.userId).maybeSingle();
    const rexConfig = (rexRow?.config ?? {}) as any;
    if (rexConfig.preSendReview !== false && rexConfig.warnOnRisk !== false) {
      const { scanCampaignContent } = await import("@/lib/contentSafety");
      const risk = scanCampaignContent(data.subject, data.body);
      if (risk.blocked) {
        await settleWorkspaceClaim("pending");
        const detail = risk.reasons.join("; ");
        await (supabaseAdmin as any).from("rex_events").insert({
          user_id: context.userId, kind: "pre_send_risk", severity: "high",
          title: "Rex flagged a campaign message before sending",
          detail: `The message was stopped before delivery. ${detail}`,
        });
        return {
          ok: false, reason: "error",
          message: `Rex stopped this message before sending: ${detail}. Edit the content and try again.`,
          profiles: [],
        };
      }
    }
    failureStage = "checking_duplicate_protection";
    // Permanent Send Protection is available to all plans — no plan gate.
    const bodyHash = createHash("sha256").update(data.body).digest("hex").slice(0, 64);
    const dedupeKey = `${context.userId}:${recipientEmail}:${data.subject}:${bodyHash}`;
    if (data.permanentSendProtection) {
      const { data: prior, error: priorError } = await supabaseAdmin.from("campaign_delivery_history")
        .select("id").eq("user_id", context.userId).eq("recipient_email", recipientEmail)
        .eq("subject", data.subject).eq("body_hash", bodyHash).limit(1);
      if (priorError) {
        await settleWorkspaceClaim("pending");
        return { ok: false, reason: "error", message: "Could not verify duplicate protection. No message was sent.", profiles: [] };
      }
      if (prior?.length) {
        await settleWorkspaceClaim("skipped");
        return { ok: false, reason: "already_sent", message: "This exact message was already delivered to this recipient. Skipped safely.", profiles: [] };
      }
    }
    const { data: claim, error: claimError } = data.permanentSendProtection
      ? await supabaseAdmin
          .from("campaign_delivery_history")
          .insert({ user_id: context.userId, recipient_email: recipientEmail, subject: data.subject, body_hash: bodyHash })
          .select("id")
          .single()
      : { data: null, error: null };
    if (claimError?.code === "23505") {
      await settleWorkspaceClaim("skipped");
      return {
        ok: false,
        reason: "already_sent",
        message: "This exact message was already sent to this recipient. Skipped safely.",
        profiles: [],
      };
    }
    if (data.permanentSendProtection && (claimError || !claim)) {
      await settleWorkspaceClaim("pending");
      throw claimError ?? new Error(`Could not create send claim ${dedupeKey}.`);
    }

    const {
      listProfileRows,
      listProfileViews,
      batchEnsureIdentityUsage,
      normaliseEmail,
      usageOf,
      decryptKey,
      reserveSendCapacity,
      commitSendCapacity,
      markIdentityCooling,
    } = await import("@/server/gmailProfiles.server");

    let capacityReservationId: string | null = null;
    let allowanceReservationId: string | null = null;
    const releaseClaim = async () => {
      if (capacityReservationId) {
        const { releaseSendCapacity } = await import("@/server/gmailProfiles.server");
        await releaseSendCapacity(capacityReservationId);
        capacityReservationId = null;
      }
      if (allowanceReservationId) {
        failureStage = "checking_account_allowance";
    const billing = await import("@/server/billing.server");
        await billing.releaseSendAllowance(allowanceReservationId);
        allowanceReservationId = null;
      }
      if (claim?.id) await supabaseAdmin.from("campaign_delivery_history").delete().eq("id", claim.id);
      await settleWorkspaceClaim("pending");
    };
    const billing = await import("@/server/billing.server");
    const masterEmail = (context.claims as { email?: string } | undefined)?.email;
    let billingRow: Awaited<ReturnType<typeof billing.ensureBilling>>;
    let ent: Awaited<ReturnType<typeof billing.entitlementsFor>>;
    try {
      billingRow = await billing.ensureBilling(context.userId);
      ent = await billing.entitlementsFor(billingRow, masterEmail);
    } catch (error) {
      await releaseClaim();
      throw error;
    }
    if (!ent.premium && !ent.trialActive && !ent.communityPromo) {
      await releaseClaim();
      return { ok: false, reason: "trial_expired", profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
    }
    if (ent.allowance != null && ent.used >= ent.allowance) {
      await releaseClaim();
      return { ok: false, reason: "allowance_exhausted", profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
    }
    let allowanceReservation: Awaited<ReturnType<typeof billing.reserveSendAllowance>>;
    try {
      allowanceReservation = await billing.reserveSendAllowance(context.userId, masterEmail, 1, ent, billingRow);
    } catch (error) {
      await releaseClaim();
      throw error;
    }
    if (!allowanceReservation.reserved) {
      await releaseClaim();
      return { ok: false, reason: "allowance_exhausted", profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
    }
    allowanceReservationId = allowanceReservation.reservationId;

    let rows: Awaited<ReturnType<typeof listProfileRows>>;
    let usageMap: Awaited<ReturnType<typeof batchEnsureIdentityUsage>>;
    try {
      failureStage = "loading_connected_gmail_profiles_and_usage";
      rows = await listProfileRows(context.userId, CONNECTOR_ID);
      // Enforce Inbox Cleanup exclusions for direct/browser Elite Engine sends too.
      const { data: cleanupLocks, error: cleanupLockError } = await (supabaseAdmin as any)
        .from("inbox_cleanup_profiles").select("gmail_profile_id")
        .eq("user_id", context.userId).eq("enabled", true);
      if (cleanupLockError && !["42P01", "PGRST205"].includes(String(cleanupLockError.code))) throw cleanupLockError;
      const lockedIds = new Set<string>((cleanupLocks ?? []).map((item: { gmail_profile_id: string }) => item.gmail_profile_id));
      rows = rows.filter((row) => !lockedIds.has(row.id));
      usageMap = await batchEnsureIdentityUsage(rows.map((row) => row.email_key));
    } catch (error) {
      await releaseClaim();
      throw error;
    }
    if (rows.length === 0) {
      await releaseClaim();
      return { ok: false, reason: "no_profiles", profiles: [] };
    }

    let eligible: typeof rows;
    try {
      eligible = rows.filter((row) => {
      const usage = usageMap.get(normaliseEmail(row.email_key));
      if (!usage) throw new Error("Gmail identity usage is missing for a connected profile.");
        return !usageOf(usage).exhausted;
      });
    } catch (error) {
      await releaseClaim();
      throw error;
    }
    if (eligible.length === 0) {
      await releaseClaim();
      return {
        ok: false,
        reason: "all_exhausted",
        profiles: await listProfileViews(context.userId, CONNECTOR_ID),
      };
    }

    const preferredId = data.preferredProfileId ?? data.profileId;
    let preferred = eligible.find((r) => r.id === preferredId) ?? eligible[0]!;
    const orderedProfiles = [preferred, ...eligible.filter((row) => row.id !== preferred.id)];
    try {
      for (const candidate of orderedProfiles) {
        failureStage = "reserving_gmail_profile_capacity";
        const reservation = await reserveSendCapacity(candidate.email_key, 1);
        if (reservation.reserved) { preferred = candidate; capacityReservationId = reservation.reservationId; break; }
      }
    } catch (error) {
      await releaseClaim();
      throw error;
    }
    if (!capacityReservationId) {
      await releaseClaim();
      return { ok: false, reason: "all_exhausted", message: "All connected Gmail profiles have reached their shared reserved 24-hour allowance.", profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
    }
    const rotated = data.profileId != null && preferred.id !== data.profileId;

    const google = await import("@/server/google.server");

    let res: Response;
    let token: string;
    try {
      failureStage = "refreshing_google_access_token";
      const tokenResult = await google.accessTokenFor(decryptKey(preferred));
      token = tokenResult.token;
    } catch (error) {
      const reconnect = error instanceof google.GoogleReconnect || /decrypt|auth/i.test(String(error));
      console.error("Gmail token acquisition failed", error);
      await releaseClaim();
      return { ok: false, reason: reconnect ? "reconnect" : "error", profileId: preferred.id,
        message: error instanceof Error ? error.message : undefined, profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
    }
    try {
      failureStage = "calling_gmail_send_api";
      res = await google.gmailSend(token, rawEmail(data.to, data.subject, data.body));
    } catch (error) {
      if (capacityReservationId) {
        try { await commitSendCapacity(capacityReservationId); capacityReservationId = null; }
        catch (reservationError) { console.error("Could not conservatively commit uncertain Gmail capacity", reservationError); }
      }
      if (allowanceReservationId) {
        try { await billing.commitSendAllowance(allowanceReservationId, "elite"); allowanceReservationId = null; }
        catch (reservationError) { console.error("Could not conservatively commit uncertain account allowance", reservationError); }
      } else {
        try { await billing.logSend(context.userId, "elite"); } catch (logError) { console.error("Could not conservatively record uncertain account allowance", logError); }
      }
      await settleWorkspaceClaim("uncertain", { last_error: error instanceof Error ? error.message : String(error) });
      console.error("Gmail send outcome is uncertain", error);
      return { ok: false, reason: "error", profileId: preferred.id,
        message: "Gmail's response was lost. This recipient is held for delivery reconciliation and will not be retried automatically.",
        profiles: await listProfileViews(context.userId, CONNECTOR_ID) };
    }

    if (res.status === 401) {
      await releaseClaim();
      const bodyText = await res.text();
      console.error(`Gmail send refused [401]: ${bodyText}`);
      return {
        ok: false,
        reason: "reconnect" as const,
        profileId: preferred.id,
        message: "Google access expired or was revoked. Reconnect this Gmail profile.",
        profiles: await listProfileViews(context.userId, CONNECTOR_ID),
      };
    }

    if (res.status === 403 || res.status === 429) {
      await releaseClaim();
      const bodyText = await res.text();
      let payload: unknown = {};
      try { payload = JSON.parse(bodyText); } catch {}
      const quotaError = parseGoogleQuotaError(res.status, payload, res.headers.get("Retry-After"));
      console.warn(`Gmail quota response [${res.status}] reason=${quotaError.reason}: ${bodyText.slice(0, 1200)}`);

      if (quotaError.classification === "project_daily") {
        const { error: pauseError } = await (supabaseAdmin as any).rpc("set_gmail_project_quota_state", {
          p_status: "daily_limit",
          p_reason: `Google Gmail API daily project quota reached (${quotaError.reason}).`,
          p_resume_at: null,
        });
        if (pauseError) console.error("Could not persist shared daily Gmail quota pause", pauseError);
        const status = await readGmailProjectQuotaStatus(supabaseAdmin as any).catch(() => null);
        return {
          ok: false,
          reason: "project_daily_quota" as const,
          profileId: preferred.id,
          message: "Google's project-wide Gmail API daily quota has been reached. The remaining campaign recipients are preserved.",
          retryAfterMs: status?.resumeAt ? Math.max(1000, new Date(status.resumeAt).getTime() - Date.now()) : 0,
          profiles: await listProfileViews(context.userId, CONNECTOR_ID),
        };
      }

      if (quotaError.classification === "project_rate") {
        const resumeAt = new Date(Date.now() + quotaError.retryAfterMs).toISOString();
        const { error: pauseError } = await (supabaseAdmin as any).rpc("set_gmail_project_quota_state", {
          p_status: "project_rate_limit",
          p_reason: `Google Gmail API project rate limit reached (${quotaError.reason}).`,
          p_resume_at: resumeAt,
        });
        if (pauseError) console.error("Could not persist shared Gmail project burst cooldown", pauseError);
        return {
          ok: false,
          reason: "project_rate_limited" as const,
          profileId: preferred.id,
          message: "Google temporarily rate-limited the shared Gmail API project. Campaigns will retry after a short cooldown.",
          retryAfterMs: quotaError.retryAfterMs,
          profiles: await listProfileViews(context.userId, CONNECTOR_ID),
        };
      }

      if (quotaError.classification === "user_rate") {
        try {
          await markIdentityCooling(preferred.email_key, Math.ceil(quotaError.retryAfterMs / 1000));
        } catch (cooldownError) {
          console.error("Could not persist Gmail profile rate-limit cooldown", cooldownError);
        }
        return {
          ok: false,
          reason: "user_rate_limited" as const,
          profileId: preferred.id,
          message: "Google temporarily rate-limited this Gmail profile. The recipient remains pending and will be retried with backoff.",
          retryAfterMs: quotaError.retryAfterMs,
          profiles: await listProfileViews(context.userId, CONNECTOR_ID),
        };
      }

      if (quotaError.classification === "identity_daily") {
        try {
          await markIdentityCooling(preferred.email_key, 86_400);
        } catch (cooldownError) {
          console.error("Could not persist Gmail daily sending cooldown", cooldownError);
        }
        return {
          ok: false,
          reason: "all_exhausted" as const,
          profileId: preferred.id,
          message: "This Gmail account reached its own daily sending limit. It has been cooled down; another connected profile may be used.",
          profiles: await listProfileViews(context.userId, CONNECTOR_ID),
        };
      }

      // Permission/policy 403s are not quota errors and must not flag or ban an account.
      return {
        ok: false,
        reason: "error" as const,
        profileId: preferred.id,
        message: `Google rejected this Gmail request (${quotaError.reason}): ${quotaError.message.slice(0, 350)}`,
        retryAfterMs: res.status === 429 ? quotaError.retryAfterMs : undefined,
        profiles: await listProfileViews(context.userId, CONNECTOR_ID),
      };
    }

    if (res.status >= 500) {
      // Gmail may have accepted a request before returning a server-side failure.
      // Keep both quota reservations consumed and never release the recipient for retry.
      if (capacityReservationId) {
        try { await commitSendCapacity(capacityReservationId); capacityReservationId = null; }
        catch (error) { console.error("Could not commit uncertain 5xx Gmail profile usage", error); }
      }
      if (allowanceReservationId) {
        try { await billing.commitSendAllowance(allowanceReservationId, "elite"); allowanceReservationId = null; }
        catch (error) { console.error("Could not commit uncertain 5xx account allowance", error); }
      } else {
        try { await billing.logSend(context.userId, "elite"); }
        catch (error) { console.error("Could not record uncertain 5xx account allowance", error); }
      }
      await settleWorkspaceClaim("uncertain", { last_error: `Gmail returned HTTP ${res.status}; acceptance could not be ruled out. Manual reconciliation is required.` });
      return {
        ok: false,
        reason: "error" as const,
        profileId: preferred.id,
        message: `Gmail returned HTTP ${res.status}. This recipient is held for delivery reconciliation and will not be retried automatically.`,
        profiles: await listProfileViews(context.userId, CONNECTOR_ID),
      };
    }

    if (!res.ok) {
      await releaseClaim();
      const body = await res.text();
      console.error(`Gmail send failed [${res.status}]: ${body}`);
      return {
        ok: false,
        reason: "error" as const,
        profileId: preferred.id,
        message: `Gmail refused the send (${res.status}).`,
        profiles: await listProfileViews(context.userId, CONNECTOR_ID),
      };
    }

    if (data.permanentSendProtection && claim?.id) {
      await supabaseAdmin.from("campaign_delivery_history")
        .update({ gmail_profile_email: preferred.account_email }).eq("id", claim.id);
    }
    let gmailMessageId: string | null = null;
    if (workspaceClaim) {
      try { const payload = await res.clone().json(); gmailMessageId = typeof payload?.id === "string" ? payload.id : null; } catch {}
    }
    failureStage = "committing_confirmed_delivery";
    // Commit shared Gmail and account capacity before settling the recipient ledger.
    // If a later ledger write fails, the confirmed external delivery is still charged.
    if (capacityReservationId) { await commitSendCapacity(capacityReservationId); capacityReservationId = null; }
    if (allowanceReservationId) { await billing.commitSendAllowance(allowanceReservationId, "elite"); allowanceReservationId = null; }
    else await billing.logSend(context.userId, "elite");
    if (workspaceClaim) {
      await settleWorkspaceClaim("sent", { gmail_profile_email: preferred.account_email, gmail_message_id: gmailMessageId });
    }
    return {
      ok: true,
      profileId: preferred.id,
      email: preferred.account_email,
      rotated,
      profiles: await listProfileViews(context.userId, CONNECTOR_ID),
    };

    } catch (error) {
      const e = error && typeof error === "object" ? error as Record<string, unknown> : null;
      const cause = e?.["cause"] && typeof e["cause"] === "object" ? e["cause"] as Record<string, unknown> : null;
      const message = error instanceof Error ? error.message : String(e?.["message"] ?? cause?.["message"] ?? "");
      const code = String(e?.["code"] ?? cause?.["code"] ?? "");
      const details = String(e?.["details"] ?? cause?.["details"] ?? "");
      const hint = String(e?.["hint"] ?? cause?.["hint"] ?? "");
      console.error("[Elite Engine] sendGmailMessage handler failed", {
        stage: failureStage,
        name: error instanceof Error ? error.name : String(e?.["name"] ?? ""),
        code, message, details, hint,
      });
      throw new Error(`Elite Engine send failed during ${failureStage}${code ? ` [${code}]` : ""}: ${message || details || "The server could not complete the send request."}`);
    }
  });

export const setGmailTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { profileId: string; target: number }) => {
    const target = Math.floor(Number(input?.target));
    if (typeof input?.profileId !== "string" || !Number.isFinite(target) || target < 1 || target > 420)
      throw new Error("Target must be a whole number between 1 and 420.");
    return { profileId: input.profileId, target };
  })
  .handler(async ({ context, data }) => {
    const { ensureBilling, entitlementsFor } = await import("@/server/billing.server");
    const { getProfileRow } = await import("@/server/gmailProfiles.server");
    const claims = context.claims as { email?: string } | undefined;
    const ent = await entitlementsFor(await ensureBilling(context.userId), claims?.email);
    if (!ent.customization && !ent.communityPromo) throw new Error("Target editing is an Elite Studio ProMaxx feature.");
    const row = await getProfileRow(context.userId, CONNECTOR_ID, data.profileId);
    if (!row) throw new Error("That sending profile no longer exists.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("gmail_identity_usage")
      .update({ daily_limit: data.target })
      .eq("email_key", row.email_key);
    if (error) throw error;
    return { ok: true as const, target: data.target };
  });
