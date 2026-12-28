# Bunny Owner Control Center

This note records the operator capabilities chosen for Bunny’s owner Control Center and why they belong in a marketplace + jobs/services + dating product.

## Research takeaways

Best-in-class operator consoles (Stripe Dashboard, Shopify admin, Airbnb/Etsy/TaskRabbit/Thumbtack ops, Tinder/Hinge/Bumble trust queues, Discord/Reddit moderation, Retool/Forest Admin patterns) share the same operating model:

1. **Work queues, not raw tables.** Reports, disputes, payouts, and verifications are queues with status, severity, assignment, and a next action.
2. **One dossier per member.** Operators need identity, listings, jobs, bookings, payments, reports, warnings, and session state in one place before they warn, suspend, ban, or delete.
3. **Graduated enforcement.** Warn first when possible, then time-boxed suspension, then permanent ban. Every step needs a reason and an audit record.
4. **Server-side enforcement.** A suspended or banned member must be blocked at login and on write actions, with a clear message.
5. **Money actions stay explicit.** Refunds, cancellations, and payout holds use confirmations. Pricing stays locked unless the owner intentionally changes product policy.
6. **Evidence stays attached.** Reported threads, listing photos, and dispute notes remain available to the reviewer and are written to the audit log when opened.
7. **Keyboard-speed review.** Search, filters, split-view queues, and in-place updates keep the owner from reloading the page after every action.

## Capabilities chosen

| Area | What the Control Center does | Why |
| --- | --- | --- |
| Overview | Users, signups, active members, membership revenue, open reports, disputes, pending payouts, jobs, bookings, listings, services, held payments, with 7/30/90/all ranges | Owners need a live health check before they open a queue |
| Reports | Unified queue across members, jobs, services, listings, messages, reviews, Dating, and Marketplace; filter by status/type/severity; assign, note, resolve, dismiss, escalate, warn, remove content, suspend, ban | The previous console split Dating and Marketplace reports and had no member/job/service report path |
| Members | Search, dossier, warn, suspend with duration, unsuspend, ban/block, unban, delete with payout/dispute 409 lock, force logout, verify email, password reset, verified badge, complimentary or cancelled membership, profile edits, bulk suspend | The owner could not reliably restrict or inspect members from one screen |
| Bookings / jobs | List, filter, hide/unpublish, edit status, mark complete, cancel, refund, delete | Jobs and bookings are the core marketplace loop |
| Services offered | List every helper service, hide/unpublish, edit, remove | Custom-only moderation left catalog services unmanaged |
| Marketplace | Existing listing/report tools plus order view, cancel, refund | Orders and Protected Payment need the same operator path as jobs |
| Payments | Job, Marketplace, and membership rows with refund confirms | Money movement must be reviewable without leaving the console |
| Messages | Reported threads only, with audit on open | Private messages stay private unless a report requires review |
| Dating | Profiles, photos, and reports remain reviewable while Dating stays paused (`datingEnabled=false`) | Dating is off for members; moderation data is preserved |
| Settings | Read-only $0.99 membership, announcement banner, kill switches, Dating toggle only after confirm | Pricing and Dating visibility are high-impact controls |
| Audit log | Filter by action, target, and text | Every admin write records who, what, when, target, and reason |

## Enforcement rules

- Suspended members cannot sign in or use authenticated write routes. Timed suspensions lift automatically after `suspendedUntil`.
- Banned members stay blocked until an owner unbans them.
- Force logout increments `tokenVersion`, which invalidates existing sessions.
- Hidden services and unpublished jobs disappear from public boards immediately.
- Account deletion stays blocked with HTTP 409 while payouts, held payments, or disputes are pending.

## Expanded operator platform

The Control Center also includes staff roles and 2FA, support tickets, appeals, broadcasts, verification, fraud/blocklists, auto-moderation, review moderation, catalog/CMS, promos, analytics/CSV export, system health, privacy requests, owner alerts, handoff/PIN/escrow controls, Connect payout status and holds, dispute/chargeback evidence, finance reports, safety/legal queues with SLA timers, media library, growth/waitlist/featuring, geography and translations, mobile push/version notes, backups and scheduled jobs, moderator SLAs, feedback/NPS/changelog, and integration health that never displays secret values. Preview-as-user, entity timelines, command palette, dark mode, and a mobile-usable layout are part of the console.

