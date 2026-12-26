import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { helperOffersServices } from "./helpers.js";
import { HttpError } from "./http.js";
import { notifyUsers } from "./email.js";

export const AVAILABILITY_OFFER_MESSAGE = "Available for this job.";

export async function recordHireInterest(opts: {
  hirer: User;
  helperId: string;
  category: string;
  serviceId?: string;
  city?: string;
  country?: string;
}) {
  const helper = await prisma.user.findUnique({ where: { id: opts.helperId }, include: { services: true } });
  if (!helper || !helperOffersServices(helper)) throw new HttpError(404, "Helper is not available");
  if (helper.id === opts.hirer.id) throw new HttpError(400, "You cannot book yourself");

  const existing = await prisma.hireInterest.findUnique({
    where: {
      hirerId_helperId_category: {
        hirerId: opts.hirer.id,
        helperId: helper.id,
        category: opts.category,
      },
    },
  });

  const interest = await prisma.hireInterest.upsert({
    where: {
      hirerId_helperId_category: {
        hirerId: opts.hirer.id,
        helperId: helper.id,
        category: opts.category,
      },
    },
    update: {
      status: "pending",
      serviceId: opts.serviceId || "",
      city: (opts.city || opts.hirer.city || "").trim(),
      country: (opts.country || opts.hirer.country || "US").toUpperCase(),
    },
    create: {
      hirerId: opts.hirer.id,
      helperId: helper.id,
      serviceId: opts.serviceId || "",
      category: opts.category,
      city: (opts.city || opts.hirer.city || "").trim(),
      country: (opts.country || opts.hirer.country || "US").toUpperCase(),
    },
  });

  if (!existing || existing.status !== "pending") {
    await notifyUsers(
      [helper.email],
      "A hirer is interested in hiring you on Bunny",
      [
        `${opts.hirer.name} is interested in hiring you for ${opts.category}${interest.city ? ` in ${interest.city}` : ""}.`,
        "Open Bunny to review this interest.",
        "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and accept the job.",
        "This alert does not include phone numbers, email addresses, or other contact details.",
      ].join("\n"),
    );
  }

  return interest;
}

export async function markHireInterestConverted(hirerId: string, helperId: string, category: string) {
  await prisma.hireInterest.updateMany({
    where: { hirerId, helperId, category, status: "pending" },
    data: { status: "converted" },
  });
}
