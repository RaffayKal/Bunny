import { Router } from "express";
import { z } from "zod";
import {
  CURRENCIES,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  currencyForCountry,
  DATING_PAID_JOB_REJECTED_MESSAGE,
  isCustomServiceGroup,
  isDatingJobCategory,
  isSupportedCountry,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { serializeJob, serializeOffer } from "../lib/jobs.js";
import { assertNoContactInfo } from "../lib/contactFilter.js";
import { assertNoProhibitedServices } from "../lib/marketplacePolicy.js";
import { resolveLiveCategory } from "../lib/settings.js";
import { acceptOfferOnOpenJob, createOfferForOpenJob, markAvailableForOpenJob } from "../lib/offers.js";
import { listCustomServices } from "../lib/helpers.js";
import { toSessionUser } from "../lib/users.js";
import { optionalAuth, requireAuth, requireMemberToCommunicate, type AuthedRequest } from "../middleware/auth.js";
import { sortJobsByBudget } from "../lib/budgetSort.js";
import { applyDistance, parseOptionalGeoInput, parseViewerGeo, pointFromRecord, storedCoordinates } from "../lib/geo.js";

export const customRequestsRouter = Router();

const jobInclude = {
  poster: true,
  hiredHelper: true,
  _count: { select: { offers: { where: { status: "pending" } } } },
} as const;

const requestSchema = z.object({
  title: z.string().min(3).max(80),
  description: z.string().min(10).max(1200),
  category: z.string().max(80).optional(),
  categoryGroup: z.string().optional(),
  country: z.string().length(2).refine((code) => isSupportedCountry(code), "Unknown country"),
  city: z.string().min(2),
  county: z.string().max(80).optional(),
  neighborhood: z.string().max(80).optional(),
  postalCode: z.string().min(2),
  preferredDate: z.string().optional(),
  preferredTime: z.string().optional(),
  budgetType: z.enum(["flat", "hourly"]),
  budgetAmount: z.number().positive(),
  currency: z.string().length(3).optional(),
  hours: z.number().positive().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

function normalizeGroup(value?: string) {
  const group = (value || CUSTOM_SERVICE_DEFAULT_GROUP).trim();
  if (!isCustomServiceGroup(group)) throw new HttpError(400, "Unknown category group");
  return group;
}

async function normalizeCategory(value?: string) {
  const requested = (value || CUSTOM_CATEGORY_NAME).trim();
  if (!requested || requested === CUSTOM_CATEGORY_NAME) return { name: CUSTOM_CATEGORY_NAME, group: "" };
  const live = await resolveLiveCategory(requested);
  if (!live || !live.active) throw new HttpError(400, "Unknown or hidden category");
  if (isDatingJobCategory(live.slug) || isDatingJobCategory(live.name) || isDatingJobCategory(requested)) {
    throw new HttpError(400, DATING_PAID_JOB_REJECTED_MESSAGE);
  }
  return { name: live.name, group: live.group };
}

function normalizeCurrency(value: string | undefined, country: string) {
  const currency = (value || currencyForCountry(country)).toUpperCase();
  if (!(CURRENCIES as readonly string[]).includes(currency)) throw new HttpError(400, "Unknown currency");
  return currency;
}

async function loadOpenRequest(id: string) {
  const job = await prisma.job.findUnique({
    where: { id },
    include: { ...jobInclude, offers: { include: { helper: true }, orderBy: { createdAt: "desc" } } },
  });
  if (!job || !job.isCustomRequest) throw new HttpError(404, "Custom request not found");
  return job;
}

customRequestsRouter.get(
  "/",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const county = typeof req.query.county === "string" ? req.query.county.trim() : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "newest";
    const jobs = await prisma.job.findMany({
      where: {
        isCustomRequest: true,
        status: "open",
        category: { not: "Dating" },
        country: country || undefined,
        city: city ? { contains: city } : undefined,
        county: county ? { contains: county } : undefined,
        OR: q
          ? [
              { title: { contains: q } },
              { description: { contains: q } },
              { category: { contains: q } },
              { categoryGroup: { contains: q } },
              { city: { contains: q } },
              { county: { contains: q } },
            ]
          : undefined,
      },
      include: jobInclude,
      orderBy: { createdAt: "desc" },
    });
    const ordered =
      sort === "highest_budget"
        ? sortJobsByBudget(jobs, "desc")
        : sort === "lowest_budget"
          ? sortJobsByBudget(jobs, "asc")
          : jobs;
    const viewer = (req as AuthedRequest).user;
    const viewerId = viewer?.id;
    const viewerGeo = parseViewerGeo(req.query as Record<string, unknown>);
    const serialized = await Promise.all(
      ordered.map((job) => serializeJob(job, viewerId, { isAdmin: Boolean(viewer?.isAdmin) })),
    );
    const requests = applyDistance(
      serialized.map((request, index) => ({ request, record: ordered[index]! })),
      viewerGeo,
      (item) => pointFromRecord(item.record) || pointFromRecord(item.record.poster),
    ).map((item) => ({ ...item.request, distanceMiles: item.distanceMiles }));
    res.json({ requests });
  }),
);

customRequestsRouter.get(
  "/help-offers",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    res.json({
      offers: await listCustomServices({
        country,
        city,
        q: q || undefined,
        lat: typeof req.query.lat === "string" ? req.query.lat : "",
        lng: typeof req.query.lng === "string" ? req.query.lng : "",
        radiusMiles: typeof req.query.radiusMiles === "string" ? req.query.radiusMiles : "",
      }),
    });
  }),
);

