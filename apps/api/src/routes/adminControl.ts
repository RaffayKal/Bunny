import type { Router } from "express";
import { z } from "zod";
import { asyncHandler, routeParam } from "../lib/http.js";
import type { AuthedRequest } from "../middleware/auth.js";
import {
  actOnReport,
  addAdminNote,
  addReportNote,
  adminCancelMarketplaceOrder,
  adminRefundMarketplaceOrder,
  assignReport,
  banUser,
  bulkMemberAction,
  controlOverview,
  deleteAdminService,
  deleteMemberAccount,
  editUserProfile,
  forceLogoutUser,
  getMarketplaceOrderDetail,
  getMemberDossier,
  getUnifiedReport,
  globalAdminSearch,
  grantMembership,
  listAdminPayments,
  listAdminServices,
  listAuditLogs,
  listMarketplaceOrders,
  listReportedMessages,
  listUnifiedReports,
  refundAdminPayment,
  sendUserPasswordReset,
  suspendUser,
  unbanUser,
  unsuspendUser,
  updateAdminBooking,
  updateAdminService,
  verifyUserEmail,
  warnUser,
} from "../lib/adminControl.js";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { writeAuditLog } from "../lib/audit.js";
import { MEMBERSHIP_DAYS } from "@bunny/shared";

function pageParams(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
  return { page, pageSize };
}

function qstr(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

const reasonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  durationHours: z.number().positive().max(24 * 365).optional().nullable(),
  confirm: z.string().optional(),
});

