import type { HelperService, User } from "@prisma/client";
import type { BudgetType, CustomServiceListing, HelperListing, HelperServiceDto } from "@bunny/shared";
import {
  CUSTOM_CATEGORY_NAME,
  categoryByName,
  customServiceVisibleOnCategory,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { isMembershipActive, toPublicUser } from "./users.js";
import { applyDistance, parseViewerGeo, pointFromRecord } from "./geo.js";

export function serializeService(service: HelperService): HelperServiceDto {
  return {
    id: service.id,
    category: service.category,
    title: service.title || service.category,
    description: service.description || service.experience,
    isCustom: service.isCustom,
    categoryGroup: service.categoryGroup,
    rateType: service.rateType as BudgetType,
    rateAmount: service.rateAmount,
    currency: service.currency,
    experience: service.experience,
  };
}

function serviceMatchesCategory(
  service: { isCustom: boolean; category: string; title?: string; categoryGroup?: string },
  category?: string,
) {
  if (!category) return true;
  if (!service.isCustom && service.category === category) return true;
  const catalog = categoryByName(category);
  if (catalog && customServiceVisibleOnCategory(service, catalog)) return true;
  return Boolean(service.isCustom && (service.title === category || service.category === category));
}

export async function toHelperListing(
  user: User & { services?: HelperService[] },
  category?: string,
): Promise<HelperListing> {
  const publicUser = await toPublicUser(user);
  const services = (user.services ?? (await prisma.helperService.findMany({ where: { userId: user.id } }))).map(
    serializeService,
  );
  const matched =
    (category
      ? services.find((service) => !service.isCustom && service.category === category) ||
        services.find((service) => serviceMatchesCategory(service, category))
      : null) ||
    services[0] ||
    null;
  return {
    ...publicUser,
    services,
    matchedService: matched,
  };
}

export function helperOffersServices(user: User) {
  return user.offerServices && !user.suspended;
}

export function helperIsBookable(user: User) {
  return helperOffersServices(user) && isMembershipActive(user);
}

function helperSearchOr(q?: string) {
  if (!q) return undefined;
  return [
    { name: { contains: q } },
    { bio: { contains: q } },
    { serviceExperience: { contains: q } },
    { city: { contains: q } },
    { services: { some: { title: { contains: q } } } },
    { services: { some: { description: { contains: q } } } },
    { services: { some: { experience: { contains: q } } } },
    { services: { some: { category: { contains: q } } } },
    { services: { some: { categoryGroup: { contains: q } } } },
  ];
}

export async function listHelpers(opts: {
  category?: string;
  country?: string;
  city?: string;
  q?: string;
  availableToday?: boolean;
  bringsOwnTools?: boolean;
  hasTruckVan?: boolean;
  lat?: string;
  lng?: string;
  radiusMiles?: string;
}) {
  const helpers = await prisma.user.findMany({
    where: {
      offerServices: true,
      suspended: false,
      country: opts.country || undefined,
      city: opts.city ? { contains: opts.city } : undefined,
      availableToday: opts.availableToday ? true : undefined,
      bringsOwnTools: opts.bringsOwnTools ? true : undefined,
      hasTruckVan: opts.hasTruckVan ? true : undefined,
      services: { some: {} },
      OR: helperSearchOr(opts.q),
    },
    include: { services: true },
    orderBy: { name: "asc" },
  });
  const active = helpers.filter(
    (helper) => helperOffersServices(helper) && helper.services.some((service) => serviceMatchesCategory(service, opts.category)),
  );
  const listings = await Promise.all(active.map((helper) => toHelperListing(helper, opts.category)));
  const viewerGeo = parseViewerGeo({ lat: opts.lat, lng: opts.lng, radiusMiles: opts.radiusMiles });
  return applyDistance(
    listings.map((listing, index) => ({ listing, helper: active[index]! })),
    viewerGeo,
    (item) => pointFromRecord(item.helper),
  ).map((item) => ({ ...item.listing, distanceMiles: item.distanceMiles }));
}

export async function listCustomServices(opts: {
  category?: string;
  country?: string;
  city?: string;
  q?: string;
  lat?: string;
  lng?: string;
  radiusMiles?: string;
}): Promise<CustomServiceListing[]> {
  const helpers = await prisma.user.findMany({
    where: {
      offerServices: true,
      suspended: false,
      country: opts.country || undefined,
      city: opts.city ? { contains: opts.city } : undefined,
      services: { some: { isCustom: true } },
    },
    include: { services: true },
    orderBy: { name: "asc" },
  });
  const catalog = opts.category ? categoryByName(opts.category) : undefined;
  const q = opts.q?.trim().toLowerCase() || "";
  const listings: Array<CustomServiceListing & { helperRecord: User }> = [];
  for (const helper of helpers.filter(helperOffersServices)) {
    const listing = await toHelperListing(helper, opts.category || CUSTOM_CATEGORY_NAME);
    for (const service of helper.services.filter((item) => item.isCustom)) {
      if (catalog && !customServiceVisibleOnCategory(service, catalog) && service.category !== catalog.name) continue;
      if (
        q &&
        ![
          service.title,
          service.description,
          service.categoryGroup,
          helper.name,
          helper.city,
          helper.bio,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      ) {
        continue;
      }
      listings.push({ ...serializeService(service), helper: listing, helperRecord: helper });
    }
  }
  const viewerGeo = parseViewerGeo({ lat: opts.lat, lng: opts.lng, radiusMiles: opts.radiusMiles });
  return applyDistance(listings, viewerGeo, (item) => pointFromRecord(item.helperRecord)).map(
    ({ helperRecord: _helperRecord, ...item }) => ({
      ...item,
      helper: { ...item.helper, distanceMiles: item.distanceMiles },
    }),
  );
}