customRequestsRouter.post(
  "/help-offers",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z
      .object({
        title: z.string().min(3).max(80),
        description: z.string().min(10).max(800),
        rateType: z.enum(["flat", "hourly"]),
        rateAmount: z.number().positive(),
        currency: z.string().length(3).optional(),
        categoryGroup: z.string().optional(),
      })
      .parse(req.body ?? {});
    assertNoContactInfo(body.title, body.description);
    assertNoProhibitedServices(body.title, body.description);
    const count = await prisma.helperService.count({ where: { userId: user.id, isCustom: true } });
    if (count >= 20) throw new HttpError(400, "You can list up to 20 help offers");
    const duplicate = await prisma.helperService.findFirst({
      where: {
        userId: user.id,
        isCustom: true,
        title: body.title.trim(),
        description: body.description.trim(),
      },
    });
    if (duplicate) throw new HttpError(409, "You already posted this Offer Help listing");
    const currency = (body.currency || user.currency || currencyForCountry(user.country)).toUpperCase();
    if (!(CURRENCIES as readonly string[]).includes(currency)) throw new HttpError(400, "Unknown currency");
    const group = normalizeGroup(body.categoryGroup);
    const service = await prisma.helperService.create({
      data: {
        userId: user.id,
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
      await prisma.helperService.findMany({ where: { userId: user.id, isCustom: true }, orderBy: { title: "asc" } })
    ).map((item) => item.title);
    const builtIn = (
      await prisma.helperService.findMany({ where: { userId: user.id, isCustom: false } })
    ).map((item) => item.category);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { offerServices: true, skills: JSON.stringify([...builtIn, ...customTitles]) },
    });
    res.status(201).json({
      offer: {
        id: service.id,
        title: service.title,
        description: service.description,
        rateType: service.rateType,
        rateAmount: service.rateAmount,
        currency: service.currency,
        categoryGroup: service.categoryGroup,
      },
      user: await toSessionUser(updated),
    });
  }),
);

customRequestsRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const userId = user.id;
    const jobs = await prisma.job.findMany({
      where: { isCustomRequest: true, posterId: userId },
      include: jobInclude,
      orderBy: { createdAt: "desc" },
    });
    res.json({
      requests: await Promise.all(jobs.map((job) => serializeJob(job, userId, { isAdmin: Boolean(user.isAdmin) }))),
    });
  }),
);

customRequestsRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = requestSchema.parse(req.body);
    assertNoContactInfo(body.title, body.description, body.neighborhood);
    assertNoProhibitedServices(body.title, body.description, body.neighborhood);
    const liveCategory = await normalizeCategory(body.category);
    const geo = storedCoordinates({
      ...parseOptionalGeoInput(body.latitude, body.longitude),
      postalCode: body.postalCode.trim(),
      city: body.city.trim(),
      country: body.country.toUpperCase(),
      county: body.county?.trim() || "",
    });
    const job = await prisma.job.create({
      data: {
        posterId: user.id,
        title: body.title.trim(),
        category: liveCategory.name,
        categoryGroup: liveCategory.group || normalizeGroup(body.categoryGroup),
        isCustomRequest: true,
        description: body.description.trim(),
        country: body.country.toUpperCase(),
        city: body.city.trim(),
        county: body.county?.trim() || "",
        neighborhood: body.neighborhood?.trim() || "",
        postalCode: body.postalCode.trim(),
        latitude: geo.latitude,
        longitude: geo.longitude,
        preferredDate: body.preferredDate || "",
        preferredTime: body.preferredTime || "",
        budgetType: body.budgetType,
        budgetAmount: body.budgetAmount,
        hours: body.hours && body.hours > 0 ? body.hours : null,
        currency: normalizeCurrency(body.currency, body.country),
        status: "open",
      },
      include: jobInclude,
    });
    res.status(201).json({ request: await serializeJob(job, user.id, { isAdmin: Boolean(user.isAdmin) }) });
  }),
);

