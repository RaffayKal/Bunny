# Bunny

Bunny is a category-first local services marketplace. People browse job categories, compare nearby helpers, and book in-app. Hirers can also post custom job requests when a listed category is not the right fit.

This repo is a monorepo:

- `apps/api` — Express + Prisma API with SQLite (easy path to Postgres)
- `apps/web` — responsive React web app
- `apps/mobile` — Expo app for iOS and Android
- `packages/shared` — shared types and constants

Every hirer and helper pays a **$0.99 USD/month + applicable taxes and any legally required fees** membership. The $0.99 base price does not include taxes or government or regulatory fees. International cards and banks convert that USD charge automatically. Non-members can browse categories and helper listings, post open job requests, and list helper services. Membership is required to send an offer, accept an offer, instant-book a helper, or hire. The fee is driven by `MEMBERSHIP_PRICE_CENTS` (default `99`) so the owner can adjust it later.

Phone numbers, emails, and outside contact or payment links are blocked in job posts, helper listings, profile bios, offer notes, and pre-hire chat so people cannot bypass membership or Protected Payment coverage.

Helper rates stay in the helper's local currency (USD, GBP, EUR, CAD, AUD, MXN, ZAR, NGN, and others) and are formatted with `Intl.NumberFormat`.

## Local setup

Requirements: Node 22+ and npm.

```bash
cp .env.example apps/api/.env
npm install
npm run db:setup
npm run dev
```

- API: http://localhost:4000
- Web: http://localhost:5173

The seed script fills every category with realistic helpers across the Americas, Europe, Africa, the Middle East, Asia, and Australia, plus custom worker services, international custom job requests, a pending Maya → Jordan booking, and sample booking payments.

### Demo accounts

Password for every seeded account: `password123`

| Email | Role |
| --- | --- |
| `admin@bunny.app` | Owner / admin |
| `maya@bunny.app` | Austin hirer, active member, demo card and Chase checking •••• 4321 |
| `olivia@bunny.app` | London hirer, active member |
| `lerato@bunny.app` | Cape Town hirer, active member |
| `chioma@bunny.app` | Lagos hirer, active member |
| `jordan@bunny.app` | Austin helper for moving, furniture, and yard work |
| `priya@bunny.app` | Austin helper for cleaning and personal assistant work |
| `luis@bunny.app` | Austin helper for tech help and handyman repairs |
| `casey@bunny.app` | Austin helper for painting and plumbing/electrical basics |
| `riley@bunny.app` | Austin helper for pets, car wash, and errands |
| `morgan@bunny.app` | Austin helper for tutoring and event help |
| `sam@bunny.app` | Non-member (can browse only) |
| `alex@bunny.app` | Non-member ready to pay $0.99/month in-app |
| `emma@bunny.app` | London helper, GBP rates, UK sort-code payout metadata |
| `naledi@bunny.app` | Cape Town helper, ZAR rates |
| `chinedu@bunny.app` | Lagos helper, NGN rates |

### Mobile (Expo Go / simulators)

```bash
npm run dev:api
npm run dev:mobile
```

Scan the QR code with Expo Go, or press `i` / `a` for a simulator.

On a physical phone, set `EXPO_PUBLIC_API_URL` to your computer's LAN IP, for example `http://192.168.1.20:4000`. Android emulators usually use `http://10.0.2.2:4000`.

## Category-first booking

The home screen lists every job category with an icon, short description, and helper count. Search categories, then filter helpers by country and city. Custom Requests sits beside that category grid so hirers can still start from a category first.

Helpers turn on **Offer Services** in their profile, pick categories, set an hourly or flat rate in their local currency, and describe their experience.

Workers can also add **Custom Services / Custom Jobs I Can Help With** from Profile. Listing is free; sending offers still requires membership. Each custom service has a title, description, hourly or flat rate, currency, and an optional category group that defaults to **Custom / Anything Else**. Custom services appear in global search, on the Custom / Anything Else category page, on the chosen group’s category pages, and on the worker’s profile. Hirers book them with the same Book Helper flow.

Workers can open the **Job Board** (`/job-board` on web, Job Board tab on mobile) to browse open jobs hirers are seeking help with. The board filters by any county (search or county chips), plus country, city, category, and search text, and each card has **Offer to Help**.

