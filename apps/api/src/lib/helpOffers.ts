import type { HelpOffer, User } from "@prisma/client";
import type { HelpOfferDto } from "@bunny/shared";
import { prisma } from "../db.js";

export async function serializeHelpOffer(
  offer: HelpOffer & { user: Pick<User, "id" | "name" | "city" | "country" | "offerServices"> },
): Promise<HelpOfferDto> {
  return {
    id: offer.id,
    title: offer.title,
    description: offer.description,
    category: offer.category,
    categoryGroup: offer.categoryGroup,
    country: offer.country,
    city: offer.city,
    county: offer.county,
    postalCode: offer.postalCode,
    rateType: offer.rateType === "hourly" ? "hourly" : "flat",
    rateAmount: offer.rateAmount,
    currency: offer.currency,
    status: offer.status,
    createdAt: offer.createdAt.toISOString(),
    helper: {
      id: offer.user.id,
      name: offer.user.name,
      city: offer.user.city,
      country: offer.user.country,
      offerServices: offer.user.offerServices,
    },
  };
}

export const helpOfferInclude = {
  user: { select: { id: true, name: true, city: true, country: true, offerServices: true, suspended: true } },
} as const;

export async function listOpenHelpOffers(opts: { country?: string; city?: string; county?: string; q?: string }) {
  const offers = await prisma.helpOffer.findMany({
    where: {
      status: "open",
      user: { suspended: false, offerServices: true },
      country: opts.country || undefined,
      city: opts.city ? { contains: opts.city } : undefined,
      county: opts.county ? { contains: opts.county } : undefined,
      OR: opts.q
        ? [
            { title: { contains: opts.q } },
            { description: { contains: opts.q } },
            { category: { contains: opts.q } },
            { city: { contains: opts.q } },
          ]
        : undefined,
    },
    include: helpOfferInclude,
    orderBy: { createdAt: "desc" },
  });
  return Promise.all(offers.map(serializeHelpOffer));
}
