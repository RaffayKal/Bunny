import crypto from "node:crypto";
import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";
import { HttpError } from "./http.js";
import { STAFF_ROLES, type StaffRole } from "./permissions.js";
import { generateTotpSecret, totpUri, verifyTotp } from "./totp.js";
import { sendEmail } from "./email.js";
import { env } from "../env.js";
import { sendOwnerBroadcast, type BroadcastAudience } from "./broadcast.js";
import { hashToken, createRawToken } from "./tokens.js";
import { unbanUser, unsuspendUser } from "./adminControl.js";
import { emitOwnerAlert } from "./risk.js";

function requireText(value: string | undefined, message: string) {
  const text = value?.trim() || "";
  if (text.length < 2) throw new HttpError(400, message);
  return text;
}

export async function listStaff() {
  const staff = await prisma.user.findMany({
    where: { isAdmin: true },
    orderBy: { createdAt: "asc" },
  });
  const invites = await prisma.staffInvite.findMany({ where: { acceptedAt: null }, orderBy: { createdAt: "desc" } });
  return {
    staff: staff.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.staffRole || "owner",
      totpEnabled: user.totpEnabled,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    })),
    invites: invites.map((invite) => ({
      id: invite.id,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt.toISOString(),
    })),
  };
}

export async function inviteStaff(admin: User, email: string, role: string) {
  if (!(STAFF_ROLES as readonly string[]).includes(role) || role === "owner") {
    throw new HttpError(400, "Choose admin, moderator, support, finance, or read-only");
  }
  const token = createRawToken();
  const invite = await prisma.staffInvite.create({
    data: {
      email: email.toLowerCase(),
      role,
      tokenHash: hashToken(token),
      invitedById: admin.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  const link = `${env.appUrl}/admin?invite=${token}`;
  await sendEmail({
    to: invite.email,
    subject: "You are invited to the Bunny Control Center",
    text: `You were invited as ${role}. Open this link to accept:\n${link}\nThis invite expires in 7 days.`,
  });
  await writeAuditLog({ actorId: admin.id, action: "invite_staff", targetType: "staff", targetId: invite.id, details: `${email} as ${role}` });
  return { invite: { id: invite.id, email: invite.email, role: invite.role }, token };
}

export async function acceptStaffInvite(user: User, token: string) {
  const invite = await prisma.staffInvite.findFirst({
    where: { tokenHash: hashToken(token), acceptedAt: null, expiresAt: { gt: new Date() } },
  });
  if (!invite) throw new HttpError(400, "This staff invite is invalid or expired");
  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    throw new HttpError(403, "Sign in with the invited email to accept this invite");
  }
  await prisma.user.update({ where: { id: user.id }, data: { isAdmin: true, staffRole: invite.role } });
  await prisma.staffInvite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
  return { ok: true, role: invite.role };
}

export async function updateStaffRole(admin: User, userId: string, role: string) {
  if (admin.staffRole && admin.staffRole !== "owner" && admin.staffRole !== "admin" && admin.staffRole !== "") {
    throw new HttpError(403, "Only owners and admins can change staff roles");
  }
  if (!(STAFF_ROLES as readonly string[]).includes(role)) throw new HttpError(400, "Unknown role");
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");
  if (user.id === admin.id && role !== "owner") throw new HttpError(400, "You cannot remove your own owner role");
  await prisma.user.update({
    where: { id: userId },
    data: { isAdmin: true, staffRole: role, tokenVersion: role === "readonly" ? user.tokenVersion : user.tokenVersion },
  });
  await writeAuditLog({ actorId: admin.id, action: "update_staff_role", targetType: "user", targetId: userId, details: role });
  return listStaff();
}

export async function revokeStaff(admin: User, userId: string) {
  if (userId === admin.id) throw new HttpError(400, "You cannot revoke your own staff access");
  await prisma.user.update({ where: { id: userId }, data: { isAdmin: false, staffRole: "", totpEnabled: false, totpSecret: "", tokenVersion: { increment: 1 } } });
  await prisma.adminSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await writeAuditLog({ actorId: admin.id, action: "revoke_staff", targetType: "user", targetId: userId, details: "Removed staff access" });
  return listStaff();
}

export async function beginTotpSetup(user: User) {
  const secret = generateTotpSecret();
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: secret, totpEnabled: false } });
  return { secret, uri: totpUri(user.email, secret) };
}

export async function confirmTotpSetup(user: User, code: string) {
  if (!user.totpSecret || !verifyTotp(user.totpSecret, code)) throw new HttpError(400, "That authentication code is not valid");
  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
  await writeAuditLog({ actorId: user.id, action: "enable_admin_2fa", targetType: "user", targetId: user.id, details: "Enabled authenticator 2FA" });
  return { ok: true };
}

