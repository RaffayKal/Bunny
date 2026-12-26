import { Router } from "express";
import { customServiceVisibleOnCategory, isDatingJobCategory } from "@bunny/shared";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { helperOffersServices, listCustomServices, listHelpers, toHelperListing } from "../lib/helpers.js";
import { listPlatformCategories, resolveLiveCategory } from "../lib/settings.js";
import { prisma } from "../db.js";

export const helpersRouter = Router();
export const categoriesRouter = Router();

async function resolveCategory(value: string) {
  return resolveLiveCategory(value);
}

categoriesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const lat = typeof req.query.lat === "string" ? req.query.lat : "";
    const lng = typeof req.query.lng === "string" ? req.query.lng : "";
    const radiusMiles = typeof req.query.radiusMiles === "string" ? req.query.radiusMiles : "";
    const helpers = await listHelpers({ country, city, lat, lng, radiusMiles });
    const customServices = await listCustomServices({ country, city, q: q || undefined, lat, lng, radiusMiles });
    const catalog = await listPlatformCategories({ paidJobsOnly: true });
    const categories = catalog
      .filter((category) =>
        !q ||
        category.name.toLowerCase().includes(q) ||
        category.description.toLowerCase().includes(q) ||
        category.slug.includes(q) ||
        category.group.toLowerCase().includes(q),
      )
      .map((category) => ({
        ...category,
        helperCount: helpers.filter((helper) =>
          helper.services.some(
            (service) =>
              (!service.isCustom && service.category === category.name) ||
              customServiceVisibleOnCategory(service, category),
          ),
        ).length,
      }));
    res.json({ categories, customServices });
  }),
);

helpersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const rawCategory = typeof req.query.category === "string" ? req.query.category : "";
    const resolved = rawCategory ? await resolveCategory(rawCategory) : null;
    if (rawCategory && (!resolved || !resolved.active || isDatingJobCategory(resolved.slug) || isDatingJobCategory(resolved.name))) {
      throw new HttpError(404, "Category not found");
    }
    const category = resolved?.name || "";
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const flag = (value: unknown) => value === "1" || value === "true";
    const helpers = await listHelpers({
      category: category || undefined,
      country,
      city,
      q,
      availableToday: flag(req.query.availableToday),
      bringsOwnTools: flag(req.query.bringsOwnTools),
      hasTruckVan: flag(req.query.hasTruckVan),
      lat: typeof req.query.lat === "string" ? req.query.lat : "",
      lng: typeof req.query.lng === "string" ? req.query.lng : "",
      radiusMiles: typeof req.query.radiusMiles === "string" ? req.query.radiusMiles : "",
    });
    const customServices = await listCustomServices({
      category: category || undefined,
      country,
      city,
      q: q || undefined,
      lat: typeof req.query.lat === "string" ? req.query.lat : "",
      lng: typeof req.query.lng === "string" ? req.query.lng : "",
      radiusMiles: typeof req.query.radiusMiles === "string" ? req.query.radiusMiles : "",
    });
    res.json({ helpers, customServices, category: category ? (resolved ?? (await resolveCategory(category))) : null });
  }),
);

helpersRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { services: true },
    });
    if (!user || !helperOffersServices(user)) throw new HttpError(404, "Helper not found");
    const reviews = await prisma.review.findMany({
      where: { revieweeId: user.id },
      include: { reviewer: true, reviewee: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    res.json({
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
