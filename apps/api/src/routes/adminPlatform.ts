import type { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { writeAuditLog } from "../lib/audit.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import type { AuthedRequest } from "../middleware/auth.js";
import {
  confirmJobHandoff,
  confirmOrderHandoff,
  createBackup,
  financeReport,
  holdOrReleaseJobEscrow,
  holdOrReleaseOrderEscrow,
  integrationStatus,
  listChargebacks,
  listHandoffs,
  listMediaLibrary,
  listPayoutAccounts,
  moderatorStats,
  resetJobPin,
  resetOrderPin,
  runDueScheduledActions,
  setPayoutHold,
  slaBoard,
  submitChargebackEvidence,
  voidJobHandoff,
} from "../lib/platformOps.js";
import { writeSetting } from "../lib/settings.js";

function adminOf(req: unknown) {
  return (req as AuthedRequest).user;
}

export function registerAdminPlatformRoutes(adminRouter: Router) {
  adminRouter.get("/handoffs", asyncHandler(async (_req, res) => {
    res.json(await listHandoffs());
  }));
  adminRouter.post("/handoffs/jobs/:id/reset-pin", asyncHandler(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await resetJobPin(adminOf(req), routeParam(req.params.id), body.reason));
  }));
  adminRouter.post("/handoffs/jobs/:id/confirm", asyncHandler(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await confirmJobHandoff(adminOf(req), routeParam(req.params.id), body.reason));
  }));
  adminRouter.post("/handoffs/jobs/:id/void", asyncHandler(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await voidJobHandoff(adminOf(req), routeParam(req.params.id), body.reason));
  }));
  adminRouter.post("/handoffs/jobs/:id/escrow", asyncHandler(async (req, res) => {
    const body = z.object({ action: z.enum(["hold", "release", "refund"]), reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await holdOrReleaseJobEscrow(adminOf(req), routeParam(req.params.id), body.action, body.reason));
  }));
  adminRouter.post("/handoffs/orders/:id/reset-pin", asyncHandler(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await resetOrderPin(adminOf(req), routeParam(req.params.id), body.reason));
  }));
  adminRouter.post("/handoffs/orders/:id/confirm", asyncHandler(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await confirmOrderHandoff(adminOf(req), routeParam(req.params.id), body.reason));
  }));
  adminRouter.post("/handoffs/orders/:id/escrow", asyncHandler(async (req, res) => {
    const body = z.object({ action: z.enum(["hold", "release", "refund"]), reason: z.string().trim().min(3) }).parse(req.body ?? {});
    res.json(await holdOrReleaseOrderEscrow(adminOf(req), routeParam(req.params.id), body.action, body.reason));
  }));

  adminRouter.get("/payouts", asyncHandler(async (_req, res) => {
    res.json(await listPayoutAccounts());
  }));
  adminRouter.post("/payouts/:id/hold", asyncHandler(async (req, res) => {
    const body = z.object({ hold: z.boolean(), reason: z.string().optional() }).parse(req.body ?? {});
    res.json(await setPayoutHold(adminOf(req), routeParam(req.params.id), body.hold, body.reason || "Payout hold"));
  }));

  adminRouter.get("/chargebacks", asyncHandler(async (_req, res) => {
    res.json(await listChargebacks());
  }));
  adminRouter.post("/chargebacks", asyncHandler(async (req, res) => {
    const body = z.object({ paymentKind: z.string(), paymentId: z.string(), stripeDisputeId: z.string().optional() }).parse(req.body ?? {});
    const row = await prisma.chargebackCase.create({
      data: {
        paymentKind: body.paymentKind,
        paymentId: body.paymentId,
        stripeDisputeId: body.stripeDisputeId || "",
        deadlineAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    res.status(201).json({ case: row });
  }));
  adminRouter.post("/chargebacks/:id/evidence", asyncHandler(async (req, res) => {
    const body = z.object({ evidence: z.string().min(8) }).parse(req.body ?? {});
    res.json({ case: await submitChargebackEvidence(adminOf(req), routeParam(req.params.id), body.evidence) });
  }));

  adminRouter.get("/finance", asyncHandler(async (req, res) => {
    res.json(await financeReport(Number(req.query.days) || 30));
  }));

  adminRouter.get("/safety", asyncHandler(async (_req, res) => {
    res.json({
      incidents: await prisma.safetyIncident.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      legal: await prisma.legalRequest.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    });
  }));
  adminRouter.post("/safety", asyncHandler(async (req, res) => {
    const body = z.object({ kind: z.string(), summary: z.string().min(4), subjectUserId: z.string().optional(), severity: z.string().optional() }).parse(req.body ?? {});
    const incident = await prisma.safetyIncident.create({
      data: {
        kind: body.kind,
        summary: body.summary,
        subjectUserId: body.subjectUserId || "",
        severity: body.severity || "high",
        slaDueAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
      },
    });
    await writeAuditLog({ actorId: adminOf(req).id, action: "create_safety_incident", targetType: "safety", targetId: incident.id, details: body.summary });
    res.status(201).json({ incident });
  }));
  adminRouter.post("/legal", asyncHandler(async (req, res) => {
    const body = z.object({ agency: z.string(), requestType: z.string(), subject: z.string(), details: z.string().optional() }).parse(req.body ?? {});
    const row = await prisma.legalRequest.create({
      data: { ...body, details: body.details || "", slaDueAt: new Date(Date.now() + 72 * 60 * 60 * 1000) },
    });
    await writeAuditLog({ actorId: adminOf(req).id, action: "log_legal_request", targetType: "legal", targetId: row.id, details: body.subject });
    res.status(201).json({ request: row });
  }));

  adminRouter.get("/media", asyncHandler(async (req, res) => {
    res.json(await listMediaLibrary(typeof req.query.userId === "string" ? req.query.userId : undefined));
  }));
  adminRouter.post("/media/flag", asyncHandler(async (req, res) => {
    const body = z.object({ mediaType: z.string(), mediaId: z.string(), reason: z.string(), userId: z.string().optional() }).parse(req.body ?? {});
    res.status(201).json({ flag: await prisma.mediaFlag.create({ data: { ...body, userId: body.userId || "" } }) });
  }));
  adminRouter.post("/media/bulk-remove", asyncHandler(async (req, res) => {
    const admin = adminOf(req);
    const body = z.object({ items: z.array(z.object({ type: z.string(), id: z.string() })).min(1) }).parse(req.body ?? {});
    for (const item of body.items) {
      if (item.type === "job") await prisma.jobPhoto.updateMany({ where: { id: item.id, legalHold: false }, data: { hiddenFromUsers: true } });
      if (item.type === "listing") await prisma.marketplaceListingPhoto.deleteMany({ where: { id: item.id, legalHold: false } });
    }
    await writeAuditLog({ actorId: admin.id, action: "bulk_remove_media", targetType: "media", details: `${body.items.length} items` });
    res.json({ ok: true });
  }));

  adminRouter.get("/growth", asyncHandler(async (_req, res) => {
    const [waitlist, featuredJobs, featuredListings, hits, referrals] = await Promise.all([
      prisma.waitlistEntry.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.job.findMany({ where: { featured: true }, take: 20 }),
      prisma.marketplaceListing.findMany({ where: { featured: true }, take: 20 }),
      prisma.attributionHit.groupBy({ by: ["campaign"], _count: { campaign: true } }),
      prisma.user.count({ where: { referredByCode: { not: "" } } }),
    ]);
    res.json({ waitlist, featuredJobs, featuredListings, campaigns: hits, referralCount: referrals });
  }));
  adminRouter.post("/growth/feature", asyncHandler(async (req, res) => {
    const body = z.object({ kind: z.enum(["job", "listing"]), id: z.string(), featured: z.boolean() }).parse(req.body ?? {});
    if (body.kind === "job") await prisma.job.update({ where: { id: body.id }, data: { featured: body.featured } });
    else await prisma.marketplaceListing.update({ where: { id: body.id }, data: { featured: body.featured } });
    await writeAuditLog({ actorId: adminOf(req).id, action: "feature_item", targetType: body.kind, targetId: body.id, details: String(body.featured) });
    res.json({ ok: true });
  }));
  adminRouter.post("/growth/waitlist", asyncHandler(async (req, res) => {
    const body = z.object({ email: z.string().email(), country: z.string().optional(), note: z.string().optional() }).parse(req.body ?? {});
    res.status(201).json({ entry: await prisma.waitlistEntry.create({ data: { email: body.email.toLowerCase(), country: body.country || "", note: body.note || "" } }) });
  }));

  adminRouter.get("/geo", asyncHandler(async (_req, res) => {
    res.json({
      countries: await prisma.appSetting.findMany({ where: { key: { startsWith: "country." } } }),
      translations: await prisma.translationString.findMany({ orderBy: [{ locale: "asc" }, { key: "asc" }] }),
    });
  }));
  adminRouter.put("/geo/country/:code", asyncHandler(async (req, res) => {
    const body = z.object({ enabled: z.boolean() }).parse(req.body ?? {});
    await writeSetting(`country.${routeParam(req.params.code).toUpperCase()}`, body.enabled ? "true" : "false");
    res.json({ ok: true });
  }));
  adminRouter.put("/geo/translations", asyncHandler(async (req, res) => {
    const body = z.object({ locale: z.string(), key: z.string(), value: z.string() }).parse(req.body ?? {});
    const row = await prisma.translationString.upsert({
      where: { locale_key: { locale: body.locale, key: body.key } },
      update: { value: body.value },
      create: body,
    });
    res.json({ translation: row });
  }));

  adminRouter.get("/mobile", asyncHandler(async (_req, res) => {
    res.json({
      pushes: await prisma.pushLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 }),
      minAppVersion: (await prisma.appSetting.findUnique({ where: { key: "minAppVersion" } }))?.value || "1.0.0",
      testerNotes: (await prisma.appSetting.findUnique({ where: { key: "playTesterNotes" } }))?.value || "",
    });
  }));
  adminRouter.post("/mobile/push", asyncHandler(async (req, res) => {
    const body = z.object({ audience: z.string(), title: z.string(), body: z.string() }).parse(req.body ?? {});
    const users = await prisma.user.findMany({ where: { suspended: false, banned: false }, select: { id: true, email: true } });
    await prisma.inAppNotice.createMany({
      data: users.map((user) => ({ userId: user.id, title: body.title, body: body.body })),
    });
    const { sendEmail } = await import("../lib/email.js");
    for (const user of users) {
      await sendEmail({ to: user.email, subject: body.title, text: body.body });
    }
    const log = await prisma.pushLog.create({ data: { ...body, sentCount: users.length } });
    await writeAuditLog({ actorId: adminOf(req).id, action: "send_push", targetType: "push", targetId: log.id, details: body.title });
    res.status(201).json({ push: log });
  }));
  adminRouter.put("/mobile/tester-notes", asyncHandler(async (req, res) => {
    const body = z.object({ notes: z.string() }).parse(req.body ?? {});
    await writeSetting("playTesterNotes", body.notes);
    res.json({ ok: true });
  }));

  adminRouter.get("/data-ops", asyncHandler(async (_req, res) => {
    res.json({
      backups: await prisma.backupRecord.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
      scheduled: await prisma.scheduledAction.findMany({ orderBy: { runAt: "asc" }, take: 40 }),
    });
  }));
  adminRouter.post("/data-ops/backup", asyncHandler(async (req, res) => {
    const body = z.object({ label: z.string().optional() }).parse(req.body ?? {});
    res.status(201).json({ backup: await createBackup(adminOf(req), body.label || "Manual restore point") });
  }));
  adminRouter.post("/data-ops/schedule", asyncHandler(async (req, res) => {
    const body = z.object({ kind: z.string(), runAt: z.string(), payload: z.record(z.string(), z.unknown()).optional() }).parse(req.body ?? {});
    const row = await prisma.scheduledAction.create({
      data: { kind: body.kind, runAt: new Date(body.runAt), payload: JSON.stringify(body.payload || {}) },
    });
    res.status(201).json({ action: row });
  }));
  adminRouter.post("/data-ops/run-due", asyncHandler(async (_req, res) => {
    res.json(await runDueScheduledActions());
  }));

  adminRouter.get("/sla", asyncHandler(async (_req, res) => {
    res.json({ ...(await slaBoard()), moderators: (await moderatorStats()).moderators });
  }));

  adminRouter.get("/feedback", asyncHandler(async (_req, res) => {
    res.json({
      feedback: await prisma.feedbackItem.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      surveys: await prisma.surveyResponse.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      changelog: await prisma.changelogEntry.findMany({ orderBy: { createdAt: "desc" } }),
    });
  }));
  adminRouter.post("/feedback/changelog", asyncHandler(async (req, res) => {
    const body = z.object({ title: z.string(), body: z.string(), published: z.boolean().optional() }).parse(req.body ?? {});
    res.status(201).json({ entry: await prisma.changelogEntry.create({ data: { title: body.title, body: body.body, published: body.published ?? true } }) });
  }));

  adminRouter.get("/integrations", asyncHandler(async (_req, res) => {
    res.json(await integrationStatus());
  }));

  adminRouter.get("/members/:id/preview", asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    const [jobs, services, listings] = await Promise.all([
      prisma.job.findMany({ where: { posterId: user.id, hiddenFromPublic: false }, take: 10 }),
      prisma.helperService.findMany({ where: { userId: user.id, hidden: false }, take: 10 }),
      prisma.marketplaceListing.findMany({ where: { sellerId: user.id, status: "active" }, take: 10 }),
    ]);
    await writeAuditLog({ actorId: adminOf(req).id, action: "preview_as_user", targetType: "user", targetId: user.id, details: "Read-only preview" });
    res.json({
      preview: {
        name: user.name,
        city: user.city,
        country: user.country,
        bio: user.bio,
        jobs: jobs.map((job) => ({ id: job.id, title: job.title })),
        services: services.map((service) => ({ id: service.id, title: service.title || service.category })),
        listings: listings.map((listing) => ({ id: listing.id, title: listing.title })),
      },
    });
  }));

  adminRouter.get("/timeline/:type/:id", asyncHandler(async (req, res) => {
    const logs = await prisma.adminAuditLog.findMany({
      where: { targetType: routeParam(req.params.type), targetId: routeParam(req.params.id) },
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.json({
      events: logs.map((log) => ({
        id: log.id,
        action: log.action,
        details: log.details,
        actor: log.actor.name,
        createdAt: log.createdAt.toISOString(),
      })),
    });
  }));
}