export function registerAdminControlRoutes(adminRouter: Router) {
  adminRouter.get(
    "/control/overview",
    asyncHandler(async (req, res) => {
      res.json(await controlOverview(qstr(req.query.range) || "30d"));
    }),
  );

  adminRouter.get(
    "/search",
    asyncHandler(async (req, res) => {
      res.json(await globalAdminSearch(qstr(req.query.q)));
    }),
  );

  adminRouter.get(
    "/reports",
    asyncHandler(async (req, res) => {
      const { page, pageSize } = pageParams(req.query as Record<string, unknown>);
      res.json(
        await listUnifiedReports({
          status: qstr(req.query.status),
          type: qstr(req.query.type),
          severity: qstr(req.query.severity),
          q: qstr(req.query.q),
          assigned: qstr(req.query.assigned),
          page,
          pageSize,
        }),
      );
    }),
  );

  adminRouter.get(
    "/reports/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const report = await getUnifiedReport(routeParam(req.params.id));
      if (report.targetType === "message") {
        await writeAuditLog({
          actorId: admin.id,
          action: "view_reported_thread",
          targetType: "report",
          targetId: report.id,
          details: `Viewed reported thread for ${report.targetId}`,
        });
      }
      res.json({ report });
    }),
  );

  adminRouter.post(
    "/reports/:id/assign",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ assignedToId: z.string().nullable().optional() }).parse(req.body ?? {});
      res.json({ report: await assignReport({ admin, reportId: routeParam(req.params.id), assignedToId: body.assignedToId }) });
    }),
  );

  adminRouter.post(
    "/reports/:id/notes",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ body: z.string().trim().min(3).max(2000) }).parse(req.body ?? {});
      res.json({ report: await addReportNote({ admin, reportId: routeParam(req.params.id), body: body.body }) });
    }),
  );

  adminRouter.post(
    "/reports/:id/act",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({
          action: z.enum(["resolve", "dismiss", "escalate", "warn", "remove_content", "suspend", "ban"]),
          reason: z.string().trim().min(3).max(500),
          durationHours: z.number().positive().max(24 * 365).optional().nullable(),
        })
        .parse(req.body ?? {});
      res.json({
        report: await actOnReport({
          admin,
          reportId: routeParam(req.params.id),
          action: body.action,
          reason: body.reason,
          durationHours: body.durationHours,
        }),
      });
    }),
  );

  adminRouter.get(
    "/members/:id",
    asyncHandler(async (req, res) => {
      res.json(await getMemberDossier(routeParam(req.params.id)));
    }),
  );

  adminRouter.post(
    "/members/:id/warn",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = reasonSchema.parse(req.body ?? {});
      res.json({ user: await warnUser({ admin, userId: routeParam(req.params.id), reason: body.reason }) });
    }),
  );

  adminRouter.post(
    "/members/:id/suspend",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = reasonSchema.parse(req.body ?? {});
      res.json({
        user: await suspendUser({
          admin,
          userId: routeParam(req.params.id),
          reason: body.reason,
          durationHours: body.durationHours,
        }),
      });
    }),
  );

  adminRouter.post(
    "/members/:id/unsuspend",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ reason: z.string().trim().max(500).optional() }).parse(req.body ?? {});
      res.json({ user: await unsuspendUser({ admin, userId: routeParam(req.params.id), reason: body.reason }) });
    }),
  );

  adminRouter.post(
    "/members/:id/ban",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = reasonSchema.parse(req.body ?? {});
      res.json({ user: await banUser({ admin, userId: routeParam(req.params.id), reason: body.reason }) });
    }),
  );

  adminRouter.post(
    "/members/:id/unban",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ reason: z.string().trim().max(500).optional() }).parse(req.body ?? {});
      res.json({ user: await unbanUser({ admin, userId: routeParam(req.params.id), reason: body.reason }) });
    }),
  );

  adminRouter.post(
    "/members/:id/force-logout",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = reasonSchema.parse(req.body ?? {});
      res.json({ user: await forceLogoutUser({ admin, userId: routeParam(req.params.id), reason: body.reason }) });
    }),
  );

  adminRouter.post(
    "/members/:id/verify-email",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ user: await verifyUserEmail({ admin, userId: routeParam(req.params.id) }) });
    }),
  );

  adminRouter.post(
    "/members/:id/reset-password",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json(await sendUserPasswordReset({ admin, userId: routeParam(req.params.id) }));
    }),
  );

  adminRouter.patch(
    "/members/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({
          name: z.string().min(2).max(80).optional(),
          city: z.string().max(80).optional(),
          country: z.string().length(2).optional(),
          postalCode: z.string().max(20).optional(),
          bio: z.string().max(600).optional(),
          offerServices: z.boolean().optional(),
        })
        .parse(req.body ?? {});
      res.json({ user: await editUserProfile({ admin, userId: routeParam(req.params.id), patch: body }) });
    }),
  );

  adminRouter.post(
    "/members/:id/notes",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ body: z.string().trim().min(3).max(2000) }).parse(req.body ?? {});
      await addAdminNote({ admin, targetType: "user", targetId: routeParam(req.params.id), body: body.body });
      res.json(await getMemberDossier(routeParam(req.params.id)));
    }),
  );

  adminRouter.post(
    "/members/:id/membership/grant",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ user: await grantMembership(admin, routeParam(req.params.id)) });
    }),
  );

  adminRouter.post(
    "/members/:id/membership/cancel",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
      if (!user) throw new HttpError(404, "User not found");
      await prisma.user.update({
        where: { id: user.id },
        data: { membershipStatus: "canceled", membershipExpiresAt: new Date() },
      });
      await writeAuditLog({
        actorId: admin.id,
        action: "revoke_membership",
        targetType: "user",
        targetId: user.id,
        details: `Canceled membership for ${user.email}`,
      });
      res.json({ user: await (await import("../lib/adminControl.js")).serializeControlUser(user.id) });
    }),
  );

  adminRouter.delete(
    "/members/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ reason: z.string().trim().min(3).max(500), confirm: z.string() }).parse(req.body ?? {});
      res.json(await deleteMemberAccount({ admin, userId: routeParam(req.params.id), reason: body.reason, confirm: body.confirm }));
    }),
  );

  adminRouter.post(
    "/members/bulk",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({
          userIds: z.array(z.string()).min(1).max(50),
          action: z.enum(["suspend", "unsuspend", "ban", "warn", "force_logout", "grant_membership", "revoke_membership"]),
          reason: z.string().trim().min(3).max(500),
          durationHours: z.number().positive().optional().nullable(),
        })
        .parse(req.body ?? {});
      res.json(await bulkMemberAction({ admin, ...body }));
    }),
  );

  adminRouter.get(
    "/services",
    asyncHandler(async (req, res) => {
      const { page, pageSize } = pageParams(req.query as Record<string, unknown>);
      res.json(
        await listAdminServices({
          q: qstr(req.query.q),
          hidden: qstr(req.query.hidden),
          custom: qstr(req.query.custom),
          offering: qstr(req.query.offering),
          page,
          pageSize,
        }),
      );
    }),
  );

  adminRouter.patch(
    "/services/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({
          title: z.string().max(80).optional(),
          description: z.string().max(1200).optional(),
          rateAmount: z.number().nonnegative().optional(),
          hidden: z.boolean().optional(),
          hiddenReason: z.string().max(240).optional(),
        })
        .parse(req.body ?? {});
      res.json({ service: await updateAdminService({ admin, serviceId: routeParam(req.params.id), patch: body }) });
    }),
  );

  adminRouter.delete(
    "/services/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z.object({ reason: z.string().trim().min(3).max(500), confirm: z.string() }).parse(req.body ?? {});
      res.json(await deleteAdminService({ admin, serviceId: routeParam(req.params.id), reason: body.reason, confirm: body.confirm }));
    }),
  );

  adminRouter.patch(
    "/bookings/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({
          title: z.string().min(3).max(80).optional(),
          description: z.string().min(10).max(1200).optional(),
          hiddenFromPublic: z.boolean().optional(),
          status: z.string().optional(),
        })
        .parse(req.body ?? {});
      res.json({ booking: await updateAdminBooking({ admin, jobId: routeParam(req.params.id), patch: body }) });
    }),
  );

  adminRouter.post(
    "/bookings/:id/complete",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ booking: await updateAdminBooking({ admin, jobId: routeParam(req.params.id), patch: { status: "completed" } }) });
    }),
  );

  adminRouter.get(
    "/marketplace/orders",
    asyncHandler(async (req, res) => {
      const { page, pageSize } = pageParams(req.query as Record<string, unknown>);
      res.json(await listMarketplaceOrders({ q: qstr(req.query.q), status: qstr(req.query.status), page, pageSize }));
    }),
  );

  adminRouter.get(
    "/marketplace/orders/:id",
    asyncHandler(async (req, res) => {
      res.json({ order: await getMarketplaceOrderDetail(routeParam(req.params.id)) });
    }),
  );

  adminRouter.post(
    "/marketplace/orders/:id/cancel",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = reasonSchema.parse(req.body ?? {});
      res.json({ order: await adminCancelMarketplaceOrder({ admin, orderId: routeParam(req.params.id), reason: body.reason }) });
    }),
  );

  adminRouter.post(
    "/marketplace/orders/:id/refund",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({ reason: z.string().trim().min(3).max(500), amountCents: z.number().int().positive().optional() })
        .parse(req.body ?? {});
      res.json({
        order: await adminRefundMarketplaceOrder({
          admin,
          orderId: routeParam(req.params.id),
          reason: body.reason,
          amountCents: body.amountCents,
        }),
      });
    }),
  );

  adminRouter.get(
    "/payments",
    asyncHandler(async (req, res) => {
      const { page, pageSize } = pageParams(req.query as Record<string, unknown>);
      res.json(await listAdminPayments({ q: qstr(req.query.q), status: qstr(req.query.status), page, pageSize }));
    }),
  );

  adminRouter.post(
    "/payments/:kind/:id/refund",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = reasonSchema.parse(req.body ?? {});
      res.json(await refundAdminPayment({ admin, kind: routeParam(req.params.kind), paymentId: routeParam(req.params.id), reason: body.reason }));
    }),
  );

  adminRouter.get(
    "/messages/reported",
    asyncHandler(async (_req, res) => {
      res.json(await listReportedMessages());
    }),
  );

  adminRouter.get(
    "/audit-log",
    asyncHandler(async (req, res) => {
      const { page, pageSize } = pageParams(req.query as Record<string, unknown>);
      res.json(
        await listAuditLogs({
          q: qstr(req.query.q),
          action: qstr(req.query.action),
          targetType: qstr(req.query.targetType),
          page,
          pageSize,
        }),
      );
    }),
  );
}

void MEMBERSHIP_DAYS;
