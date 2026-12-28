# Control Center QA checklist

Run at least 70 real-world cycles in each area: reports, members, bookings/jobs/services, marketplace, and payments. Record pass/fail for every action.

## Reports
| Action | Expected result |
| --- | --- |
| Open Reports with status Open | Only open reports appear, newest/highest severity first |
| Filter by type user/job/service/listing/message | Queue narrows to that type |
| Open a report | Reporter, reported member, evidence, history, and notes load in place |
| Assign to me | Status becomes in review and assignee is the owner |
| Add internal note | Note appears without reload |
| Resolve with reason | Status resolved, audit row written |
| Dismiss with reason | Status dismissed, audit row written |
| Escalate with reason | Status escalated |
| Warn from report | Warning count increases, report resolved |
| Remove content | Target hidden or removed, report resolved |
| Suspend from report | Member cannot sign in, report resolved |
| Ban from report | Member sees banned message, report resolved |
| File a member/job report from the public app | New open report appears in the queue |

## Members
| Action | Expected result |
| --- | --- |
| Search by name/email/city | Matching members only |
| Open dossier | Jobs, services, bookings, payments, reports, warnings, notes |
| Edit profile | Name/city/bio update in place |
| Warn with reason | Warning stored and listed |
| Suspend with duration and reason | Sign-in blocked with suspension message |
| Unsuspend | Member can sign in again |
| Ban with reason | Sign-in blocked with banned message |
| Unban | Member can sign in again |
| Force logout | Existing session token returns 401 |
| Verify email | emailVerified becomes true |
| Send password reset | Reset email queued |
| Toggle verified badge | Badge state flips |
| Comp / cancel membership | Membership status updates |
| Delete with DELETE + reason | Account removed unless payout/dispute/legal hold returns 409 |
| Bulk suspend | Selected members suspended |
| Preview as user | Read-only public jobs/services/listings shown |
| Submit appeal while restricted | Appeal appears in Appeals queue without granting app access |

## Bookings / jobs / services
| Action | Expected result |
| --- | --- |
| Filter bookings by status | Matching jobs only |
| Open booking | Parties, payment, messages, PIN |
| Hide/unpublish job | Job disappears from public board |
| Unhide job | Job returns to public board |
| Mark complete | Status completed |
| Cancel booking | Status cancelled, refund if held |
| Refund | Payment refunded |
| Remove job with DELETE confirm | Job gone |
| List services | Catalog and custom services |
| Hide service | Service disappears from Job Board |
| Unhide service | Service returns |
| Remove service | Service deleted |

## Marketplace
| Action | Expected result |
| --- | --- |
| List orders | Buyer, seller, status, amount |
| Open order | Messages and payment |
| Cancel order | Status cancelled |
| Refund order | Payment refunded |
| Remove/restore listing from More tools | Listing status updates in place |
| Resolve marketplace report | Report leaves open queue |

## Payments
| Action | Expected result |
| --- | --- |
| List job, marketplace, membership payments | Rows with status and parties |
| Refund job/marketplace payment after confirm | Status refunded |
| Hold/release/refund escrow from Handoffs | Payment status changes |
| Reset/confirm/void PIN | PIN or handoff state updates |
| Hold/release seller payouts | payoutHold flips |
| Submit chargeback evidence | Case status evidence_submitted |
| Finance report 30 days | Revenue, GMV, refunds, $0 fees |

## Other operator areas
Staff invite, 2FA setup, ticket reply, broadcast preview/send, verification queue, fraud blocklist, auto-mod rule, review hide/reply, catalog item, CMS save, promo create, analytics export, health toggle, privacy fulfill, alert read, safety incident, legal request, media list, waitlist, translation, push send, backup, run due jobs, SLA board, changelog publish, integrations status. Each must update the UI in place and write an audit row for writes.
