import type { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { writeAuditLog } from "../lib/audit.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import type { AuthedRequest } from "../middleware/auth.js";
import { assertPermission, isReadOnlyStaff } from "../lib/permissions.js";
import {
  acceptStaffInvite,
  analyticsSnapshot,
  beginTotpSetup,
  broadcastHistory,
  confirmTotpSetup,
  createTicket,
  decideAppeal,
  disableTotp,
  exportTable,
  inviteStaff,
  listAdminSessions,
  listAppeals,
  listCanned,
  listStaff,
  listTickets,
  notifyAudience,
  replyTicket,
  revokeAdminSession,
  revokeStaff,
  saveCanned,
  systemHealth,
  updateStaffRole,
  updateTicket,
  userDataExport,
} from "../lib/operator.js";
import { SETTING_KEYS, writeSetting } from "../lib/settings.js";

function adminOf(req: unknown) {
  return (req as AuthedRequest).user;
}

export function registerAdminOperatorRoutes(adminRouter: Router) {
  adminRouter.use((req, _res, next) => {
    const user = adminOf(req);
    if (req.method !== "GET" && req.method !== "HEAD" && isReadOnlyStaff(user)) {
      return next(new HttpError(403, "Read-only staff cannot change records", "STAFF_FORBIDDEN"));
    }
    next();
  });

  adminRouter.get("/staff", asyncHandler(async (req, res) => {
    assertPermission(adminOf(req), "staff");
    res.json(await listStaff());
  }));
  adminRouter.post("/staff/invite", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "staff");
    const body = z.object({ email: z.string().email(), role: z.string() }).parse(req.body ?? {});
    res.status(201).json(await inviteStaff(admin, body.email, body.role));
  }));
  adminRouter.post("/staff/accept", asyncHandler(async (req, res) => {
    const body = z.object({ token: z.string().min(10) }).parse(req.body ?? {});
    res.json(await acceptStaffInvite(adminOf(req), body.token));
  }));
  adminRouter.post("/staff/:id/role", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "staff");
    const body = z.object({ role: z.string() }).parse(req.body ?? {});
    res.json(await updateStaffRole(admin, routeParam(req.params.id), body.role));
  }));
  adminRouter.delete("/staff/:id", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "staff");
    res.json(await revokeStaff(admin, routeParam(req.params.id)));
  }));
  adminRouter.post("/staff/2fa/setup", asyncHandler(async (req, res) => {
    res.json(await beginTotpSetup(adminOf(req)));
  }));
  adminRouter.post("/staff/2fa/confirm", asyncHandler(async (req, res) => {
    const body = z.object({ code: z.string().min(6).max(8) }).parse(req.body ?? {});
    res.json(await confirmTotpSetup(adminOf(req), body.code));
  }));
  adminRouter.post("/staff/2fa/disable", asyncHandler(async (req, res) => {
    const body = z.object({ code: z.string().min(6).max(8) }).parse(req.body ?? {});
    res.json(await disableTotp(adminOf(req), body.code));
  }));
  adminRouter.get("/staff/sessions", asyncHandler(async (req, res) => {
    res.json(await listAdminSessions(adminOf(req).id));
  }));
  adminRouter.post("/staff/sessions/:id/revoke", asyncHandler(async (req, res) => {
    res.json(await revokeAdminSession(adminOf(req), routeParam(req.params.id)));
  }));

  adminRouter.get("/tickets", asyncHandler(async (req, res) => {
    assertPermission(adminOf(req), "support");
    res.json(await listTickets(typeof req.query.status === "string" ? req.query.status : ""));
  }));
  adminRouter.post("/tickets/:id/reply", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "support");
    const body = z.object({ message: z.string().min(1), status: z.string().optional() }).parse(req.body ?? {});
    res.json({ ticket: await replyTicket(admin, routeParam(req.params.id), body.message, body.status) });
  }));
  adminRouter.patch("/tickets/:id", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "support");
    const body = z.object({ status: z.string().optional(), assignedToId: z.string().optional(), priority: z.string().optional() }).parse(req.body ?? {});
    res.json({ ticket: await updateTicket(admin, routeParam(req.params.id), body) });
  }));
  adminRouter.get("/canned", asyncHandler(async (_req, res) => {
    res.json(await listCanned());
  }));
  adminRouter.post("/canned", asyncHandler(async (req, res) => {
    const body = z.object({ title: z.string(), body: z.string() }).parse(req.body ?? {});
    res.status(201).json({ response: await saveCanned(adminOf(req), body.title, body.body) });
  }));

  adminRouter.get("/appeals", asyncHandler(async (req, res) => {
    assertPermission(adminOf(req), "appeals");
    res.json(await listAppeals(typeof req.query.status === "string" ? req.query.status : ""));
  }));
  adminRouter.post("/appeals/:id/decide", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "appeals");
    const body = z.object({ decision: z.enum(["uphold", "reverse"]), note: z.string().min(3) }).parse(req.body ?? {});
    res.json({ appeal: await decideAppeal(admin, routeParam(req.params.id), body.decision, body.note) });
  }));

  adminRouter.post("/notify", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "broadcast");
    const body = z.object({
      audience: z.enum(["one", "all_users", "active_members"]),
      userId: z.string().optional(),
      subject: z.string().min(1),
      message: z.string().min(1),
      dryRun: z.boolean().optional(),
    }).parse(req.body ?? {});
    res.json(await notifyAudience(admin, body));
  }));
  adminRouter.get("/broadcasts", asyncHandler(async (_req, res) => {
    res.json(await broadcastHistory());
  }));

  adminRouter.get("/reviews", asyncHandler(async (req, res) => {
    assertPermission(adminOf(req), "reviews");
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const reviews = await prisma.review.findMany({
      where: q ? { OR: [{ comment: { contains: q } }, { reviewer: { name: { contains: q } } }] } : undefined,
      include: { reviewer: true, reviewee: true, job: true },
      orderBy: { createdAt: "desc" },
      take: 80,
    });
    res.json({
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        hidden: review.hidden,
        ownerReply: review.ownerReply,
        reviewerName: review.reviewer.name,
        revieweeName: review.reviewee.name,
        jobTitle: review.job.title,
        createdAt: review.createdAt.toISOString(),
      })),
    });
  }));
  adminRouter.post("/reviews/:id/hide", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ hidden: z.boolean(), reason: z.string().optional() }).parse(req.body ?? {});
    const review = await prisma.review.update({
      where: { id: routeParam(req.params.id) },
      data: { hidden: body.hidden, hiddenReason: body.reason || "" },
    });
    await writeAuditLog({ actorId: admin.id, action: body.hidden ? "hide_review" : "unhide_review", targetType: "review", targetId: review.id, details: body.reason || "" });
    res.json({ review });
  }));
  adminRouter.post("/reviews/:id/reply", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ reply: z.string().min(1).max(800) }).parse(req.body ?? {});
    const review = await prisma.review.update({ where: { id: routeParam(req.params.id) }, data: { ownerReply: body.reply } });
    await writeAuditLog({ actorId: admin.id, action: "reply_review", targetType: "review", targetId: review.id, details: body.reply });
    res.json({ review });
  }));

  adminRouter.get("/fraud", asyncHandler(async (_req, res) => {
    const [signals, blocklist, watchlist] = await Promise.all([
      prisma.riskSignal.findMany({ orderBy: { createdAt: "desc" }, take: 80 }),
      prisma.blocklistEntry.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.user.findMany({ where: { watchlisted: true }, select: { id: true, name: true, email: true } }),
    ]);
    res.json({ signals, blocklist, watchlist });
  }));
  adminRouter.post("/fraud/blocklist", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "fraud");
    const body = z.object({ kind: z.enum(["ip", "email", "email_domain", "device"]), value: z.string().min(2), reason: z.string().optional() }).parse(req.body ?? {});
    const entry = await prisma.blocklistEntry.create({ data: { kind: body.kind, value: body.value.trim().toLowerCase(), reason: body.reason || "" } });
    await writeAuditLog({ actorId: admin.id, action: "add_blocklist", targetType: "blocklist", targetId: entry.id, details: `${body.kind}:${body.value}` });
    res.status(201).json({ entry });
  }));
  adminRouter.delete("/fraud/blocklist/:id", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    await prisma.blocklistEntry.delete({ where: { id: routeParam(req.params.id) } });
    await writeAuditLog({ actorId: admin.id, action: "remove_blocklist", targetType: "blocklist", targetId: routeParam(req.params.id), details: "" });
    res.json({ ok: true });
  }));
  adminRouter.post("/members/:id/watchlist", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ watchlisted: z.boolean() }).parse(req.body ?? {});
    const user = await prisma.user.update({ where: { id: routeParam(req.params.id) }, data: { watchlisted: body.watchlisted } });
    await writeAuditLog({ actorId: admin.id, action: body.watchlisted ? "watchlist_user" : "unwatchlist_user", targetType: "user", targetId: user.id, details: user.email });
    res.json({ user: { id: user.id, watchlisted: user.watchlisted } });
  }));
  adminRouter.post("/members/:id/tags", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ tag: z.string().min(1).max(40) }).parse(req.body ?? {});
    const tag = await prisma.userTag.upsert({
      where: { userId_tag: { userId: routeParam(req.params.id), tag: body.tag.trim() } },
      update: {},
      create: { userId: routeParam(req.params.id), tag: body.tag.trim() },
    });
    await writeAuditLog({ actorId: admin.id, action: "tag_user", targetType: "user", targetId: routeParam(req.params.id), details: body.tag });
    res.json({ tag });
  }));
  adminRouter.post("/fraud/signals/:id/resolve", asyncHandler(async (req, res) => {
    const signal = await prisma.riskSignal.update({ where: { id: routeParam(req.params.id) }, data: { status: "resolved" } });
    res.json({ signal });
  }));

  adminRouter.get("/automod", asyncHandler(async (_req, res) => {
    res.json({ rules: await prisma.moderationRule.findMany({ orderBy: { createdAt: "desc" } }) });
  }));
  adminRouter.post("/automod", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "automod");
    const body = z.object({ kind: z.string(), pattern: z.string().min(2), action: z.enum(["flag", "block"]).optional() }).parse(req.body ?? {});
    const rule = await prisma.moderationRule.create({ data: { kind: body.kind, pattern: body.pattern, action: body.action || "flag" } });
    await writeAuditLog({ actorId: admin.id, action: "create_automod_rule", targetType: "automod", targetId: rule.id, details: body.pattern });
    res.status(201).json({ rule });
  }));
  adminRouter.patch("/automod/:id", asyncHandler(async (req, res) => {
    const body = z.object({ active: z.boolean().optional(), pattern: z.string().optional(), action: z.string().optional() }).parse(req.body ?? {});
    res.json({ rule: await prisma.moderationRule.update({ where: { id: routeParam(req.params.id) }, data: body }) });
  }));

  adminRouter.get("/catalog", asyncHandler(async (_req, res) => {
    const [jobCategories, catalog] = await Promise.all([
      prisma.platformCategory.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.catalogItem.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }] }),
    ]);
    res.json({ jobCategories, catalog });
  }));
  adminRouter.post("/catalog", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "catalog");
    const body = z.object({ kind: z.string(), name: z.string().min(2), groupName: z.string().optional() }).parse(req.body ?? {});
    const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const existing = await prisma.catalogItem.findUnique({ where: { kind_slug: { kind: body.kind, slug } } });
    if (existing) throw new HttpError(409, "That catalog item already exists");
    const item = await prisma.catalogItem.create({ data: { kind: body.kind, slug, name: body.name, groupName: body.groupName || "", sortOrder: await prisma.catalogItem.count({ where: { kind: body.kind } }) } });
    if (body.kind === "job" || body.kind === "job_category" || body.kind === "category") {
      await prisma.platformCategory.upsert({
        where: { slug },
        update: { name: body.name, group: body.groupName || "Other", active: true },
        create: { slug, name: body.name, group: body.groupName || "Other", description: body.name, active: true, sortOrder: item.sortOrder },
      });
    }
    await writeAuditLog({ actorId: admin.id, action: "create_catalog_item", targetType: "catalog", targetId: item.id, details: `${body.kind}:${body.name}` });
    res.status(201).json({ item });
  }));
  adminRouter.patch("/catalog/:id", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "catalog");
    const body = z.object({ name: z.string().optional(), active: z.boolean().optional(), sortOrder: z.number().int().optional() }).parse(req.body ?? {});
    const item = await prisma.catalogItem.update({ where: { id: routeParam(req.params.id) }, data: body });
    if (item.kind === "job" || item.kind === "job_category" || item.kind === "category") {
      await prisma.platformCategory.updateMany({
        where: { slug: item.slug },
        data: {
          ...(body.name ? { name: body.name } : {}),
          ...(body.active !== undefined ? { active: body.active } : {}),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        },
      });
    }
    res.json({ item });
  }));

  adminRouter.get("/cms", asyncHandler(async (_req, res) => {
    res.json({ documents: await prisma.cmsDocument.findMany({ include: { revisions: { orderBy: { version: "desc" }, take: 8 } } }) });
  }));
  adminRouter.put("/cms/:slug", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "cms");
    const body = z.object({ title: z.string().min(2), body: z.string().min(2) }).parse(req.body ?? {});
    const slug = routeParam(req.params.slug);
    const existing = await prisma.cmsDocument.findUnique({ where: { slug } });
    const version = (existing?.version || 0) + 1;
    const document = existing
      ? await prisma.cmsDocument.update({ where: { slug }, data: { title: body.title, body: body.body, version } })
      : await prisma.cmsDocument.create({ data: { slug, title: body.title, body: body.body, version: 1 } });
    await prisma.cmsRevision.create({ data: { documentId: document.id, version: document.version, title: body.title, body: body.body, actorId: admin.id } });
    await writeAuditLog({ actorId: admin.id, action: "update_cms", targetType: "cms", targetId: document.id, details: slug });
    res.json({ document });
  }));
  adminRouter.get("/email-templates", asyncHandler(async (_req, res) => {
    res.json({ templates: await prisma.emailTemplate.findMany() });
  }));
  adminRouter.put("/email-templates/:slug", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ subject: z.string().min(2), body: z.string().min(2) }).parse(req.body ?? {});
    const template = await prisma.emailTemplate.upsert({
      where: { slug: routeParam(req.params.slug) },
      update: body,
      create: { slug: routeParam(req.params.slug), ...body },
    });
    await writeAuditLog({ actorId: admin.id, action: "update_email_template", targetType: "email_template", targetId: template.id, details: template.slug });
    res.json({ template });
  }));

  adminRouter.get("/promos", asyncHandler(async (_req, res) => {
    const [promos, members, canceled] = await Promise.all([
      prisma.promoCode.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.user.count({ where: { membershipStatus: "active" } }),
      prisma.user.count({ where: { membershipStatus: "canceled" } }),
    ]);
    res.json({ promos, membership: { active: members, canceled, churn: members + canceled ? canceled / (members + canceled) : 0 } });
  }));
  adminRouter.post("/promos", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    assertPermission(admin, "promos");
    const body = z.object({ code: z.string().min(3), kind: z.enum(["comp", "percent"]).optional(), percentOff: z.number().int().min(0).max(100).optional(), maxRedemptions: z.number().int().optional() }).parse(req.body ?? {});
    const promo = await prisma.promoCode.create({
      data: { code: body.code.trim().toUpperCase(), kind: body.kind || "comp", percentOff: body.percentOff || 0, maxRedemptions: body.maxRedemptions || 0 },
    });
    await writeAuditLog({ actorId: admin.id, action: "create_promo", targetType: "promo", targetId: promo.id, details: promo.code });
    res.status(201).json({ promo });
  }));
  adminRouter.post("/members/:id/membership/extend", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ days: z.number().int().positive().max(365) }).parse(req.body ?? {});
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    const from = user.membershipExpiresAt && user.membershipExpiresAt.getTime() > Date.now() ? user.membershipExpiresAt : new Date();
    const expires = new Date(from.getTime() + body.days * 24 * 60 * 60 * 1000);
    await prisma.user.update({ where: { id: user.id }, data: { membershipStatus: "active", membershipExpiresAt: expires, membershipSource: "admin" } });
    await writeAuditLog({ actorId: admin.id, action: "extend_membership", targetType: "user", targetId: user.id, details: `${body.days} days` });
    res.json({ ok: true, membershipExpiresAt: expires.toISOString() });
  }));

  adminRouter.get("/analytics", asyncHandler(async (req, res) => {
    assertPermission(adminOf(req), "analytics");
    res.json(await analyticsSnapshot());
  }));
  adminRouter.get("/export/:table", asyncHandler(async (req, res) => {
    const csv = await exportTable(routeParam(req.params.table));
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${routeParam(req.params.table)}.csv"`);
    res.send(csv);
  }));

  adminRouter.get("/health", asyncHandler(async (_req, res) => {
    res.json(await systemHealth());
  }));
  adminRouter.post("/health/settings", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ minAppVersion: z.string().optional(), forceUpdate: z.boolean().optional(), maintenanceMode: z.boolean().optional() }).parse(req.body ?? {});
    if (body.minAppVersion) await writeSetting("minAppVersion", body.minAppVersion);
    if (body.forceUpdate !== undefined) await writeSetting("forceUpdate", body.forceUpdate ? "true" : "false");
    if (body.maintenanceMode !== undefined) await writeSetting(SETTING_KEYS.maintenanceMode, body.maintenanceMode ? "true" : "false");
    await writeAuditLog({ actorId: admin.id, action: "update_health_settings", targetType: "settings", details: JSON.stringify(body) });
    res.json(await systemHealth());
  }));
  adminRouter.post("/health/webhooks/:id/replay", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const event = await prisma.stripeWebhookEvent.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!event) throw new HttpError(404, "Webhook event not found");
    if (!event.payload) throw new HttpError(409, "This webhook has no stored payload to replay");
    const parsed = JSON.parse(event.payload) as { type?: string; data?: { object?: Record<string, unknown> } };
    const { applyStripeWebhookEvent } = await import("../lib/stripeWebhookApply.js");
    await applyStripeWebhookEvent(parsed);
    await writeAuditLog({ actorId: admin.id, action: "replay_webhook", targetType: "webhook", targetId: event.id, details: event.type });
    res.json({ ok: true, replayed: true, type: event.type });
  }));

  adminRouter.get("/privacy", asyncHandler(async (_req, res) => {
    const requests = await prisma.privacyRequest.findMany({ include: { user: true }, orderBy: { createdAt: "desc" } });
    res.json({
      requests: requests.map((item) => ({
        id: item.id,
        kind: item.kind,
        status: item.status,
        note: item.note,
        createdAt: item.createdAt.toISOString(),
        user: { id: item.user.id, name: item.user.name, email: item.user.email, legalHold: item.user.legalHold },
      })),
    });
  }));
  adminRouter.post("/privacy/:id/resolve", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ status: z.enum(["fulfilled", "rejected"]), note: z.string().optional() }).parse(req.body ?? {});
    const requestRow = await prisma.privacyRequest.update({
      where: { id: routeParam(req.params.id) },
      data: { status: body.status, note: body.note || "", resolvedAt: new Date() },
    });
    await writeAuditLog({ actorId: admin.id, action: "resolve_privacy_request", targetType: "privacy", targetId: requestRow.id, details: body.status });
    res.json({ request: requestRow });
  }));
  adminRouter.get("/members/:id/export", asyncHandler(async (req, res) => {
    res.json(await userDataExport(routeParam(req.params.id)));
  }));
  adminRouter.post("/members/:id/legal-hold", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ legalHold: z.boolean(), reason: z.string().optional() }).parse(req.body ?? {});
    const user = await prisma.user.update({
      where: { id: routeParam(req.params.id) },
      data: { legalHold: body.legalHold, legalHoldReason: body.reason || "" },
    });
    await writeAuditLog({ actorId: admin.id, action: body.legalHold ? "enable_user_legal_hold" : "release_user_legal_hold", targetType: "user", targetId: user.id, details: body.reason || "" });
    res.json({ user: { id: user.id, legalHold: user.legalHold } });
  }));

  adminRouter.get("/alerts", asyncHandler(async (_req, res) => {
    const [alerts, rules] = await Promise.all([
      prisma.ownerAlert.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.ownerAlertRule.findMany(),
    ]);
    res.json({ alerts, rules });
  }));
  adminRouter.post("/alerts/:id/read", asyncHandler(async (req, res) => {
    res.json({ alert: await prisma.ownerAlert.update({ where: { id: routeParam(req.params.id) }, data: { readAt: new Date() } }) });
  }));
  adminRouter.put("/alerts/rules/:event", asyncHandler(async (req, res) => {
    const body = z.object({ email: z.boolean().optional(), inApp: z.boolean().optional(), active: z.boolean().optional() }).parse(req.body ?? {});
    const rule = await prisma.ownerAlertRule.upsert({
      where: { event: routeParam(req.params.event) },
      update: body,
      create: { event: routeParam(req.params.event), email: body.email ?? true, inApp: body.inApp ?? true, active: body.active ?? true },
    });
    res.json({ rule });
  }));

  adminRouter.get("/views", asyncHandler(async (req, res) => {
    res.json({ views: await prisma.savedAdminView.findMany({ where: { actorId: adminOf(req).id }, orderBy: { createdAt: "desc" } }) });
  }));
  adminRouter.post("/views", asyncHandler(async (req, res) => {
    const body = z.object({ name: z.string().min(2), section: z.string(), filters: z.record(z.string(), z.unknown()).optional() }).parse(req.body ?? {});
    const view = await prisma.savedAdminView.create({
      data: { actorId: adminOf(req).id, name: body.name, section: body.section, filters: JSON.stringify(body.filters || {}) },
    });
    res.status(201).json({ view });
  }));

  adminRouter.post("/undo/:id", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const undo = await prisma.adminUndo.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!undo || undo.undoneAt) throw new HttpError(404, "Nothing to undo");
    const snapshot = JSON.parse(undo.snapshot) as Record<string, unknown>;
    if (undo.targetType === "user" && undo.action === "suspend_user") {
      await prisma.user.update({ where: { id: undo.targetId }, data: { suspended: Boolean(snapshot.suspended), suspendedReason: String(snapshot.suspendedReason || "") } });
    }
    await prisma.adminUndo.update({ where: { id: undo.id }, data: { undoneAt: new Date() } });
    await writeAuditLog({ actorId: admin.id, action: "undo", targetType: undo.targetType, targetId: undo.targetId, details: undo.action });
    res.json({ ok: true });
  }));

  void createTicket;
}
