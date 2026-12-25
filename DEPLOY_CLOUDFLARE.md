# Deploy Bunny on Cloudflare

Bunny runs natively on Cloudflare: Pages for the web app, a Worker for the API, D1 for data, and R2 for photos. Use the resources already provisioned on account `d2c9f38385bd14fccee546272b6bb02d`. Do not create replacement databases, buckets, or Pages projects.

## 1. Provisioned Cloudflare resources

- Account ID: `d2c9f38385bd14fccee546272b6bb02d`
- D1 database: `bunny-db` (`database_id`: `f817ff86-61c9-462e-ba10-a9a87ee127b5`, binding `DB`)
- R2 bucket: `bunny-uploads` (binding `UPLOADS`)
- Pages project: `bunny-web` (`https://bunny-web-dgc.pages.dev`)
- Worker: `bunny-api` (`https://bunny-api.kaleemraffay.workers.dev`)

Photo uploads on the Worker use the native `UPLOADS` R2 binding. S3 access keys are not required for the Worker.

## 2. D1 schema

The schema lives at `migrations/0001_init.sql`. County support for existing databases is in `migrations/0002_add_county.sql`. Stripe webhook idempotency for existing databases is in `migrations/0003_webhook_idempotency.sql`. Apply all pending migrations to the existing D1 database:

```bash
npx wrangler d1 migrations apply bunny-db --remote
```

`0001_init.sql` uses `CREATE TABLE IF NOT EXISTS` or `CREATE INDEX IF NOT EXISTS`. `0002_add_county.sql` upgrades live `Job` rows with a `county` column and index. `0003_webhook_idempotency.sql` adds `StripeWebhookEvent` and unique Stripe invoice ids on `MembershipPayment`.

## 3. Worker API (`bunny-api`)

Root `wrangler.jsonc` binds `DB` and `UPLOADS`, sets `compatibility_date` to `2026-12-24`, and enables `nodejs_compat`.

Non-secret vars already in `wrangler.jsonc`:

- `APP_URL=https://bunny-web-dgc.pages.dev`
- `API_URL=https://bunny-api.kaleemraffay.workers.dev`
- `ALLOWED_ORIGINS=https://bunny-web-dgc.pages.dev`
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

Build the Worker bundle without deploying:

```bash
npm run db:generate -w @bunny/api
npx wrangler deploy --dry-run --outdir dist-worker
```

The compiled ESM Worker is written to `dist-worker/`. Deploy when ready:

```bash
npx wrangler deploy
```

Point Stripe webhooks at `https://bunny-api.kaleemraffay.workers.dev/api/webhooks/stripe`. Point store-billing webhooks at `/api/webhooks/store-billing` and Checkr webhooks at `/api/webhooks/checkr`.

The owner admin is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` on first Worker boot. Demo `password123` accounts are not seeded in production.

## 4. Web frontend on Cloudflare Pages

Build settings for the `bunny-web` Pages project:

- Root directory: repo root
- Build command: `npm ci && npm run build -w @bunny/shared && npm run build -w @bunny/web`
- Build output directory: `apps/web/dist`
- Environment variable: `VITE_API_URL=https://bunny-api.kaleemraffay.workers.dev`

`apps/web/.env.production` already sets that Worker URL. If `VITE_API_URL` is unset, the Pages site falls back to the same Worker origin. `apps/web/functions/api/[[path]].ts` can proxy `/api/*` to the Worker when Pages Functions are deployed with the project.

`apps/web/public/_redirects` keeps client-side routes working.

```bash
npm run build -w @bunny/web
npx wrangler pages deploy apps/web/dist --project-name bunny-web
```

## 5. Checklist

1. D1 schema from `migrations/0001_init.sql` is applied to `bunny-db`.
2. Worker secrets are set and `bunny-api` `/api/health` returns `{ "ok": true }`.
3. Pages site loads and can sign in against the Worker API.
4. CORS allows `https://bunny-web-dgc.pages.dev`.
5. Photos upload through the `UPLOADS` R2 binding.
6. Resend can send verification, reset, booking, check-in, proof, release, and dispute emails.
7. Stripe Identity, Checkout, and Connect are enabled if you are taking live payments. Use live Price ID `price_1UqLYz2OgjJbh1wBgIyjMMxS` with live Stripe keys.
8. Demo seed is off and the owner admin can sign in.
