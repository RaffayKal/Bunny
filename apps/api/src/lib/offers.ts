import { z } from "zod";
import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { assertNoContactInfo } from "./contactFilter.js";
import { helperIsBookable, helperOffersServices } from "./helpers.js";
import { HttpError } from "./http.js";
import { serializeJob, serializeOffer } from "./jobs.js";
import { authorizeJobPayment } from "./payments.js";
import { isMembershipActive } from "./users.js";

export const offerSchema = z.object({
  message: z.string().min(8).max(600),
  proposedAmount: z.number().positive(),
  rateNote: z.string().max(160).optional(),
});

export async function createOfferForOpenJob(jobId: string, user: User, rawBody: unknown) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || !job.isCustomRequest) throw new HttpError(404, "Open job not found");
  if (job.status !== "open") throw new HttpError(400, "This job is no longer open");
  if (job.posterId === user.id) throw new HttpError(400, "You cannot offer on your own request");
  if (!user.offerServices) throw new HttpError(400, "Turn on Offer Services before sending an offer");
  if (!isMembershipActive(user)) {
    throw new HttpError(402, "An active Bunny membership is required to send an offer", "MEMBERSHIP_REQUIRED");
  }
  if (!helperOffersServices(user)) throw new HttpError(400, "Helpers can send offers");
  const body = offerSchema.parse(rawBody);
  assertNoContactInfo(body.message, body.rateNote);
  const offer = await prisma.offer.upsert({
    where: { jobId_helperId: { jobId: job.id, helperId: user.id } },
    update: {
      message: body.message.trim(),
      proposedAmount: body.proposedAmount,
      rateNote: body.rateNote?.trim() || "",
      status: "pending",
    },
    create: {
      jobId: job.id,
      helperId: user.id,
      message: body.message.trim(),
      proposedAmount: body.proposedAmount,
      rateNote: body.rateNote?.trim() || "",
    },
    include: { helper: true },
  });
  return serializeOffer(offer);
}

const jobInclude = {
  poster: true,
  hiredHelper: true,
  _count: { select: { offers: { where: { status: "pending" } } } },
} as const;

export async function acceptOfferOnOpenJob(jobId: string, offerId: string, user: User) {
  if (!isMembershipActive(user)) {
    throw new HttpError(402, "An active Bunny membership is required to hire a helper", "MEMBERSHIP_REQUIRED");
  }
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { offers: { include: { helper: true } } },
  });
  if (!job || !job.isCustomRequest) throw new HttpError(404, "Open job not found");
  if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can accept an offer");
  if (job.status !== "open") throw new HttpError(400, "This job is no longer open");
  const offer = job.offers.find((item) => item.id === offerId);
  if (!offer || offer.status !== "pending") throw new HttpError(404, "Offer not found");
  const helper = await prisma.user.findUnique({ where: { id: offer.helperId } });
  if (!helper || !helperIsBookable(helper)) throw new HttpError(400, "That helper is no longer available");
  const amount = offer.proposedAmount || job.budgetAmount;

  const updated = await prisma.job.update({
    where: { id: job.id },
    data: {
      hiredHelperId: helper.id,
      agreedAmount: amount,
      status: "pending_acceptance",
    },
    include: jobInclude,
  });

  try {
    await authorizeJobPayment({
      jobId: job.id,
      hirer: user,
      worker: helper,
      amount,
      currency: job.currency,
    });
  } catch (error) {
    await prisma.job.update({
      where: { id: job.id },
      data: { hiredHelperId: null, agreedAmount: null, status: "open" },
    });
    throw error;
  }

  const { notifyUsers } = await import("./email.js");
  await notifyUsers(
    [user.email, helper.email],
    "New Bunny booking created",
    `A booking was created: ${updated.title}. This is a Protected Payment held until the hirer approves.`,
  );
  await prisma.offer.update({ where: { id: offer.id }, data: { status: "accepted" } });
  await prisma.offer.updateMany({
    where: { jobId: job.id, id: { not: offer.id }, status: "pending" },
    data: { status: "declined" },
  });

  const serialized = await serializeJob(updated, user.id);
  return { request: serialized, job: serialized, booking: serialized };
}
