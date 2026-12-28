# Bunny

Live web app: **[https://playbunny.app](https://playbunny.app)**

Bunny is a worldwide marketplace for local helpers, everyday jobs, and Dating. Compared with TaskRabbit, Thumbtack, and Angi, Bunny is built around a simpler deal:

- **$0 job fees, $0 lead fees, and no minimum hours**
- **Free to join and post** jobs or services for both hirers and workers, with free match notifications when a worker or employer is available
- **$0.99/month (+ applicable tax)** membership to unlock user-to-user messaging, sending/accepting offers, and hiring
- **Protected Payment** release with a 4-digit arrival PIN check-in, completion proof photos, hirer sign-off, and dispute freeze
- **37 worldwide job categories**, a separate Dating tab, a county-filterable Worker Job Board, optional Checkr background checks for workers, and in-app account deletion
- **Buy & Sell Marketplace** at `/marketplace`: $0 listing fees, $0 seller commissions, $0 paid boosts, and at least 3 photos required on every listing
- **Owner Control Center** with overview metrics, a unified reports queue, member enforcement, bookings, services, Marketplace orders, payments, Dating moderation while Dating stays paused, and a filterable audit log
- **Bunny Desk** in the top bar for 24/7 Support, HR, Management, and Operations questions, with owner escalation when a person needs to review the case

Legal pages: [Terms](https://playbunny.app/terms), [Community Guidelines](https://playbunny.app/guidelines), [Privacy](https://playbunny.app/privacy), and [Safety](https://playbunny.app/safety).

## Architecture

This repo is a monorepo:

| Path | Role |
| --- | --- |
| `apps/web` | React + Vite web app, deployed to Cloudflare Pages at [playbunny.app](https://playbunny.app) |
| `apps/mobile` | Expo app for iOS, Android, and mobile web |
| `apps/api` | Express + Prisma API |
| `packages/shared` | Shared types, categories, and validators |

Production runs on Cloudflare:

- **Pages** serves the web app
- **Workers** runs the API at [https://api.playbunny.app](https://api.playbunny.app)
- **D1** stores marketplace data (`bunny-db`)
- **R2** stores booking photos (`bunny-uploads`)

Payments use Stripe: Checkout for the $0.99/month membership, and Connect plus Protected Payment for job bookings. Local development uses SQLite and demo checkout when Stripe keys are blank.

See [DEPLOY_CLOUDFLARE.md](./DEPLOY_CLOUDFLARE.md) for the production checklist.

## Local setup

Requirements: Node 22+ and npm.

```bash
cp .env.example apps/api/.env
npm install
npm run db:setup
npm run dev
```

Use only the placeholders in `.env.example`. Never commit real secrets.

- API: http://localhost:4000
- Web: http://localhost:5173

The seed script fills every category with helpers across the Americas, Europe, Africa, the Middle East, Asia, and Australia, plus custom services, custom job requests, a pending booking, and sample payments.

### Demo accounts

Password for every seeded account: `password123`

| Email | Role |
| --- | --- |
| `admin@bunny.app` | Owner / admin |
| `maya@bunny.app` | Austin hirer, active member |
| `olivia@bunny.app` | London hirer, active member |
| `lerato@bunny.app` | Cape Town hirer, active member |
| `chioma@bunny.app` | Lagos hirer, active member |
| `jordan@bunny.app` | Austin helper, active member |
| `priya@bunny.app` | Austin helper for cleaning and assistant work |
| `luis@bunny.app` | Austin helper for tech help and handyman repairs |
| `casey@bunny.app` | Austin helper for painting and plumbing/electrical basics |
| `riley@bunny.app` | Austin helper for pets, car wash, and errands |
| `morgan@bunny.app` | Austin helper for tutoring and event help |
| `sam@bunny.app` | Free account: can join, post, and receive match notifications |
| `alex@bunny.app` | Free account ready to start the $0.99/month membership |
| `emma@bunny.app` | London helper, GBP rates |
| `naledi@bunny.app` | Cape Town helper, ZAR rates |
| `chinedu@bunny.app` | Lagos helper, NGN rates |

### Mobile

```bash
npm run dev:api
npm run dev:mobile
```

Scan the QR code with Expo Go, or press `i` / `a` for a simulator. On a physical phone, set `EXPO_PUBLIC_API_URL` to your computer's LAN IP, for example `http://192.168.1.20:4000`. Android emulators usually use `http://10.0.2.2:4000`.

## How Bunny works

Hirers browse 37 job categories, compare nearby helpers, or post a custom job request. Dating is a separate social tab for meeting people and is not part of paid Jobs or Custom Requests. Dating profiles can include up to 6 photos, a primary photo, intent tags such as Coffee / Casual Date, Long-Term Dating, Activity Date, and Friends First, interests, and conversation prompts. Dating is 18+ only. Anyone can join, confirm a full date of birth, create a Dating profile, browse, like without a daily cap, rewind a pass, switch counties or cities, see who liked them, and get match notifications for free. Intro notes and private-chat messages use membership. Profiles show recent activity and sort by freshness and location. There are no paid boosts, super-likes, or Gold tiers. A $0.99/month (+ applicable tax) membership unlocks messaging and connecting. See the Community Guidelines for Dating conduct rules. Workers list services, browse the Job Board, and filter open jobs by county, country, city, and category.

Anyone can join and post for free. Free hirers and workers still get in-app and email match notifications when a helper is available or an employer wants to hire. Contact details stay hidden. Membership unlocks messaging, offers, and hiring.

There are no minimum hours. Hirers and helpers can agree on a flat job price or a flexible duration. Checkout shows the agreed job price plus a `$0 Bunny service fee`.

Phone numbers, emails, and outside contact or payment links are blocked in posts, listings, bios, offer notes, and pre-hire chat.

### Protected Payment

1. A member books a helper or accepts an offer.
2. Bunny holds the job amount as a Protected Payment until the hirer approves.
3. The helper checks in with a 4-digit arrival PIN.
4. The helper uploads completion proof photos.
5. The hirer inspects the work and signs off to release payment.
6. A dispute freezes the payment until the owner resolves it.

Users can delete their account from Profile settings.

### Optional Checkr background checks

Workers can complete an optional Checkr background check for a Background Checked badge. Hirers do not use Checkr. Leave `CHECKR_API_KEY` blank locally to simulate a clear result.

## Membership and Stripe

Membership is **$0.99 USD/month + applicable taxes and any legally required fees**. Stripe Checkout charges the USD base price with tax in exclusive mode. Set `MEMBERSHIP_PRICE_CENTS` to change the fee; the default is `99`.

When `STRIPE_SECRET_KEY` is unset, local membership and booking payments run in demo mode. With Stripe keys:

```bash
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

Point Stripe webhooks at `POST /api/webhooks/stripe`. Job bookings stay on Stripe Protected Payment. Mobile membership can use RevenueCat store billing when `EXPO_PUBLIC_REVENUECAT_API_KEY` is set; otherwise Membership falls back to web checkout.

## Scripts

```bash
npm run dev          # API + web
npm run dev:mobile   # Expo
npm test             # API tests
npm run typecheck    # shared, API, web, mobile
npm run build        # shared, API, web, and mobile production builds
npm run worker:build # Bundle the API Worker without deploying
```

## Production notes

- Web: [https://playbunny.app](https://playbunny.app)
- API: [https://api.playbunny.app](https://api.playbunny.app)
- Copy production values from `.env.production.example` and set Worker secrets with Wrangler
- Apply every file in `migrations/` to D1 database `bunny-db`
- Never commit `.env`, `.env.local`, database files, private keys, or live API keys