Hirers can post a **Custom Job Request** for free from Custom Requests, Post Custom Job, or the Custom / Anything Else category. A request includes a title, description, optional category group, country, city, county, neighborhood, postal code, preferred date and time, and a flat or hourly budget. Hirers can view, edit, or cancel their open requests. Helpers can browse requests by country, city, and search; sending an offer requires an active membership. A free hirer who receives offers sees a highlighted banner with the helper name, badges, proposed rate, and a **Become a Bunny Member ($0.99/mo + taxes & legal fees) to hire this helper** button that returns them to the request after joining. When the hirer accepts an offer, Bunny converts it into a standard booking: the amount becomes a Protected Payment held until the hirer approves, both people can message, and payout waits for arrival PIN, completion proof, and hirer sign-off.

Bunny charges **0% per-job fee**. Checkout shows the agreed job price plus `$0 Bunny service fee — covered by your $0.99/mo membership`. There are no minimum hours — pay for the job getting done. Hirers and helpers can agree on a flat job price or any flexible duration.

Helpers show a reliability score (`98% reliable`), completed jobs count, average response time (`~10 min reply`), and a **Top Bunny** badge for top-rated reliable helpers. Helpers can toggle **Available Today**, **Brings own tools**, and **Has truck/van**. Hirers can filter category pages by those badges, favorite helpers, and tap **Book Again**.

To book:

1. Open a category and tap **Book Helper**.
2. Enter the date, time, address, city, a short description, and the agreed amount or hours.
3. Bunny places the booking amount in Protected Payment (`held_in_escrow` internally) from a linked bank account, card, or Cash App Pay. The payment is held until you approve.
4. The helper accepts or declines. Accepting generates a 4-digit arrival PIN visible to the hirer.
5. On arrival the helper enters the PIN, which moves the job to `in_progress`.
6. To finish, the helper uploads at least one completion proof photo plus a note. The booking moves to `awaiting_signoff` and a 48-hour hirer sign-off window starts.
7. The hirer reviews the photos, confirms they inspected the work, and taps **Approve & Release Payment**. Only then does payment become `released` and payout go to the helper.
8. Instead of signing off, the hirer can tap **Report Issue & Freeze Payment**. The booking and payment become `disputed` until an admin releases payment, issues a partial refund, or refunds the hirer in full.
9. If the helper cancels or is reported as a no-show before PIN check-in, the held payment is refunded and the helper's reliability stats are updated. Hirer-initiated cancellations do not penalize the helper.
10. Both people can leave a 1–5 star rating and review.

## Locations

Profiles, helper listings, and bookings use **country (ISO 3166-1 code)**, **city / town / region**, and **postal code**. Category and helper screens can filter by country and city. The country selector is searchable and includes every ISO country. Helper rates use that country's currency.

## $0.99 USD/month membership

Membership is **$0.99 USD/month + applicable taxes and any legally required fees** for everyone. Bunny does not convert that fee into £0.99, €0.99, or R0.99. Stripe Checkout charges the $0.99 USD base price with Stripe Tax in exclusive mode, so applicable taxes and legally required fees are added on top. The member's card or bank handles conversion. Set `MEMBERSHIP_PRICE_CENTS` to change the fee; the default is `99`.

The only membership payment path is **Pay $0.99/month in-app**. Stripe accepts cards, bank accounts, Apple Pay, Google Pay, Cash App Pay, and other automatic payment methods enabled on the Stripe account. Anyone who pays through Bunny becomes an active member automatically and immediately. There is no manual approval step.

### Live Stripe Checkout

Add Stripe keys to enable live Checkout:

