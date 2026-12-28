import { Router } from "express";
import { z } from "zod";
import {
  CURRENCIES,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  categoryByName,
  currencyForCountry,
  DATING_PAID_JOB_REJECTED_MESSAGE,
  isCustomServiceGroup,
  isDatingJobCategory,
  isSupportedCountry,
} from "@bunny/shared";
import { prisma, runDbBatch } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { toHelperListing } from "../lib/helpers.js";
import { listPlatformCategories } from "../lib/settings.js";
import { assertNoAdvertisingSpam, assertNoContactInfo, assertNoDatingContactInfo } from "../lib/contactFilter.js";
import { assertNoProhibitedServices } from "../lib/marketplacePolicy.js";
import { toPublicUser, toSessionUser } from "../lib/users.js";
import { parseOptionalGeoInput } from "../lib/geo.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const usersRouter = Router();

usersRouter.patch(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        name: z.string().min(2).optional(),
        country: z.string().length(2).refine((code) => isSupportedCountry(code), "Unknown country").optional(),
        city: z.string().optional(),
        postalCode: z.string().optional(),
        zip: z.string().optional(),
        currency: z.string().length(3).optional(),
        bio: z.string().max(600).optional(),
        skills: z.array(z.string()).optional(),
        availability: z.string().max(160).optional(),
        serviceExperience: z.string().max(800).optional(),
        latitude: z.number().min(-90).max(90).nullable().optional(),
        longitude: z.number().min(-180).max(180).nullable().optional(),
      })
      .parse(req.body);
    assertNoContactInfo(body.name, body.bio, body.serviceExperience);
    assertNoDatingContactInfo(body.bio);
    assertNoAdvertisingSpam(body.bio);
    assertNoProhibitedServices(body.bio, body.serviceExperience);
    const geo =
      body.latitude !== undefined || body.longitude !== undefined
        ? parseOptionalGeoInput(body.latitude, body.longitude)
        : null;
    const user = await prisma.user.update({
      where: { id: (req as AuthedRequest).user.id },
      data: {
        name: body.name?.trim(),
        country: body.country?.toUpperCase(),
        city: body.city?.trim(),
        postalCode: (body.postalCode || body.zip)?.trim(),
        currency: body.currency?.toUpperCase() || (body.country ? currencyForCountry(body.country) : undefined),
        bio: body.bio?.trim(),
        skills: body.skills ? JSON.stringify(body.skills.map((s) => s.trim()).filter(Boolean)) : undefined,
        availability: body.availability?.trim(),
        serviceExperience: body.serviceExperience?.trim(),
        ...(geo ? { latitude: geo.latitude, longitude: geo.longitude } : {}),
      },
    });
    res.json({ user: await toSessionUser(user) });
  }),
);

usersRouter.get(
  "/me/location",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({
      latitude: user.latitude,
      longitude: user.longitude,
      enabled: user.latitude != null && user.longitude != null,
    });
  }),
);

usersRouter.patch(
  "/me/location",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        latitude: z.number().min(-90).max(90).nullable().optional(),
        longitude: z.number().min(-180).max(180).nullable().optional(),
        enabled: z.boolean().optional(),
      })
      .parse(req.body ?? {});
    if (body.enabled === undefined && body.latitude === undefined && body.longitude === undefined) {
      throw new HttpError(400, "Send latitude and longitude, or set enabled to false");
    }
    const clear = body.enabled === false || (body.latitude === null && body.longitude === null);
    if (!clear && (body.latitude == null || body.longitude == null)) {
      throw new HttpError(400, "Turn location on with both latitude and longitude");
    }
    const geo = clear
      ? { latitude: null as number | null, longitude: null as number | null }
      : parseOptionalGeoInput(body.latitude, body.longitude);
    const user = await prisma.user.update({
      where: { id: (req as AuthedRequest).user.id },
      data: { latitude: geo.latitude, longitude: geo.longitude },
    });
    res.json({
      latitude: user.latitude,
      longitude: user.longitude,
      enabled: user.latitude != null && user.longitude != null,
    });
  }),
);