customRequestsRouter.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const job = await loadOpenRequest(routeParam(req.params.id));
    const viewer = (req as AuthedRequest).user;
    const isParty = viewer && (viewer.id === job.posterId || viewer.id === job.hiredHelperId);
    if (job.status !== "open" && !isParty) {
      throw new HttpError(403, "This custom request is no longer open");
    }
    const offers =
      viewer && viewer.id === job.posterId
        ? await Promise.all(job.offers.map(serializeOffer))
        : viewer
          ? await Promise.all(job.offers.filter((offer) => offer.helperId === viewer.id).map(serializeOffer))
          : [];
    res.json({ request: await serializeJob(job, viewer?.id, { isAdmin: Boolean(viewer?.isAdmin) }), offers });
  }),
);

customRequestsRouter.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await loadOpenRequest(routeParam(req.params.id));
    if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can edit this request");
    if (job.status !== "open") throw new HttpError(400, "Only open custom requests can be edited");
    const body = requestSchema.partial().parse(req.body);
    assertNoContactInfo(body.title, body.description, body.neighborhood);
    assertNoProhibitedServices(body.title ?? job.title, body.description ?? job.description, body.neighborhood ?? job.neighborhood);
    const country = (body.country || job.country).toUpperCase();
    const liveCategory = body.category ? await normalizeCategory(body.category) : null;
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: {
        title: body.title?.trim(),
        description: body.description?.trim(),
        category: liveCategory?.name,
        categoryGroup: liveCategory?.group || (body.categoryGroup ? normalizeGroup(body.categoryGroup) : undefined),
        country: body.country ? country : undefined,
        city: body.city?.trim(),
        county: body.county?.trim(),
        neighborhood: body.neighborhood?.trim(),
        postalCode: body.postalCode?.trim(),
        ...storedCoordinates({
          ...(body.latitude !== undefined || body.longitude !== undefined
            ? parseOptionalGeoInput(body.latitude, body.longitude)
            : { latitude: job.latitude, longitude: job.longitude }),
          postalCode: body.postalCode?.trim() || job.postalCode,
          city: body.city?.trim() || job.city,
          country,
          county: body.county?.trim() || job.county,
        }),
        preferredDate: body.preferredDate,
        preferredTime: body.preferredTime,
        budgetType: body.budgetType,
        budgetAmount: body.budgetAmount,
        hours: body.hours ?? ((body.budgetType || job.budgetType) === "hourly" ? job.hours : null),
        currency: body.currency || body.country ? normalizeCurrency(body.currency, country) : undefined,
      },
      include: jobInclude,
    });
    res.json({ request: await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) }) });
  }),
);

customRequestsRouter.post(
  "/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await loadOpenRequest(routeParam(req.params.id));
    if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can cancel this request");
    if (job.status !== "open") throw new HttpError(400, "Only open custom requests can be cancelled here");
    await prisma.offer.updateMany({ where: { jobId: job.id, status: "pending" }, data: { status: "declined" } });
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "cancelled" },
      include: jobInclude,
    });
    res.json({ request: await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) }) });
  }),
);

customRequestsRouter.post(
  "/:id/available",
  requireAuth,
  asyncHandler(async (req, res) => {
    const offer = await markAvailableForOpenJob(routeParam(req.params.id), (req as AuthedRequest).user);
    res.status(201).json({ offer });
  }),
);

customRequestsRouter.post(
  "/:id/offers",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const offer = await createOfferForOpenJob(routeParam(req.params.id), user, req.body);
    res.status(201).json({ offer });
  }),
);

customRequestsRouter.post(
  "/:id/offers/:offerId/accept",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await acceptOfferOnOpenJob(routeParam(req.params.id), routeParam(req.params.offerId), user));
  }),
);

customRequestsRouter.post(
  "/:id/offers/:offerId/decline",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await loadOpenRequest(routeParam(req.params.id));
    if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can decline an offer");
    if (job.status !== "open") throw new HttpError(400, "This custom request is no longer open");
    const offer = job.offers.find((item) => item.id === routeParam(req.params.offerId));
    if (!offer || offer.status !== "pending") throw new HttpError(404, "Offer not found");
    const updated = await prisma.offer.update({
      where: { id: offer.id },
      data: { status: "declined" },
      include: { helper: true },
    });
    res.json({ offer: await serializeOffer(updated) });
  }),
);
