import type { Router } from "express";
import { z } from "zod";
import { MARKETPLACE_CATEGORIES, MARKETPLACE_STATUSES } from "@bunny/shared";
import { prisma } from "../db.js";
import {
  deleteDatingProfileAsAdmin,
  hideDatingProfile,
  removeDatingPhotoAsAdmin,
  resolveDatingReport,
  resolveMarketplaceReport,
  restoreMarketplaceListing,
  serializeAdminDatingProfile,
  serializeAdminDatingReport,
  serializeAdminMarketplaceListing,
  serializeAdminMarketplaceReport,
  setMarketplaceListingStatus,
  suspendAccount,
} from "../lib/adminCommunity.js";
import { writeAuditLog } from "../lib/audit.js";
import {
  deleteDatingReportRecord,
  deleteMarketplaceReportRecord,
  permanentlyDeleteMarketplaceListing,
} from "../lib/adminDeletion.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import type { AuthedRequest } from "../middleware/auth.js";

function pageParams(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

function queryString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function queryNumber(value: unknown) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function registerAdminCommunityRoutes(adminRouter: Router) {
  adminRouter.get(
    "/dating/profiles",
    asyncHandler(async (req, res) => {
      const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
      const q = queryString(req.query.q);
      const city = queryString(req.query.city);
      const county = queryString(req.query.county);
      const active = queryString(req.query.active);
      const minPhotos = queryNumber(req.query.minPhotos);
      const minReports = queryNumber(req.query.minReports);
      const profiles = await prisma.datingProfile.findMany({
        where: {
          city: city ? { contains: city } : undefined,
          county: county ? { contains: county } : undefined,
          active: active === "true" ? true : active === "false" ? false : undefined,
          OR: q
            ? [
                { city: { contains: q } },
                { county: { contains: q } },
                { user: { name: { contains: q } } },
                { user: { email: { contains: q } } },
              ]
            : undefined,
        },
        include: { user: true, photos: true },
        orderBy: { updatedAt: "desc" },
      });
      const serialized = await Promise.all(profiles.map((profile: { id: string }) => serializeAdminDatingProfile(profile.id)));
      const filtered = serialized.filter((profile) => {
        if (minPhotos !== null && profile.photoCount < minPhotos) return false;
        if (minReports !== null && profile.reportCount < minReports) return false;
        return true;
      });
      res.json({
        profiles: filtered.slice(skip, skip + pageSize),
        page,
        pageSize,
        total: filtered.length,
      });
    }),
  );

  adminRouter.get(
    "/dating/reports",
    asyncHandler(async (req, res) => {
      const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
      const status = queryString(req.query.status);
      const q = queryString(req.query.q);
      const where = {
        status: status || undefined,
        OR: q
          ? [
              { reason: { contains: q } },
              { details: { contains: q } },
              { reporter: { name: { contains: q } } },
              { reported: { name: { contains: q } } },
            ]
          : undefined,
      };
      const [total, reports] = await Promise.all([
        prisma.datingReport.count({ where }),
        prisma.datingReport.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
        }),
      ]);
      res.json({
        reports: await Promise.all(reports.map((report) => serializeAdminDatingReport(report.id))),
        page,
        pageSize,
        total,
      });
    }),
  );

  adminRouter.post(
    "/dating/profiles/:id/hide",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ profile: await hideDatingProfile(admin.id, routeParam(req.params.id), true) });
    }),
  );

  adminRouter.post(
    "/dating/profiles/:id/unhide",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ profile: await hideDatingProfile(admin.id, routeParam(req.params.id), false) });
    }),
  );

  adminRouter.delete(
    "/dating/profiles/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      await deleteDatingProfileAsAdmin(admin.id, routeParam(req.params.id));
      res.json({ ok: true });
    }),
  );

  adminRouter.delete(
    "/dating/photos/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ profile: await removeDatingPhotoAsAdmin(admin.id, routeParam(req.params.id)) });
    }),
  );

  adminRouter.post(
    "/dating/profiles/:id/suspend",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const profile = await prisma.datingProfile.findUnique({ where: { id: routeParam(req.params.id) } });
      if (!profile) throw new HttpError(404, "Dating profile not found");
      const body = z.object({ reason: z.string().max(240).optional() }).parse(req.body ?? {});
      await suspendAccount({
        adminId: admin.id,
        userId: profile.userId,
        reason: body.reason?.trim() || "Suspended from Dating moderation",
      });
      await hideDatingProfile(admin.id, profile.id, true);
      res.json({ profile: await serializeAdminDatingProfile(profile.id) });
    }),
  );

  adminRouter.post(
    "/dating/profiles/:id/ban",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const profile = await prisma.datingProfile.findUnique({
        where: { id: routeParam(req.params.id) },
        include: { user: true },
      });
      if (!profile) throw new HttpError(404, "Dating profile not found");
      await suspendAccount({
        adminId: admin.id,
        userId: profile.userId,
        reason: `Banned from Bunny after Dating review of ${profile.user.email}`,
        action: "ban_user",
      });
      await hideDatingProfile(admin.id, profile.id, true);
      await writeAuditLog({
        actorId: admin.id,
        action: "ban_dating_user",
        targetType: "dating_profile",
        targetId: profile.id,
        details: `Banned ${profile.user.email} and hid their Dating profile`,
      });
      res.json({ profile: await serializeAdminDatingProfile(profile.id) });
    }),
  );

  adminRouter.delete(
    "/dating/reports/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      await deleteDatingReportRecord(admin.id, routeParam(req.params.id));
      res.json({ ok: true, deleted: true });
    }),
  );

  adminRouter.post(
    "/dating/reports/:id/resolve",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({ action: z.enum(["resolve", "dismiss", "hide_profile", "suspend_user"]) })
        .parse(req.body ?? {});
      res.json({ report: await resolveDatingReport({ adminId: admin.id, reportId: routeParam(req.params.id), action: body.action }) });
    }),
  );

  adminRouter.get(
    "/marketplace/listings",
    asyncHandler(async (req, res) => {
      const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
      const q = queryString(req.query.q);
      const category = queryString(req.query.category);
      const city = queryString(req.query.city);
      const county = queryString(req.query.county);
      const status = queryString(req.query.status);
      const minPrice = queryNumber(req.query.minPrice);
      const maxPrice = queryNumber(req.query.maxPrice);
      const minPhotos = queryNumber(req.query.minPhotos);
      const minReports = queryNumber(req.query.minReports);
      if (category && !(MARKETPLACE_CATEGORIES as readonly string[]).includes(category)) {
        throw new HttpError(400, "Choose a Marketplace category");
      }
      if (status && !(MARKETPLACE_STATUSES as readonly string[]).includes(status)) {
        throw new HttpError(400, "Choose a listing status");
      }
      const listings = await prisma.marketplaceListing.findMany({
        where: {
          category: category || undefined,
          city: city ? { contains: city } : undefined,
          county: county ? { contains: county } : undefined,
          status: status || undefined,
          ...(minPrice !== null || maxPrice !== null
            ? {
                priceCents: {
                  ...(minPrice !== null ? { gte: Math.round(minPrice * 100) } : {}),
                  ...(maxPrice !== null ? { lte: Math.round(maxPrice * 100) } : {}),
                },
              }
            : {}),
          OR: q
            ? [
                { title: { contains: q } },
                { description: { contains: q } },
                { city: { contains: q } },
                { county: { contains: q } },
                { seller: { name: { contains: q } } },
              ]
            : undefined,
        },
        orderBy: { updatedAt: "desc" },
      });
      const serialized = await Promise.all(listings.map((listing: { id: string }) => serializeAdminMarketplaceListing(listing.id)));
      const filtered = serialized.filter((listing) => {
        if (minPhotos !== null && listing.photoCount < minPhotos) return false;
        if (minReports !== null && listing.reportCount < minReports) return false;
        return true;
      });
      res.json({
        listings: filtered.slice(skip, skip + pageSize),
        page,
        pageSize,
        total: filtered.length,
      });
    }),
  );

  adminRouter.get(
    "/marketplace/reports",
    asyncHandler(async (req, res) => {
      const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
      const status = queryString(req.query.status);
      const q = queryString(req.query.q);
      const where = {
        status: status || undefined,
        OR: q
          ? [
              { reason: { contains: q } },
              { details: { contains: q } },
              { reporter: { name: { contains: q } } },
              { listing: { title: { contains: q } } },
              { listing: { seller: { name: { contains: q } } } },
            ]
          : undefined,
      };
      const [total, reports] = await Promise.all([
        prisma.marketplaceReport.count({ where }),
        prisma.marketplaceReport.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
        }),
      ]);
      res.json({
        reports: await Promise.all(reports.map((report) => serializeAdminMarketplaceReport(report.id))),
        page,
        pageSize,
        total,
      });
    }),
  );

  adminRouter.delete(
    "/marketplace/listings/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      await permanentlyDeleteMarketplaceListing(admin.id, routeParam(req.params.id));
      res.json({ ok: true, deleted: true });
    }),
  );

  adminRouter.post(
    "/marketplace/listings/:id/remove",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const listing = await serializeAdminMarketplaceListing(routeParam(req.params.id));
      res.json({
        listing: await setMarketplaceListingStatus({
          adminId: admin.id,
          listingId: listing.id,
          status: "removed",
          action: "remove_marketplace_listing",
          details: `Removed listing ${listing.title}`,
        }),
      });
    }),
  );

  adminRouter.post(
    "/marketplace/listings/:id/restore",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      res.json({ listing: await restoreMarketplaceListing(admin.id, routeParam(req.params.id)) });
    }),
  );

  adminRouter.post(
    "/marketplace/listings/:id/sold",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const listing = await serializeAdminMarketplaceListing(routeParam(req.params.id));
      res.json({
        listing: await setMarketplaceListingStatus({
          adminId: admin.id,
          listingId: listing.id,
          status: "sold",
          action: "mark_marketplace_listing_sold",
          details: `Marked listing ${listing.title} as sold`,
        }),
      });
    }),
  );

  adminRouter.post(
    "/marketplace/listings/:id/suspend-seller",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const listing = await prisma.marketplaceListing.findUnique({
        where: { id: routeParam(req.params.id) },
        include: { seller: true },
      });
      if (!listing) throw new HttpError(404, "Listing not found");
      const body = z.object({ reason: z.string().max(240).optional() }).parse(req.body ?? {});
      await suspendAccount({
        adminId: admin.id,
        userId: listing.sellerId,
        reason: body.reason?.trim() || `Suspended seller of ${listing.title}`,
      });
      res.json({ listing: await serializeAdminMarketplaceListing(listing.id) });
    }),
  );

  adminRouter.delete(
    "/marketplace/reports/:id",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      await deleteMarketplaceReportRecord(admin.id, routeParam(req.params.id));
      res.json({ ok: true, deleted: true });
    }),
  );

  adminRouter.post(
    "/marketplace/reports/:id/resolve",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({ action: z.enum(["resolve", "dismiss", "remove_listing", "suspend_seller"]) })
        .parse(req.body ?? {});
      res.json({
        report: await resolveMarketplaceReport({
          adminId: admin.id,
          reportId: routeParam(req.params.id),
          action: body.action,
        }),
      });
    }),
  );

  adminRouter.get(
    "/marketplace/disputes",
    asyncHandler(async (_req, res) => {
      const disputes = await prisma.marketplaceDispute.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          openedBy: true,
          order: { include: { listing: true, buyer: true, seller: true, payment: true } },
        },
      });
      res.json({
        disputes: disputes.map((dispute) => ({
          id: dispute.id,
          orderId: dispute.orderId,
          listingId: dispute.listingId,
          listingTitle: dispute.order.listing.title,
          reason: dispute.reason,
          details: dispute.details,
          status: dispute.status,
          resolution: dispute.resolution,
          resolutionNote: dispute.resolutionNote,
          refundAmountCents: dispute.refundAmountCents,
          createdAt: dispute.createdAt.toISOString(),
          resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
          buyerName: dispute.order.buyer.name,
          sellerName: dispute.order.seller.name,
          openedByName: dispute.openedBy.name,
          paymentStatus: dispute.order.payment?.status || "",
          paymentAmountCents: dispute.order.payment?.amountCents || 0,
        })),
      });
    }),
  );

  adminRouter.post(
    "/marketplace/disputes/:id/resolve",
    asyncHandler(async (req, res) => {
      const admin = (req as AuthedRequest).user;
      const body = z
        .object({
          action: z.enum(["release", "partial_refund", "full_refund"]),
          refundAmountCents: z.number().int().positive().optional(),
          refundAmount: z.number().positive().optional(),
          resolutionNote: z.string().max(800).optional(),
        })
        .parse(req.body ?? {});
      const { resolveMarketplaceDispute } = await import("../lib/marketplaceOrders.js");
      const refundAmountCents =
        body.refundAmountCents ?? (body.refundAmount ? Math.round(body.refundAmount * 100) : undefined);
      const dispute = await resolveMarketplaceDispute({
        disputeId: routeParam(req.params.id),
        adminId: admin.id,
        action: body.action,
        refundAmountCents,
        resolutionNote: body.resolutionNote,
      });
      await writeAuditLog({
        actorId: admin.id,
        action: `resolve_marketplace_dispute_${body.action}`,
        targetType: "marketplace_dispute",
        targetId: dispute.id,
        details: body.resolutionNote?.trim() || `${body.action} on ${dispute.order.listing.title}`,
      });
      res.json({
        dispute: {
          id: dispute.id,
          status: dispute.status,
          resolution: dispute.resolution,
        },
      });
    }),
  );
}