```bash
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

`STRIPE_PRICE_ID` defaults to the sandbox membership Price `price_1UqLYxRtVH6lDm1ardmAZLaA`. The live Price ID is `price_1UqLYz2OgjJbh1wBgIyjMMxS`. While the live fee is $0.99, Membership Checkout uses that catalog Price. If `MEMBERSHIP_PRICE_CENTS` is changed, Checkout bills the live amount with inline `price_data`. Checkout omits a fixed `payment_method_types` list so Stripe can offer cards, wallets, bank accounts, Cash App Pay, and other methods enabled on the account.

Point a webhook at `POST /api/webhooks/stripe` for `checkout.session.completed` and `invoice.paid`. After Checkout returns, the web app also calls `GET /api/membership/stripe/verify?session_id=...` so membership activates even before the webhook arrives.

### Local test / demo checkout

When `STRIPE_SECRET_KEY` is unset, Membership uses instant in-app checkout. Choose a saved card, bank account, or Cash App Pay method (or a quick demo option) and tap **Pay $0.99 and activate**. Membership becomes active immediately. `DEMO_MEMBERSHIP=true` is the local default.

### Mobile App Store / Google Play membership billing

Job bookings stay on Stripe Protected Payment. The mobile Membership screen uses a pluggable Store Billing adapter for the $0.99/month fee:

- Set `EXPO_PUBLIC_REVENUECAT_API_KEY` to enable Apple In-App Purchase / Google Play Billing through RevenueCat.
- Point RevenueCat or store webhooks at `POST /api/webhooks/store-billing` and set `STORE_BILLING_WEBHOOK_SECRET`.
- Optional `REVENUECAT_API_KEY` lets the API sync subscriber status after purchase.
- When the key is unset, Membership falls back to web checkout or local test mode.

### Optional Checkr background checks

Helpers can complete Stripe Identity for a Verified badge and an optional background check for a **Background Checked** badge. `POST /api/verification/background-check` uses `CHECKR_API_KEY` when set, and simulates a clear result in local test mode when it is unset. Point Checkr webhooks at `POST /api/webhooks/checkr`. The owner can grant or remove the badge in Command Center.

### Owner Command Center

1. Sign in as `admin@bunny.app` / `password123`.
2. Open **Command Center**.
3. Use **Overview** for live totals, Protected Payment holds, refunds, recent activity, and the Treasury Vault summary: **Held in Vault (Available)**, **Total Collected**, and **Total Withdrawn to Bank**.
4. Use **Users & Members** to search accounts, grant or revoke membership, toggle Top Bunny / Verified, toggle Background Checked, suspend accounts, and toggle admin role.
5. Use **Bookings & Payments** to inspect PIN check-in, proof photos, chat, and owner overrides: freeze, force-release, full refund, partial refund, or cancel. Click a photo to open a full-size lightbox.
6. Use **Photos** to review every uploaded picture across the platform, with thumbnails, uploader, booking, photo type (`Completion Proof` or `Dispute Evidence`), timestamp, retention date, legal hold, lightbox zoom, **Approve & Release**, **Freeze Payment**, **Hide from users**, and **Purge Expired Photos**. Photos stay for 180 days by default, or longer while a legal hold is active.
7. Use **Disputes** to review both sides’ photos and chat, then **Release to Helper**, **Partial Refund**, or **Full Refund to Hirer** with a resolution note.
8. Use **Moderation** to remove spam custom jobs, custom services, or reviews. Removing a review updates helper rating averages automatically.
9. Use **Settings** to change the live membership price, sign-off window, signup availability, announcement banner, photo retention days, and job categories. Changes apply immediately through `/api/meta` and Stripe Checkout.
10. In **Settings**, review **Bunny Holding Balance (Treasury Vault)**. Every paid membership fee credits the vault immediately, even if no owner bank is linked. The vault shows **Held in Vault (Available)**, **Total Collected**, **Total Withdrawn to Bank**, a **Hold Payouts in Vault** toggle, and a chronological **Holding Vault Ledger** of membership deposits and bank withdrawals. Hold turns on automatically when no primary bank is connected. After a bank is linked, withdraw the full holding balance or a custom partial amount. In live Stripe mode, holding payouts in the vault corresponds to Stripe manual payouts: membership funds sit safely in the Stripe Balance until the owner withdraws them.
11. In **Settings**, manage **Owner Payout Bank Accounts**: add a masked bank account, set a primary account, review membership revenue balance, and **Transfer to Primary Bank**. Live Stripe mode opens Stripe Dashboard payout bank setup. Bunny stores only last 4 digits and a token.
12. Use **Audit Log** to review every owner action, including photo hides, legal holds, expired photo purges, bank account changes, vault hold changes, and membership revenue withdrawals.

Payments do not wait for admin approval.

## In-app booking payments and helper payouts

Booking money is separate from the $0.99 USD membership. A London booking can be priced in GBP while membership stays $0.99 USD.

1. Hirers save a payment method in **Wallet**: demo card, **Link Bank Account**, Cash App Pay, or Stripe card / local bank methods when keys are present.
2. Helpers activate a payout account: **Link Bank Account for Payouts** in demo mode, or Stripe Connect Express onboarding (which collects a bank account for payouts).
3. When a member books a helper, Bunny holds the agreed amount as a Protected Payment in the `JobPayment` ledger (`held_in_escrow`) in the helper's currency.
4. The Protected Payment stays held until you approve: the helper checks in with the arrival PIN, uploads completion proof photos, and the hirer signs off. Only then does Bunny release payment to the helper (`released`).
5. If the helper has not finished payout setup, a signed-off Protected Payment stays held until the payout account is active.
6. If the helper declines, cancels, or is a no-show, Bunny refunds the hold. An open dispute freezes payout until admin resolution.

When `STRIPE_SECRET_KEY` is empty, the whole booking-payment flow runs in local demo/test mode against SQLite. No real charges are made.

When Stripe is configured, booking PaymentIntents use the booking currency and `automatic_payment_methods`, so international hirers can pay with cards and other methods enabled on the Stripe account.

### Stripe Connect setup

1. Enable Connect in the Stripe Dashboard and choose Express accounts.
2. Set `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY`. `STRIPE_CONNECT_COUNTRY` is only a fallback; Bunny creates each Express account with the helper's ISO country code.
3. `STRIPE_CONNECT_CLIENT_ID` is optional for this Express Account Link flow.
4. Helpers tap **Connect Stripe Express payouts** in Wallet. Bunny creates an Express account for that helper's country and opens Stripe onboarding.
5. On booking, Bunny can create a PaymentIntent. After hirer sign-off, it captures the payment and transfers the booking amount to the helper's connected account.

### Bank linking

Hirers can pay from a local bank account. Helpers can receive payouts to a bank in their country.

Supported demo rails:

- United States: ACH
- United Kingdom: sort code / account
- EU / SEPA countries: IBAN / SEPA
- Canada: EFT
- Other countries, including South Africa, Australia, Mexico, Nigeria, Kenya, and Brazil: local bank transfer metadata

**Demo / local mode** (no Stripe keys):

1. Sign in as a member and open **Wallet**.
2. Under Payment methods, use **Link Bank Account**. Enter country, bank name, account type, and last 4 digits only.
3. Under Payouts, use **Link Bank Account for Payouts** with the same display fields.
4. Bunny never asks for or stores routing numbers, sort codes, IBANs, transit numbers, or full account numbers. Demo records keep a token plus display metadata (`bankName`, `country`, `rail`, `accountType`, `last4`).

**Live Stripe mode**:

1. In the Stripe Dashboard, enable cards plus the bank methods you need: ACH Direct Debit (`us_bank_account`) and Financial Connections, Bacs Direct Debit, SEPA Direct Debit, and Canadian pre-authorized debits. Enable Cash App Pay, Apple Pay, and Google Pay if you want those wallets.
2. Keep Connect Express enabled so helpers can attach a payout bank during onboarding.
3. Hirers tap **Link Bank Account**. Bunny creates a Checkout setup session with the bank method for the user's country.
4. After Checkout, the webhook stores the Stripe payment method id plus bank name, country, rail, and last 4. Raw account numbers stay with Stripe.
5. Helpers tap **Connect Stripe Express payouts**. After onboarding, Bunny refreshes the connected account and shows the linked bank name and last 4 on Wallet.

## Production database

Local development uses SQLite:

```
DATABASE_URL="file:./dev.db"
```

Production on Cloudflare uses D1 database `bunny-db`. Apply `migrations/0001_init.sql` with Wrangler. Local Node can still use Postgres by setting `DATABASE_URL` to a `postgresql://` connection string; `apps/api/scripts/sync-prisma-provider.mjs` switches the Prisma provider automatically.

