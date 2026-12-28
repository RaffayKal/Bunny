# Deploy Bunny on Cloudflare

Live web app: [https://playbunny.app](https://playbunny.app)  
Live API: [https://api.playbunny.app](https://api.playbunny.app)

Bunny runs on Cloudflare: Pages for the web app, a Worker for the API, D1 for data, and R2 for photos. Use the resources already provisioned on account `d2c9f38385bd14fccee546272b6bb02d`. Do not create replacement databases, buckets, or Pages projects.

## 1. Provisioned Cloudflare resources

- Account ID: `d2c9f38385bd14fccee546272b6bb02d`
- D1 database: `bunny-db` (`database_id`: `f817ff86-61c9-462e-ba10-a9a87ee127b5`, binding `DB`)
- R2 bucket: `bunny-uploads` (binding `UPLOADS`)
- Pages project: `bunny-web` (`https://playbunny.app`, also `https://bunny-web-dgc.pages.dev`)
- Worker: `bunny-api` (`https://api.playbunny.app`, also `https://bunny-api.kaleemraffay.workers.dev`)

Photo uploads on the Worker use the native `UPLOADS` R2 binding. S3 access keys are not required for the Worker.

## 2. D1 schema

Apply every pending migration to the existing D1 database:

```bash
npx wrangler d1 migrations apply bunny-db --remote
```

- `migrations/0001_init.sql` — initial schema
- `migrations/0002_add_county.sql` — county support on jobs
- `migrations/0003_webhook_idempotency.sql` — Stripe webhook idempotency
- `migrations/0004_hire_interest.sql` — free-account hire-interest and availability alerts
- `migrations/0005_dating.sql` — Dating profiles, SFW photos, likes/passes, intro notes, blocks, and safety reports
- `migrations/0006_buy_sell_marketplace.sql` — Buy & Sell Marketplace listings, photos, saves, offers, reports, and messages
- `migrations/0007_oauth_social_accounts.sql` — linked Google, X, Facebook, Reddit, and GitHub accounts plus short-lived OAuth state
- `migrations/0008_dating_chat_notifications_partners.sql` — Dating private match chats, persisted notification dismissals, partner inquiries, and notification preferences
- `migrations/0009_dating_age_gate.sql` — Date of Birth and 18+ verification timestamps for Dating
- `migrations/0010_ops_escalations.sql` — Bunny Desk owner escalation tickets for Support, HR, Management, and Operations
- `migrations/0011_geolocation_distance.sql` — optional latitude/longitude for closest-first Jobs, Marketplace, and Dating discovery
- `migrations/0012_dating_gender_preferences.sql` — structured Dating gender and interested-in preferences for two-way matching
- `migrations/0013_verification_review_queue.sql` — pending selfie verification submissions for admin review before a Verified badge is granted
- `migrations/0014_marketplace_in_person_and_protected_payouts.sql` — Marketplace meetup PINs and Bunny-protected payouts
- `migrations/0015_admin_control_center.sql` — Control Center enforcement fields, hidden services/jobs, unified reports, warnings, and admin notes
- `migrations/0016_operator_platform.sql` — staff roles, 2FA, support, appeals, fraud, CMS, analytics support tables
- `migrations/0017_platform_ops.sql` — handoff/payout holds, featuring, safety/legal, growth, localization, backups
- `migrations/0018_webhook_payload_replay.sql` — stored Stripe webhook payloads for Control Center replay

## 3. Worker API (`bunny-api`)

Root `wrangler.jsonc` binds `DB` and `UPLOADS`, sets `compatibility_date` to `2026-12-24`, and enables `nodejs_compat`.

Non-secret vars already in `wrangler.jsonc`:

- `APP_URL=https://playbunny.app`
- `API_URL=https://api.playbunny.app`
- `ALLOWED_ORIGINS=https://playbunny.app,https://www.playbunny.app,https://bunny-web-dgc.pages.dev`
- `STRIPE_PRICE_ID=price_1UqLYxRtVH6lDm1ardmAZLaA` (sandbox). Live membership Price ID: `price_1UqLYz2OgjJbh1wBgIyjMMxS`
- `MEMBERSHIP_PRICE_CENTS=99`

Set secrets with Wrangler. Never commit them:

```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put ADMIN_EMAIL
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put RESEND_API_KEY
```

Optional secrets: `STRIPE_PUBLISHABLE_KEY`, `STRIPE_CONNECT_CLIENT_ID`, `REVENUECAT_API_KEY`, `STORE_BILLING_WEBHOOK_SECRET`, `CHECKR_API_KEY`, `CHECKR_WEBHOOK_SECRET`.

Social sign-in secrets, set only for the providers you enable:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put X_CLIENT_ID
npx wrangler secret put X_CLIENT_SECRET
npx wrangler secret put FACEBOOK_CLIENT_ID
npx wrangler secret put FACEBOOK_CLIENT_SECRET
npx wrangler secret put REDDIT_CLIENT_ID
npx wrangler secret put REDDIT_CLIENT_SECRET
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put DISCORD_CLIENT_ID
npx wrangler secret put DISCORD_CLIENT_SECRET
```

Authorized OAuth callback URLs:

- `https://api.playbunny.app/api/auth/oauth/google/callback`
- `https://api.playbunny.app/api/auth/oauth/x/callback`
- `https://api.playbunny.app/api/auth/oauth/facebook/callback`
- `https://api.playbunny.app/api/auth/oauth/reddit/callback`
- `https://api.playbunny.app/api/auth/oauth/github/callback`
- `https://api.playbunny.app/api/auth/oauth/discord/callback`

Start URLs are `/api/auth/oauth/{google|x|facebook|reddit|github|discord}/start`. Unconfigured providers stay hidden from login and signup, and their start routes never return a 500.

Build the Worker bundle without deploying:

```bash
npm run db:generate -w @bunny/api
npx wrangler deploy --dry-run --outdir dist-worker
```

The compiled ESM Worker is written to `dist-worker/`. Deploy when ready:

```bash
npx wrangler deploy
```

Point Stripe webhooks at `https://api.playbunny.app/api/webhooks/stripe`. Point store-billing webhooks at `/api/webhooks/store-billing` and Checkr webhooks at `/api/webhooks/checkr`.

The owner admin is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` on first Worker boot. Demo `password123` accounts are not seeded in production.

## 4. Web frontend on Cloudflare Pages

Build settings for the `bunny-web` Pages project:

- Root directory: repo root
- Build command: `npm ci && npm run build -w @bunny/shared && npm run build -w @bunny/web`
- Build output directory: `apps/web/dist`
- Environment variable: `VITE_API_URL=https://api.playbunny.app`

`apps/web/.env.production` already sets that API URL. `apps/web/public/_redirects` keeps client-side routes working.

```bash
npm run build -w @bunny/web
npx wrangler pages deploy apps/web/dist --project-name bunny-web
```

## 5. Checklist

1. All files in `migrations/` are applied to `bunny-db`.
2. Worker secrets are set and `https://api.playbunny.app/api/health` returns `{ "ok": true }`.
3. [https://playbunny.app](https://playbunny.app) loads and can sign in against the API.
4. CORS allows `https://playbunny.app` and `https://www.playbunny.app`.
5. Photos upload through the `UPLOADS` R2 binding.
6. Resend can send verification, reset, booking, check-in, proof, release, dispute, and match-notification emails.
7. Stripe Identity, Checkout, and Connect are enabled if you are taking live payments. Use live Price ID `price_1UqLYz2OgjJbh1wBgIyjMMxS` with live Stripe keys.
8. Demo seed is off and the owner admin can sign in.