export async function disableTotp(user: User, code: string) {
  if (!user.totpEnabled || !verifyTotp(user.totpSecret, code)) throw new HttpError(400, "That authentication code is not valid");
  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: false, totpSecret: "" } });
  await writeAuditLog({ actorId: user.id, action: "disable_admin_2fa", targetType: "user", targetId: user.id, details: "Disabled authenticator 2FA" });
  return { ok: true };
}

export async function listAdminSessions(userId: string) {
  const sessions = await prisma.adminSession.findMany({ where: { userId }, orderBy: { lastSeenAt: "desc" }, take: 40 });
  return {
    sessions: sessions.map((session) => ({
      id: session.id,
      ip: session.ip,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      lastSeenAt: session.lastSeenAt.toISOString(),
      revokedAt: session.revokedAt?.toISOString() ?? null,
    })),
  };
}

export async function revokeAdminSession(admin: User, sessionId: string) {
  const session = await prisma.adminSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new HttpError(404, "Session not found");
  await prisma.adminSession.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
  await prisma.user.update({ where: { id: session.userId }, data: { tokenVersion: { increment: 1 } } });
  await writeAuditLog({ actorId: admin.id, action: "revoke_admin_session", targetType: "session", targetId: sessionId, details: session.userId });
  return listAdminSessions(session.userId);
}

export async function recordAdminSession(user: User, ip: string, userAgent: string) {
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastLoginIp: ip } });
  if (!user.isAdmin) return;
  await prisma.adminSession.create({
    data: { userId: user.id, ip, userAgent: userAgent.slice(0, 240), tokenHint: crypto.randomBytes(3).toString("hex") },
  });
}

export async function listTickets(status?: string) {
  const tickets = await prisma.supportTicket.findMany({
    where: { status: status || undefined },
    include: { messages: { orderBy: { createdAt: "asc" } }, user: true },
    orderBy: { updatedAt: "desc" },
    take: 80,
  });
  return {
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      assignedToId: ticket.assignedToId,
      email: ticket.email || ticket.user?.email || "",
      name: ticket.name || ticket.user?.name || "",
      createdAt: ticket.createdAt.toISOString(),
      messages: ticket.messages.map((message) => ({
        id: message.id,
        body: message.body,
        fromStaff: message.fromStaff,
        createdAt: message.createdAt.toISOString(),
      })),
    })),
  };
}

export async function createTicket(opts: { user?: User | null; email: string; name: string; subject: string; body: string }) {
  const ticket = await prisma.supportTicket.create({
    data: {
      userId: opts.user?.id,
      email: opts.email,
      name: opts.name,
      subject: requireText(opts.subject, "Enter a subject"),
      messages: { create: { authorId: opts.user?.id, body: requireText(opts.body, "Enter a message"), fromStaff: false } },
    },
  });
  await emitOwnerAlert("support_ticket", "New support ticket", ticket.subject);
  return ticket;
}

export async function replyTicket(admin: User, ticketId: string, body: string, status?: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new HttpError(404, "Ticket not found");
  await prisma.supportTicketMessage.create({
    data: { ticketId, authorId: admin.id, body: requireText(body, "Enter a reply"), fromStaff: true },
  });
  const updated = await prisma.supportTicket.update({
    where: { id: ticketId },
    data: { status: status || "in_review", assignedToId: ticket.assignedToId || admin.id },
  });
  if (ticket.email) {
    await sendEmail({ to: ticket.email, subject: `Re: ${ticket.subject}`, text: body });
  }
  await writeAuditLog({ actorId: admin.id, action: "reply_ticket", targetType: "ticket", targetId: ticketId, details: body.slice(0, 180) });
  return updated;
}

export async function updateTicket(admin: User, ticketId: string, patch: { status?: string; assignedToId?: string; priority?: string }) {
  const updated = await prisma.supportTicket.update({ where: { id: ticketId }, data: patch });
  await writeAuditLog({ actorId: admin.id, action: "update_ticket", targetType: "ticket", targetId: ticketId, details: JSON.stringify(patch) });
  return updated;
}

export async function listCanned() {
  return { responses: await prisma.cannedResponse.findMany({ orderBy: { title: "asc" } }) };
}

export async function saveCanned(admin: User, title: string, body: string) {
  const row = await prisma.cannedResponse.create({ data: { title: requireText(title, "Enter a title"), body: requireText(body, "Enter a response") } });
  await writeAuditLog({ actorId: admin.id, action: "create_canned_response", targetType: "canned", targetId: row.id, details: title });
  return row;
}

