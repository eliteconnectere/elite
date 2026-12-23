# Elite Connectere

**Elite Connectere is an AI-powered cloud email outreach and campaign workspace.** It combines campaign preparation, recipient management, connected Gmail accounts, delivery controls, and Rex — the in-app AI assistant — in one workspace.

Production application: https://eliteconnectere.site

## Product vision

Elite Connectere is designed so campaign execution does not depend on a user's phone, laptop, browser tab, or personal internet connection. A user prepares and controls work through the browser; the cloud execution service carries out approved campaigns independently.

The browser is the control centre. Supabase is the authoritative application record. Railway runs the background campaign engine. These are three parts of one Elite Connectere system, not three separate campaign systems.

## Cloud architecture

### 1. Browser — control centre

The browser is responsible for:
- Signing in and authenticating the user.
- Preparing campaign content and recipient lists.
- Reviewing readiness, safety checks, sending options, and campaign previews.
- Creating or updating the existing shared campaign record.
- Explicitly starting, pausing, resuming, or cancelling a campaign.
- Showing live progress, delivery results, and account status from Supabase.

The browser must not be the process that delivers campaign email. Closing the tab or switching off the device must not stop an active cloud campaign.

### 2. Supabase — single source of truth

Elite Connectere's dedicated Supabase project stores the official campaign and recipient state. For the cloud campaign engine, the canonical ledger is:

- `public.workspace_campaigns`: one durable campaign record and its shared `sent_count`.
- `public.workspace_campaign_recipients`: the recipient rows, delivery status, attempts, claim lease, Gmail profile/message identifiers, and confirmed delivery timestamps.

The campaign ID created by the browser is the same ID used by Railway and shown when the browser reconnects. Railway must never create a replacement campaign or maintain a competing recipient list or counter.

**Do not use the legacy `public.campaigns` or `public.campaign_recipients` tables for Elite Engine or Multi-Recipient campaign execution.** Do not create a second campaign database or a second delivery ledger.

Supabase Realtime and/or bounded refreshes keep the browser's view aligned with the shared records. The browser renders the state; it does not invent progress locally.

### 3. Railway — background execution engine

Railway hosts a dedicated, continuously running Elite Connectere worker service. It:
- Discovers campaigns explicitly marked as running.
- Reads the existing campaign and recipient records from Supabase.
- Atomically claims eligible recipients using database-backed claim tokens and leases.
- Loads the user's existing connected Gmail profiles and encrypted refresh tokens.
- Uses the existing Google OAuth and Gmail send integration.
- Enforces Elite Connectere account allowances and shared per-Gmail identity capacity.
- Applies the campaign's saved mode, content, pacing, and duplicate-protection settings.
- Records each confirmed result in the same recipient ledger.
- Recalculates the campaign's shared `sent_count` from confirmed recipient rows.
- Observes durable pause, resume, and cancellation state.
- Continues independently of the browser and user's device.

The worker is an always-on service, not a browser helper and not a scheduled job that only wakes up when the user opens the app. It does not need a public domain for outbound Gmail and Supabase connections.

## Normal campaign lifecycle

1. The user prepares a campaign in the browser.
2. The browser saves the campaign and its complete recipient-specific delivery data to Supabase.
3. The user explicitly starts the campaign. The same campaign row is marked `running`.
4. Railway discovers that existing running campaign and claims eligible recipient rows.
5. Railway sends through the connected Gmail profile(s), respecting account and identity capacity.
6. Confirmed results are written to `workspace_campaign_recipients`; the campaign counter is derived from confirmed `sent` rows.
7. Supabase updates are reflected in the browser, whether the browser is open or reconnects later.
8. The campaign becomes completed only when its recipient ledger confirms that all eligible work is settled.

Elite Engine single-recipient delivery and Multi-Recipient CC/BCC delivery must both use this shared campaign identity and recipient ledger. Personalised subject/body variants and group-send settings must be persisted before the worker processes them; they must not exist only in browser memory.

## Device independence and service recovery