usersRouter.patch(
  "/me/settings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        offerServices: z.boolean().optional(),
        notifyEmail: z.boolean().optional(),
        notifyInApp: z.boolean().optional(),
        availability: z.string().max(160).optional(),
        availableToday: z.boolean().optional(),
      })
      .parse(req.body ?? {});
    const user = await prisma.user.update({
      where: { id: (req as AuthedRequest).user.id },
      data: {
        offerServices: body.offerServices,
        notifyEmail: body.notifyEmail,
        notifyInApp: body.notifyInApp,
        availability: body.availability?.trim(),
        availableToday: body.availableToday,
      },
    });
    res.json({ user: await toSessionUser(user) });
  }),
);

usersRouter.patch(
  "/me/services",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        offerServices: z.boolean(),
        availability: z.string().max(160).optional(),
        serviceExperience: z.string().max(800).optional(),
        availableToday: z.boolean().optional(),
        bringsOwnTools: z.boolean().optional(),
        hasTruckVan: z.boolean().optional(),
        services: z
          .array(
            z.object({
              category: z.string().min(2).max(80),
              rateType: z.enum(["flat", "hourly"]),
              rateAmount: z.number().positive(),
              experience: z.string().max(400).optional(),
            }),
          )
          .max(80),
      })
      .parse(req.body);
    assertNoContactInfo(...body.services.map((service) => service.experience), body.serviceExperience);
    assertNoProhibitedServices(...body.services.map((service) => service.experience), body.serviceExperience);
    const current = (req as AuthedRequest).user;
    const liveCategories = await listPlatformCategories();
    const allowed = new Set(liveCategories.map((category) => category.name));
    for (const service of body.services) {
      if (isDatingJobCategory(service.category)) {
        throw new HttpError(400, DATING_PAID_JOB_REJECTED_MESSAGE);
      }
      if (!allowed.has(service.category)) throw new HttpError(400, `Unknown or hidden category: ${service.category}`);
    }
    const customCount = await prisma.helperService.count({ where: { userId: current.id, isCustom: true } });
    if (body.offerServices && body.services.length === 0 && customCount === 0) {
      throw new HttpError(400, "Pick at least one category or add a custom service");
    }
    const offering = body.offerServices && (body.services.length > 0 || customCount > 0);
    const currency = current.currency || currencyForCountry(current.country);
    const customServices = await prisma.helperService.findMany({ where: { userId: current.id, isCustom: true } });
    await runDbBatch([
      prisma.helperService.deleteMany({ where: { userId: current.id, isCustom: false } }),
      prisma.user.update({
        where: { id: current.id },
        data: {
          offerServices: offering,
          availability: body.availability?.trim() ?? current.availability,
          serviceExperience: body.serviceExperience?.trim() ?? current.serviceExperience,
          availableToday: body.availableToday ?? current.availableToday,
          bringsOwnTools: body.bringsOwnTools ?? current.bringsOwnTools,
          hasTruckVan: body.hasTruckVan ?? current.hasTruckVan,
          skills: JSON.stringify([
            ...body.services.map((service) => service.category),
            ...customServices.map((service) => service.title),
          ]),
        },
      }),
      ...body.services.map((service) =>
        prisma.helperService.create({
          data: {
            userId: current.id,
            category: service.category,
            title: service.category,
            description: service.experience?.trim() || "",
            isCustom: false,
            categoryGroup: liveCategories.find((category) => category.name === service.category)?.group || categoryByName(service.category)?.group || "",
            rateType: service.rateType,
            rateAmount: service.rateAmount,
            currency,
            experience: service.experience?.trim() || "",
          },
        }),
      ),
    ]);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: current.id } });
    res.json({ user: await toSessionUser(user) });
  }),
);

const customServiceSchema = z.object({
  title: z.string().min(3).max(80),
  description: z.string().min(10).max(800),
  rateType: z.enum(["flat", "hourly"]),
  rateAmount: z.number().positive(),
  currency: z.string().length(3).optional(),
  categoryGroup: z.string().optional(),
});

function normalizeCustomGroup(value?: string) {
  const group = (value || CUSTOM_SERVICE_DEFAULT_GROUP).trim();
  if (!isCustomServiceGroup(group)) throw new HttpError(400, "Unknown category group");
  return group;
}