export async function createAppeal(user: User, reason: string) {
  if (!user.suspended && !user.banned) throw new HttpError(400, "Only suspended or banned accounts can appeal");
  const existing = await prisma.accountAppeal.findFirst({ where: { userId: user.id, status: "open" } });
  if (existing) throw new HttpError(409, "You already have an open appeal");
  const appeal = await prisma.accountAppeal.create({ data: { userId: user.id, reason: requireText(reason, "Explain your appeal") } });
  await emitOwnerAlert("appeal", "New account appeal", user.email);
  return appeal;
}

export async function listAppeals(status?: string) {
  const appeals = await prisma.accountAppeal.findMany({
    where: { status: status || undefined },
    include: { user: true },
    orderBy: { createdAt: "desc" },
  });
  return {
    appeals: appeals.map((appeal) => ({
      id: appeal.id,
      reason: appeal.reason,
      status: appeal.status,
      decisionNote: appeal.decisionNote,
      createdAt: appeal.createdAt.toISOString(),
      user: { id: appeal.user.id, name: appeal.user.name, email: appeal.user.email, suspended: appeal.user.suspended, banned: appeal.user.banned },
    })),
  };
}

export async function decideAppeal(admin: User, appealId: string, decision: "uphold" | "reverse", note: string) {
  const appeal = await prisma.accountAppeal.findUnique({ where: { id: appealId } });
  if (!appeal) throw new HttpError(404, "Appeal not found");
  if (decision === "reverse") {
    await unbanUser({ admin, userId: appeal.userId, reason: note || "Appeal reversed" });
    await unsuspendUser({ admin, userId: appeal.userId, reason: note || "Appeal reversed" });
  }
  const updated = await prisma.accountAppeal.update({
    where: { id: appealId },
    data: { status: decision === "reverse" ? "reversed" : "upheld", decisionNote: note, reviewedById: admin.id, reviewedAt: new Date() },
  });
  await writeAuditLog({ actorId: admin.id, action: `appeal_${decision}`, targetType: "appeal", targetId: appealId, details: note });
  return updated;
}

export async function notifyAudience(admin: User, opts: { audience: string; userId?: string; subject: string; message: string; dryRun?: boolean }) {
  let users: Array<{ id: string; email: string }> = [];
  if (opts.audience === "one") {
    const userId = opts.userId?.trim() || "";
    if (!userId) throw new HttpError(400, "Choose a member before sending a one-user broadcast");
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");
    users = [{ id: user.id, email: user.email }];
  } else if (opts.audience === "all_users" || opts.audience === "active_members") {
    const audience = opts.audience as BroadcastAudience;
    const preview = await sendOwnerBroadcast({ audience, subject: opts.subject, message: opts.message, dryRun: true });
    if (opts.dryRun) return preview;
    const sent = await sendOwnerBroadcast({ audience, subject: opts.subject, message: opts.message, dryRun: false });
    const { listBroadcastRecipients } = await import("./broadcast.js");
    const emailRecipients = await listBroadcastRecipients(audience);
    const recipients = await prisma.user.findMany({
      where: { id: { in: emailRecipients.map((user) => user.id) }, notifyInApp: true },
      select: { id: true },
    });
    await prisma.inAppNotice.createMany({
      data: recipients.map((user) => ({ userId: user.id, title: opts.subject, body: opts.message })),
    });
    await prisma.broadcastRecord.create({
      data: { actorId: admin.id, audience, subject: opts.subject, message: opts.message, recipientCount: sent.recipientCount, sentCount: sent.sentCount },
    });
    await writeAuditLog({ actorId: admin.id, action: "broadcast", targetType: "broadcast", details: `${opts.subject} to ${sent.sentCount}` });
    return sent;
  } else if (opts.audience !== "one") {
    throw new HttpError(400, "Choose a valid broadcast audience");
  }
  if (opts.dryRun) return { recipientCount: users.length, sentCount: 0 };
  for (const user of users) {
    await sendEmail({ to: user.email, subject: opts.subject, text: opts.message });
    await prisma.inAppNotice.create({ data: { userId: user.id, title: opts.subject, body: opts.message } });
  }
  await prisma.broadcastRecord.create({
    data: { actorId: admin.id, audience: "one", subject: opts.subject, message: opts.message, recipientCount: users.length, sentCount: users.length },
  });
  await writeAuditLog({ actorId: admin.id, action: "notify_user", targetType: "user", targetId: users[0]?.id, details: opts.subject });
  return { recipientCount: users.length, sentCount: users.length };
}

export async function broadcastHistory() {
  return { broadcasts: await prisma.broadcastRecord.findMany({ orderBy: { createdAt: "desc" }, take: 50 }) };
}

