import { Router } from "express";
import { z } from "zod";
import {
  CURRENCIES,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  currencyForCountry,
  isCustomServiceGroup,
  isSupportedCountry,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { helpOfferInclude, listOpenHelpOffers, serializeHelpOffer } from "../lib/helpOffers.js";
import { assertNoContactInfo } from "../lib/contactFilter.js";
import { assertNoProhibitedServices } from "../lib/marketplacePolicy.js";
import { resolveLiveCategory } from "../lib/settings.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const helpOffersRouter = Router();

const offerSchema = z.object({
  title: z.string().min(3).max(80),
  description: z.string().min(10).max(1200),
  category: z.string().max(80).optional(),
  categoryGroup: z.string().optional(),
  country: z.string().length(2).refine((code) => isSupportedCountry(code), "Unknown country"),
  city: z.string().min(2),
  county: z.string().max(80).optional(),
  postalCode: z.string().max(20).optional(),
  rateType: z.enum(["flat", "hourly"]),
  rateAmount: z.number().positive(),
  currency: z.string().length(3).optional(),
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
  return { name: live.name, group: live.group };
}

function normalizeCurrency(value: string | undefined, country: string) {
  const currency = (value || currencyForCountry(country)).toUpperCase();
  if (!(CURRENCIES as readonly string[]).includes(currency)) throw new HttpError(400, "Unknown currency");
  return currency;
}

helpOffersRouter.get(
  "/",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const county = typeof req.query.county === "string" ? req.query.county.trim() : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    res.json({ offers: await listOpenHelpOffers({ country, city, county, q }) });
  }),
);

helpOffersRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).user.id;
    const offers = await prisma.helpOffer.findMany({
      where: { userId },
      include: helpOfferInclude,
      orderBy: { createdAt: "desc" },
    });
    res.json({ offers: await Promise.all(offers.map(serializeHelpOffer)) });
  }),
);

helpOffersRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = offerSchema.parse(req.body);
    assertNoContactInfo(body.title, body.description);
    assertNoProhibitedServices(body.title, body.description);
    const liveCategory = await normalizeCategory(body.category);
    if (!user.offerServices) {
      await prisma.user.update({ where: { id: user.id }, data: { offerServices: true } });
    }
    const offer = await prisma.helpOffer.create({
      data: {
        userId: user.id,
        title: body.title.trim(),
        description: body.description.trim(),
        category: liveCategory.name,
        categoryGroup: liveCategory.group || normalizeGroup(body.categoryGroup),
        country: body.country.toUpperCase(),
        city: body.city.trim(),
        county: body.county?.trim() || "",
        postalCode: body.postalCode?.trim() || user.postalCode || "",
        rateType: body.rateType,
        rateAmount: body.rateAmount,
        currency: normalizeCurrency(body.currency, body.country),
        status: "open",
      },
      include: helpOfferInclude,
    });
    res.status(201).json({ offer: await serializeHelpOffer(offer) });
  }),
);

helpOffersRouter.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const offer = await prisma.helpOffer.findUnique({
      where: { id: routeParam(req.params.id) },
      include: helpOfferInclude,
    });
    const viewer = (req as AuthedRequest).user;
    if (!offer || (offer.status !== "open" && offer.userId !== viewer?.id)) {
      throw new HttpError(404, "Help offer not found");
    }
    res.json({ offer: await serializeHelpOffer(offer) });
  }),
);

helpOffersRouter.post(
  "/:id/close",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const offer = await prisma.helpOffer.findUnique({
      where: { id: routeParam(req.params.id) },
      include: helpOfferInclude,
    });
    if (!offer || offer.userId !== user.id) throw new HttpError(404, "Help offer not found");
    const updated = await prisma.helpOffer.update({
      where: { id: offer.id },
      data: { status: "closed" },
      include: helpOfferInclude,
    });
    res.json({ offer: await serializeHelpOffer(updated) });
  }),
);
