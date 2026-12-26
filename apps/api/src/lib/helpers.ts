import type { HelperService, User } from "@prisma/client";
import type { BudgetType, CustomServiceListing, HelperListing, HelperServiceDto, OfferedServiceListing } from "@bunny/shared";
import {
  CUSTOM_CATEGORY_NAME,
  categoryByName,
  customServiceVisibleOnCategory,
  distanceForPoint,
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
  const loaded = user.services ?? (await prisma.helperService.findMany({ where: { userId: user.id } }));
  const offering = helperOffersServices({ ...user, services: loaded });
  const services = offering ? loaded.map(serializeService) : [];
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

export function helperOffersServices(user: User & { services?: HelperService[] }) {
  if (user.suspended) return false;
  if (!user.offerServices) return false;
  if (Array.isArray(user.services) && user.services.length === 0) return false;
  return true;
}

function cityFilter(city?: string) {
  const needle = city?.trim() || "";
  if (!needle) return undefined;
  return { OR: [{ city: { contains: needle } }, { city: "" }] };
}

function listedHelperWhere(opts: {
  country?: string;
  city?: string;
  q?: string;
  availableToday?: boolean;
  bringsOwnTools?: boolean;
  hasTruckVan?: boolean;
}) {
  return {
    suspended: false,
    offerServices: true,
    country: opts.country || undefined,
    availableToday: opts.availableToday ? true : undefined,
    bringsOwnTools: opts.bringsOwnTools ? true : undefined,
    hasTruckVan: opts.hasTruckVan ? true : undefined,
    services: { some: {} },
    AND: [cityFilter(opts.city) || {}, opts.q ? { OR: helperSearchOr(opts.q) } : {}],
  };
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
    where: listedHelperWhere(opts),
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
      ...listedHelperWhere({ country: opts.country, city: opts.city }),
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

function serviceMatchesBoardCategory(
  service: { isCustom: boolean; category: string; title?: string; categoryGroup?: string },
  category?: string,
) {
  if (!category) return true;
  const needle = category.trim().toLowerCase();
  if (!needle) return true;
  if (service.category.toLowerCase() === needle) return true;
  if ((service.categoryGroup || "").toLowerCase() === needle) return true;
  if ((service.title || "").toLowerCase().includes(needle)) return true;
  return serviceMatchesCategory(service, category);
}

function boardServiceSearchText(
  service: { title: string; description: string; category: string; categoryGroup: string; experience: string },
  helper: { name: string; city: string; bio: string; serviceExperience: string },
) {
  return [
    service.title,
    service.description,
    service.category,
    service.categoryGroup,
    service.experience,
    helper.name,
    helper.city,
    helper.bio,
    helper.serviceExperience,
  ]
    .join(" ")
    .toLowerCase();
}

export async function listBoardServices(opts: {
  country?: string;
  city?: string;
  category?: string;
  q?: string;
  sort?: string;
  lat?: string;
  lng?: string;
  radiusMiles?: string;
}): Promise<OfferedServiceListing[]> {
  const helpers = await prisma.user.findMany({
    where: listedHelperWhere({ country: opts.country, city: opts.city }),
    include: { services: true },
    orderBy: { name: "asc" },
  });
  const q = opts.q?.trim().toLowerCase() || "";
  const listings: Array<OfferedServiceListing & { helperRecord: User; createdAt: Date }> = [];
  for (const helper of helpers.filter(helperOffersServices)) {
    const listing = await toHelperListing(helper, opts.category);
    for (const service of helper.services) {
      if (!serviceMatchesBoardCategory(service, opts.category)) continue;
      if (q && !boardServiceSearchText(service, helper).includes(q)) continue;
      listings.push({
        ...serializeService(service),
        helper: listing,
        helperRecord: helper,
        createdAt: service.createdAt,
      });
    }
  }
  const sort = opts.sort === "highest_budget" || opts.sort === "lowest_budget" ? opts.sort : "newest";
  listings.sort((left, right) => {
    if (sort === "highest_budget") return right.rateAmount - left.rateAmount;
    if (sort === "lowest_budget") return left.rateAmount - right.rateAmount;
    return right.createdAt.getTime() - left.createdAt.getTime();
  });
  const viewerGeo = parseViewerGeo({ lat: opts.lat, lng: opts.lng, radiusMiles: opts.radiusMiles });
  const withDistance = listings.map((item) => ({
    ...item,
    distanceMiles: distanceForPoint(viewerGeo.point, pointFromRecord(item.helperRecord)),
  }));
  const visible =
    viewerGeo.point && viewerGeo.radiusMiles
      ? withDistance.filter(
          (item) => item.distanceMiles == null || item.distanceMiles <= viewerGeo.radiusMiles!,
        )
      : withDistance;
  const ordered = viewerGeo.point
    ? [...visible].sort((left, right) => {
        if (left.distanceMiles == null && right.distanceMiles == null) return 0;
        if (left.distanceMiles == null) return 1;
        if (right.distanceMiles == null) return -1;
        return left.distanceMiles - right.distanceMiles;
      })
    : visible;
  return ordered.map(({ helperRecord: _helperRecord, createdAt: _createdAt, ...item }) => ({
    ...item,
    helper: { ...item.helper, distanceMiles: item.distanceMiles },
  }));
}