A user's phone or browser going offline does not take Gmail, Supabase, or Railway offline. Those cloud services continue operating independently. When the worker and its required cloud services are healthy, it should simply keep processing the campaign.

Recovery is a safety capability for genuine interruptions — not the normal operating mode:
- A Railway restart reconnects to Supabase and resumes from the original campaign and recipient records.
- Temporary network or provider errors use bounded retry and backoff.
- A paused or cancelled campaign is not sent further.
- A recipient with an uncertain Gmail outcome is never blindly resent. Gmail may have accepted a message even if the response or database write was lost. Such a row must be reconciled before it becomes eligible again.
- A graceful shutdown stops taking new work and safely settles or leaves leased work for recovery.

No local browser storage, Railway process memory, or worker-local database may override confirmed Supabase delivery state.

## Gmail, limits, and safety

Elite Connectere distinguishes:
- Elite Connectere account/plan sending allowances.
- Per-connected-Gmail-account rolling sending capacity and Google's account-level restrictions.
- Google Gmail API request quotas and temporary rate limits.

These are different controls. The worker must reuse Elite Connectere's existing billing/allowance logic, Gmail OAuth profiles, encrypted token storage, identity usage records, and duplicate-send protection. It must not invent an API-key quota reservation system or treat a Google API project quota as a Gmail mailbox's daily sending allowance.

Google can reject requests or temporarily rate-limit an account or API project. The worker should interpret the actual response, preserve pending work, and apply appropriate backoff. A Gmail mailbox that reaches its own sending limit should be cooled down without incorrectly exhausting unrelated profiles.

## Security

- Supabase secret/service-role credentials are server-side only. Never expose them through `VITE_*` variables or browser bundles.
- Google OAuth client credentials and `GMAIL_TOKEN_SECRET` are server-only.
- The worker must use the same token-encryption secret that encrypted the existing Gmail profile records. Rotating it without a safe re-encryption plan can make connected Gmail profiles unreadable.
- Never log access tokens, refresh tokens, encrypted token payloads, message bodies, or full recipient lists.
- Worker-to-database operations use service-role credentials and narrowly scoped RPCs; user-facing operations remain owner-scoped and authenticated.
- Worker logs should use campaign and recipient identifiers for diagnosis without leaking private message content.

## Infrastructure and configuration

### Vercel

The browser application is deployed at https://eliteconnectere.site. Vercel hosts the user-facing app and its authenticated server functions.

### Supabase

Elite Connectere has its own Supabase project. Apply the checked-in SQL migrations in order and verify the live schema before changing it. Preserve existing Gmail profiles, users, campaigns, recipients, and delivery history.

### Railway

The background worker belongs in the dedicated **Elite Connectere Cloud Engine** Railway project. Do not attach it to the older `campaign-current-keeper` Railway project, which belongs to a different application.

The worker requires server-side configuration for:
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (or the supported server-only service-role key name)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GMAIL_TOKEN_SECRET`

Reuse the values already configured for Elite Connectere. Do not copy credentials from another application or generate a new token-encryption secret for existing Gmail profiles.

### Current implementation status

The application contains the browser-to-cloud handoff, shared workspace campaign ledger, Gmail profile helpers, identity capacity functions, recipient-claim functions, and the Railway worker implementation. The Elite Connectere Railway project has dedicated app and Background Worker services, and the worker has been deployed. This confirms that the code and infrastructure are present; it does not, by itself, prove that every account is eligible, that a particular campaign was successfully handed off, or that an end-to-end live campaign has been verified. Public claims must remain conditional: a campaign can continue after the browser closes only after successful handoff and while the worker and required providers are healthy. Verify account-level handoff and campaign progress before describing a specific campaign as cloud-running.

## Development

```sh
npm install
npm run dev
npm run typecheck
npm run build
```

Keep worker development and tests aligned with the same shared campaign and recipient contract. Before enabling the worker in production, test pause/resume, restart recovery, concurrent claims, duplicate prevention, Gmail capacity, and uncertain delivery handling.
