# Elite Connectere Cloud Campaign Architecture

## Architecture contract

Elite Connectere is an AI-powered cloud email outreach and campaign workspace. Campaign execution must be independent of the user's device and browser session.

### Components

| Component | Owns | Does not own |
|---|---|---|
| Browser | Campaign composition, explicit controls, status display | Email delivery, authoritative counters |
| Supabase | Campaign records, recipient records, delivery status, shared counters | Gmail API execution |
| Railway worker | Continuous campaign execution, claims, sending, settlement | A separate campaign database or replacement campaign IDs |
| Gmail | External email delivery | Elite Connectere campaign state |

### Single source of truth

Only these records are canonical for Elite Engine and Multi-Recipient campaigns:

- `public.workspace_campaigns`
- `public.workspace_campaign_recipients`

Legacy `public.campaigns` and `public.campaign_recipients` are not part of this workflow. The worker must never create campaign rows. It receives work by discovering an existing campaign row whose status is `running`.

### Campaign lifecycle

1. Browser prepares the complete campaign, including recipient-specific content and mode settings.
2. Browser persists campaign and recipient data to Supabase.
3. User explicitly starts; the existing campaign row changes to `running`.
4. Railway discovers the running campaign and atomically claims pending recipient rows.
5. Worker checks current campaign state, user allowance, Gmail identity capacity, duplicate protection, and content safety.
6. Worker sends via the existing Gmail OAuth profile and Gmail API integration.
7. Worker records confirmed delivery on the claimed recipient row and refreshes the shared campaign counter.
8. Browser subscribes to or refreshes Supabase state and displays the same campaign's progress.
9. Pause/resume/cancel are persisted in Supabase; the worker observes them before taking additional work.

### Device independence

The browser is not a worker host. Closing the tab, switching off the phone, or disconnecting the user's mobile data must not interrupt a campaign already started in the cloud. Railway and Supabase continue to communicate over their own cloud network paths.

### Reliability and reconciliation

- Use atomic claims and unique claim tokens. Every settlement update must include both recipient ID and the active claim token.
- Do not blindly reclaim expired `sending` rows. The external Gmail request may have succeeded even if the worker lost its response.
- An unknown delivery outcome is `uncertain`, not `pending`. Reconciliation must establish whether Gmail accepted the message before the row can be made retryable.
- Transient network/API errors that are known not to have started delivery may be retried with bounded exponential backoff and jitter.
- A graceful worker shutdown stops new claims and allows in-flight operations to settle or expire safely.
- A worker restart re-reads the original campaign and recipient ledger. It does not create a new campaign or infer success from local memory.
- Realtime updates are a display optimization; the durable Supabase records remain authoritative.

### Gmail capacity and duplicate safety

Keep these separate:
- Elite Connectere account/plan allowance.
- Per-Gmail-identity rolling send capacity and cooldown.
- Google's Gmail API project/request quotas and transient rate limits.

Reuse the existing Gmail profile encryption, OAuth refresh, account allowance, identity capacity, and duplicate protection functions. Do not add API-key quota reservation logic. Never retry an uncertain delivery automatically.

### Operational deployment

The worker is an always-on Railway service in the dedicated Elite Connectere Cloud Engine project. It does not need a public domain. It requires the existing Elite Connectere Supabase server credential, Google OAuth client credentials, and the exact `GMAIL_TOKEN_SECRET` already used to encrypt stored Gmail refresh tokens.

The worker must expose useful health/status logs, handle SIGTERM/SIGINT, use a single shared Supabase ledger, and be verified with real end-to-end sends before production cloud execution is announced as active.

## Implementation status

This document defines the required architecture. It is not evidence that the Railway worker is already deployed or that production campaigns are already browser-independent. That status changes only after the worker code, service configuration, credentials, database migrations, browser handoff, and end-to-end verification are complete.
