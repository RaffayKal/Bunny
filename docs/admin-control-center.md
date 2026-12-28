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
| Core | Overview dashboard with 7d / 30d / 90d / all | PR 1 Core moderation | Implemented |
| Core | Unified reports / moderation queue with filters, assignment, notes, and actions | PR 1 Core moderation | Implemented |
| Core | Message moderation for reported threads, with audit on open | PR 1 Core moderation | Implemented |
| Core | Dating moderation while Dating stays paused | PR 1 Core moderation | Implemented |
| Core | Feature flags and settings, locked $0.99 membership, Dating confirm | PR 1 Core moderation | Implemented |
| Core | Full audit log | PR 1 Core moderation | Implemented |
| Core | Global search and command palette | PR 1 Core moderation | Implemented |
| Core | Members dossier plus server-side suspend / ban / delete enforcement | PR 2 Members | Implemented |
| Core | Bulk member actions | PR 2 Members | Implemented |
| Core | Bookings, jobs, and services list / hide / complete / cancel / remove | PR 3 Bookings and services | Implemented |
| Core | Marketplace listings and orders, cancel and refund | PR 3 Bookings and services | Implemented |
| Core | Payments list and refunds | PR 4 Payments | Implemented |
| Core | Zero-refresh Control Center UI, mobile layout, dark mode | PR 1 Core moderation | Implemented |

### Additions 1–30

| # | Capability | PR | Status |
| --- | --- | --- | --- |
| 1 | Staff invitations, RBAC, admin TOTP 2FA, session tracking and revocation | PR 5 Operator platform | Implemented |
| 2 | Support inbox, replies, canned responses, status and assignment | PR 5 Operator platform | Implemented |
| 3 | Appeals queue for suspended or banned members | PR 5 Operator platform | Implemented |
| 4 | In-app and email notices to one user, a segment, or everyone | PR 5 Operator platform | Implemented |
| 5 | Verification and identity review queue | PR 5 Operator platform | Implemented |
| 6 | Fraud and risk: multi-account signals, blocklists, watchlist, tags | PR 5 Operator platform | Implemented |
| 7 | Auto-moderation rules for banned words, links, and phones | PR 5 Operator platform | Implemented |
| 8 | Reviews and ratings moderation | PR 5 Operator platform | Implemented |
| 9 | Catalog and taxonomy management | PR 5 Operator platform | Implemented |
| 10 | CMS for homepage, FAQ, legal pages, and email templates | PR 5 Operator platform | Implemented |
| 11 | Promotions and membership ops | PR 5 Operator platform | Implemented |
| 12 | Analytics and CSV export | PR 5 Operator platform | Implemented |
| 13 | System health, webhook replay, maintenance mode, min app version | PR 5 Operator platform | Implemented |
| 14 | Privacy export / deletion queue, user data export, legal hold | PR 5 Operator platform | Implemented |
| 15 | Owner alerts | PR 5 Operator platform | Implemented |
| 16 | Saved views, bulk actions, undo | PR 5 Operator platform | Implemented |
| 17 | Handoffs and escrow: PIN status, reset, confirm, void, hold, release | PR 6 Platform ops | Scheduled |
| 18 | Payouts and Connect status, holds, failed payouts, ledger | PR 6 Platform ops | Scheduled |
| 19 | Disputes and chargebacks, evidence, deadlines, outcomes | PR 6 Platform ops | Scheduled |
| 20 | Taxes and finance reports by period | PR 6 Platform ops | Scheduled |
| 21 | Safety incidents, legal requests, evidence preservation, SLA timers | PR 6 Platform ops | Scheduled |
| 22 | Media library, flagged queue, bulk remove | PR 6 Platform ops | Scheduled |
| 23 | Growth: referrals, attribution, featuring, waitlist | PR 6 Platform ops | Scheduled |
| 24 | Geography, currency / locale, translation strings | PR 6 Platform ops | Scheduled |
| 25 | Mobile push history, version adoption, min version, banners | PR 6 Platform ops | Scheduled |
| 26 | D1 backup / restore points, scheduled actions, background jobs | PR 6 Platform ops | Scheduled |
| 27 | Response-time SLAs, moderator stats, escalation rules | PR 6 Platform ops | Scheduled |
| 28 | Feedback inbox, NPS / surveys, changelog publishing | PR 6 Platform ops | Scheduled |
| 29 | Integration health with status only, never secret values | PR 6 Platform ops | Scheduled |
| 30 | Preview as user, entity timelines, cross-links, dark mode, mobile console | PR 6 Platform ops | Scheduled |

QA steps for every admin action live in `docs/qa-admin-control-center.md`.

## Out of scope on purpose

- Dating stays paused unless the owner confirms a visibility change.
- Membership remains $0.99/month and marketplace/job fees remain $0.
- Reviewers never impersonate a member. The dossier is an owner view only.
- Background checks, two-person approval, admin IP allowlists, login-anomaly alerts, per-user trust scores, and A/B testing are not part of this Control Center.
