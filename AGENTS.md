<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Elite Connectere cloud campaign architecture — non-negotiable

Elite Connectere is an AI-powered cloud email outreach and campaign workspace. Rex remains the AI assistant. The browser is the campaign control centre; Supabase is the single source of truth; Railway is the independent background execution engine.

- Campaign delivery must run in a continuously operating Railway worker, not in the browser session. The user's phone, laptop, browser tab, and personal internet connection must not be required after a campaign has been started.
- The browser prepares content and recipients, performs authenticated controls, and monitors progress. It must not send campaign emails or run a competing delivery loop.
- Use only `public.workspace_campaigns` and `public.workspace_campaign_recipients` for this execution path. Never read/write legacy `public.campaigns` or `public.campaign_recipients` for Elite Engine or Multi-Recipient delivery.
- The browser-created campaign ID is authoritative. Railway must never create campaigns, replacement IDs, a second recipient ledger, a second sent counter, or a separate campaign database.
- Persist every recipient's actual subject/body and the campaign's delivery settings in Supabase before marking the campaign `running`. Do not rely on browser memory for personalized content or group-send settings.
- The worker processes only campaigns explicitly marked `running`. Pause, resume, and cancel are durable Supabase state changes and must be observed before new sends.
- Recipient claims are atomic and claim-token guarded. Multiple worker replicas must not process the same recipient.
- Never automatically retry an uncertain Gmail outcome. An expired in-flight claim is not proof that Gmail did not accept the message; reconcile before re-queueing.
- Reuse existing Gmail OAuth profiles, token encryption, Google API helpers, account allowance rules, per-Gmail identity capacity records, and duplicate protection. Do not introduce a separate Google API key quota-reservation feature.
- Keep secrets server-only: `SUPABASE_SECRET_KEY`, Google OAuth client credentials, and `GMAIL_TOKEN_SECRET` must never enter browser bundles or logs. The worker must use the exact existing `GMAIL_TOKEN_SECRET` that encrypted saved Gmail profiles.
- Graceful shutdown, bounded transient retries/backoff, restart recovery, structured redacted logs, and health monitoring are required.
- Preserve all existing user, Gmail profile, campaign, recipient, billing, and delivery-history data. No destructive resets or test-data cleanup without explicit authorization.

## Current supporting implementation

- Shared campaign records: `src/lib/workspace-campaign.functions.ts`
- Gmail sending and quota handling: `src/lib/gmail.functions.ts`
- Gmail profile/token helpers: `src/server/gmailProfiles.server.ts`
- Google OAuth/Gmail API helpers: `src/server/google.server.ts`
- Server-only Supabase client: `src/integrations/supabase/client.server.ts`
- Database migrations: `supabase/migrations`

Do not assume the cloud worker is live merely because its code or Railway service exists. Verify the deployed worker, configured credentials, live campaign status updates, and a real end-to-end delivery before claiming that browser-independent execution is active.

## Existing product constraints

- Google review mode: a single flag in `src/lib/reviewMode.ts` temporarily unlocks every account and hides payment/upgrade UI; flip it off to restore, never delete the gated code.
- Review-mode routes render an isolated customer CRM instead of mounting the legacy workspace; reuse existing Gmail helpers and keep consent session-only and bound to the current contacts and draft.
- Google access tokens are cached per server/worker isolate for 55 min to avoid token-endpoint rate limits.