export async function analyticsSnapshot() {
  const now = Date.now();
  const day = new Date(now - 24 * 60 * 60 * 1000);
  const month = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const [signups, dau, mau, members, canceled, jobs, bookings, payments, listings, countries, categories] = await Promise.all([
    prisma.user.count({ where: { createdAt: { gte: month } } }),
    prisma.user.count({ where: { lastLoginAt: { gte: day } } }),
    prisma.user.count({ where: { lastLoginAt: { gte: month } } }),
    prisma.user.count({ where: { membershipStatus: "active" } }),
    prisma.user.count({ where: { membershipStatus: "canceled", updatedAt: { gte: month } } }),
    prisma.job.count(),
    prisma.job.count({ where: { hiredHelperId: { not: null } } }),
    prisma.jobPayment.aggregate({ _sum: { amount: true } }),
    prisma.marketplaceListing.count(),
    prisma.user.groupBy({ by: ["country"], _count: { country: true }, orderBy: { _count: { country: "desc" } }, take: 12 }),
    prisma.job.groupBy({ by: ["category"], _count: { category: true }, orderBy: { _count: { category: "desc" } }, take: 12 }),
  ]);
  const firstPost = await prisma.job.findMany({ distinct: ["posterId"], select: { posterId: true } });
  const firstPay = await prisma.jobPayment.findMany({ distinct: ["hirerId"], select: { hirerId: true } });
  const revenue = await prisma.membershipPayment.aggregate({ where: { status: "approved" }, _sum: { amount: true } });
  return {
    signups30d: signups,
    dau,
    mau,
    activeMembers: members,
    membershipChurn30d: canceled,
    jobs,
    bookings,
    listings,
    gmv: payments._sum.amount || 0,
    mrr: members * 0.99,
    membershipRevenue: revenue._sum.amount || 0,
    funnel: {
      signups: await prisma.user.count(),
      firstPost: firstPost.length,
      firstTransaction: firstPay.length,
    },
    geography: countries.map((row) => ({ country: row.country, count: row._count.country })),
    topCategories: categories.map((row) => ({ category: row.category, count: row._count.category })),
  };
}

export async function exportTable(table: string) {
  const allowed: Record<string, () => Promise<unknown[]>> = {
    users: () => prisma.user.findMany({ select: { id: true, email: true, name: true, city: true, country: true, membershipStatus: true, suspended: true, banned: true, createdAt: true } }),
    jobs: () => prisma.job.findMany(),
    services: () => prisma.helperService.findMany(),
    listings: () => prisma.marketplaceListing.findMany(),
    orders: () => prisma.marketplaceOrder.findMany(),
    payments: () => prisma.jobPayment.findMany(),
    reports: () => prisma.platformReport.findMany(),
    tickets: () => prisma.supportTicket.findMany(),
    appeals: () => prisma.accountAppeal.findMany(),
    audit: () => prisma.adminAuditLog.findMany(),
  };
  const loader = allowed[table];
  if (!loader) throw new HttpError(400, "Unknown export table");
  const rows = await loader();
  if (!rows.length) return "id\n";
  const keys = Object.keys(rows[0] as object);
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  return [keys.join(","), ...rows.map((row) => keys.map((key) => escape((row as Record<string, unknown>)[key])).join(","))].join("\n");
}

export async function systemHealth() {
  const [errors, emails, webhooks, db] = await Promise.all([
    prisma.appErrorLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.emailDeliveryLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.stripeWebhookEvent.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.$queryRaw<Array<{ page_count: number | bigint }>>`PRAGMA page_count`.catch(() => []),
  ]);
  return {
    errors,
    emails,
    webhooks,
    d1: db.map((row) => ({ page_count: Number(row.page_count) })),
    maintenanceMode: (await prisma.appSetting.findUnique({ where: { key: "maintenanceMode" } }))?.value === "true",
    minAppVersion: (await prisma.appSetting.findUnique({ where: { key: "minAppVersion" } }))?.value || "1.0.0",
    forceUpdate: (await prisma.appSetting.findUnique({ where: { key: "forceUpdate" } }))?.value === "true",
  };
}

export async function userDataExport(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");
  const [jobs, services, listings, payments, reports] = await Promise.all([
    prisma.job.findMany({ where: { OR: [{ posterId: userId }, { hiredHelperId: userId }] } }),
    prisma.helperService.findMany({ where: { userId } }),
    prisma.marketplaceListing.findMany({ where: { sellerId: userId } }),
    prisma.jobPayment.findMany({ where: { OR: [{ hirerId: userId }, { workerId: userId }] } }),
    prisma.platformReport.findMany({ where: { OR: [{ reporterId: userId }, { reportedUserId: userId }] } }),
  ]);
  return {
    user: { id: user.id, email: user.email, name: user.name, city: user.city, country: user.country, createdAt: user.createdAt },
    jobs,
    services,
    listings,
    payments,
    reports,
  };
}

export { STAFF_ROLES };
export type { StaffRole };