usersRouter.post(
  "/me/custom-services",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = (req as AuthedRequest).user;
    const body = customServiceSchema.parse(req.body);
    assertNoContactInfo(body.title, body.description);
    assertNoProhibitedServices(body.title, body.description);
    const count = await prisma.helperService.count({ where: { userId: current.id, isCustom: true } });
    if (count >= 20) throw new HttpError(400, "You can list up to 20 custom services");
    const currency = (body.currency || current.currency || currencyForCountry(current.country)).toUpperCase();
    if (!(CURRENCIES as readonly string[]).includes(currency)) throw new HttpError(400, "Unknown currency");
    const group = normalizeCustomGroup(body.categoryGroup);
    await prisma.helperService.create({
      data: {
        userId: current.id,
        category: CUSTOM_CATEGORY_NAME,
        title: body.title.trim(),
        description: body.description.trim(),
        isCustom: true,
        categoryGroup: group,
        rateType: body.rateType,
        rateAmount: body.rateAmount,
        currency,
        experience: body.description.trim(),
      },
    });
    const customTitles = (
      await prisma.helperService.findMany({ where: { userId: current.id, isCustom: true }, orderBy: { title: "asc" } })
    ).map((service) => service.title);
    const builtIn = (
      await prisma.helperService.findMany({ where: { userId: current.id, isCustom: false } })
    ).map((service) => service.category);
    const user = await prisma.user.update({
      where: { id: current.id },
      data: { offerServices: true, skills: JSON.stringify([...builtIn, ...customTitles]) },
    });
    res.status(201).json({ user: await toSessionUser(user) });
  }),
);

usersRouter.patch(
  "/me/custom-services/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = (req as AuthedRequest).user;
    const existing = await prisma.helperService.findFirst({
      where: { id: routeParam(req.params.id), userId: current.id, isCustom: true },
    });
    if (!existing) throw new HttpError(404, "Custom service not found");
    const body = customServiceSchema.partial().parse(req.body);
    assertNoContactInfo(body.title, body.description);
    assertNoProhibitedServices(body.title ?? existing.title, body.description ?? existing.description);
    const currency = body.currency ? body.currency.toUpperCase() : undefined;
    if (currency && !(CURRENCIES as readonly string[]).includes(currency)) throw new HttpError(400, "Unknown currency");
    await prisma.helperService.update({
      where: { id: existing.id },
      data: {
        title: body.title?.trim(),
        description: body.description?.trim(),
        experience: body.description?.trim(),
        rateType: body.rateType,
        rateAmount: body.rateAmount,
        currency,
        categoryGroup: body.categoryGroup ? normalizeCustomGroup(body.categoryGroup) : undefined,
      },
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: current.id } });
    res.json({ user: await toSessionUser(user) });
  }),
);

usersRouter.delete(
  "/me/custom-services/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = (req as AuthedRequest).user;
    const existing = await prisma.helperService.findFirst({
      where: { id: routeParam(req.params.id), userId: current.id, isCustom: true },
    });
    if (!existing) throw new HttpError(404, "Custom service not found");
    await prisma.helperService.delete({ where: { id: existing.id } });
    const remaining = await prisma.helperService.findMany({
      where: { userId: current.id },
      orderBy: [{ isCustom: "asc" }, { category: "asc" }, { title: "asc" }],
    });
    const user = await prisma.user.update({
      where: { id: current.id },
      data: {
        skills: JSON.stringify([
          ...remaining.filter((service) => !service.isCustom).map((service) => service.category),
          ...remaining.filter((service) => service.isCustom).map((service) => service.title),
        ]),
        offerServices: remaining.length > 0 ? current.offerServices : false,
      },
    });
    res.json({ user: await toSessionUser(user) });
  }),
);

usersRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { services: true },
    });
    if (!user) throw new HttpError(404, "User not found");
    const reviews = await prisma.review.findMany({
      where: { revieweeId: user.id, hidden: false },
      include: { reviewer: true, reviewee: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    res.json({
      user: await toPublicUser(user),
      helper: await toHelperListing(user),
      reviews: reviews.map((review) => ({
        id: review.id,
        jobId: review.jobId,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt.toISOString(),
        reviewer: { id: review.reviewer.id, name: review.reviewer.name },
        reviewee: { id: review.reviewee.id, name: review.reviewee.name },
      })),
    });
  }),
);