On the `bunny-api` Worker, photo uploads use the native `UPLOADS` R2 binding for bucket `bunny-uploads`. Local Node still uses disk, or S3-compatible R2 keys when those are set. See `DEPLOY_CLOUDFLARE.md` for the Pages, Worker, D1, and R2 launch checklist.

## Scripts

```bash
npm run dev          # API + web
npm run dev:mobile   # Expo
npm test             # API tests
npm run typecheck    # shared, API, web, mobile
npm run build        # API, web, and mobile production builds
npm run worker:build # Bundle bunny-api to dist-worker without deploying
```

## Deployment notes

- Deploy the API as Cloudflare Worker `bunny-api` with D1 binding `DB`, R2 binding `UPLOADS`, and Worker secrets for `JWT_SECRET`, Stripe, admin, and Resend.
- Apply `migrations/0001_init.sql` to D1 database `bunny-db`.
- Point `STRIPE_WEBHOOK_SECRET` at the live webhook endpoint.
- Build the web app with `VITE_API_URL=https://bunny-api.kaleemraffay.workers.dev` and deploy `apps/web/dist` to Cloudflare Pages project `bunny-web`.
- Build the Expo app with `EXPO_PUBLIC_API_URL` set to the same API origin.
- Never commit real Stripe, Resend, or R2 secrets. Use `.env.example` and `.env.production.example` as templates.
- Legal pages live at `/terms`, `/privacy`, and `/safety`. Signup requires agreement to the Terms and Privacy Policy.