Additional standard capabilities added after review: saved restore points, scheduled broadcasts, auto-unsuspend when a timed suspension ends, and read-only preview of a member’s public jobs, services, and listings.

## Scope checklist

Items 1–30 are additions on top of the original brief. Nothing in either list is optional. Status is updated as each stacked PR lands.

### Original brief (core)

| Item | Capability | PR | Status |
| --- | --- | --- | --- |
| Core | Overview dashboard with 7d / 30d / 90d / all | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Unified reports / moderation queue with filters, assignment, notes, and actions | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Message moderation for reported threads, with audit on open | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Dating moderation while Dating stays paused | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Feature flags and settings, locked $0.99 membership, Dating confirm | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Full audit log | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Global search and command palette | [#37](https://github.com/RaffayKal/Bunny/pull/37) Core moderation | Implemented |
| Core | Members dossier plus server-side suspend / ban / delete enforcement | [#38](https://github.com/RaffayKal/Bunny/pull/38) Members | Implemented |
| Core | Bulk member actions | [#38](https://github.com/RaffayKal/Bunny/pull/38) Members | Implemented |
| Core | Bookings, jobs, and services list / hide / complete / cancel / remove | [#40](https://github.com/RaffayKal/Bunny/pull/40) Bookings and services | Implemented |
| Core | Marketplace listings and orders, cancel and refund | [#40](https://github.com/RaffayKal/Bunny/pull/40) Bookings and services | Implemented |
| Core | Payments list and refunds | [#41](https://github.com/RaffayKal/Bunny/pull/41) Payments | Implemented |
| Core | Zero-refresh Control Center UI, mobile layout, dark mode | [#37](https://github.com/RaffayKal/Bunny/pull/37)–[#43](https://github.com/RaffayKal/Bunny/pull/43) | Implemented |

### Additions 1–30

| # | Capability | PR | Status |
| --- | --- | --- | --- |
| 1 | Staff invitations, RBAC, admin TOTP 2FA, session tracking and revocation | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 2 | Support inbox, replies, canned responses, status and assignment | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 3 | Appeals queue for suspended or banned members | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 4 | In-app and email notices to one user, a segment, or everyone | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 5 | Verification and identity review queue | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 6 | Fraud and risk: multi-account signals, blocklists, watchlist, tags | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 7 | Auto-moderation rules for banned words, links, and phones | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 8 | Reviews and ratings moderation | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 9 | Catalog and taxonomy management | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 10 | CMS for homepage, FAQ, legal pages, and email templates | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 11 | Promotions and membership ops | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 12 | Analytics and CSV export | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 13 | System health, webhook replay, maintenance mode, min app version | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 14 | Privacy export / deletion queue, user data export, legal hold | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 15 | Owner alerts | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 16 | Saved views, bulk actions, undo | [#42](https://github.com/RaffayKal/Bunny/pull/42) Operator platform | Implemented |
| 17 | Handoffs and escrow: PIN status, reset, confirm, void, hold, release | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 18 | Payouts and Connect status, holds, failed payouts, ledger | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 19 | Disputes and chargebacks, evidence, deadlines, outcomes | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 20 | Taxes and finance reports by period | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 21 | Safety incidents, legal requests, evidence preservation, SLA timers | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 22 | Media library, flagged queue, bulk remove | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 23 | Growth: referrals, attribution, featuring, waitlist | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 24 | Geography, currency / locale, translation strings | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 25 | Mobile push history, version adoption, min version, banners | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 26 | D1 backup / restore points, scheduled actions, background jobs | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 27 | Response-time SLAs, moderator stats, escalation rules | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 28 | Feedback inbox, NPS / surveys, changelog publishing | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 29 | Integration health with status only, never secret values | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |
| 30 | Preview as user, entity timelines, cross-links, dark mode, mobile console | [#43](https://github.com/RaffayKal/Bunny/pull/43) Platform ops | Implemented |

QA steps for every admin action live in `docs/qa-admin-control-center.md`.

## Out of scope on purpose

- Dating stays paused unless the owner confirms a visibility change.
- Membership remains $0.99/month and marketplace/job fees remain $0.
- Reviewers never impersonate a member. The dossier is an owner view only.
- Background checks, two-person approval, admin IP allowlists, login-anomaly alerts, per-user trust scores, and A/B testing are not part of this Control Center.
