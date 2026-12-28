import { Router } from "express";
import { z } from "zod";
import {
  CURRENCIES,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  DISPUTE_REASONS,
  categoryByName,
  currencyForCountry,
  DATING_PAID_JOB_REJECTED_MESSAGE,
  isCustomServiceGroup,
  isDatingJobCategory,
  isSupportedCountry,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { helperOffersServices } from "../lib/helpers.js";
import { listJobBoard } from "../lib/jobBoard.js";
import { generateCheckInPin, serializeJob } from "../lib/jobs.js";
import { acceptOfferOnOpenJob, createOfferForOpenJob, markAvailableForOpenJob } from "../lib/offers.js";
import { markHireInterestConverted, recordHireInterest } from "../lib/hireInterest.js";
import { authorizeJobPayment, freezeJobPayment, refundJobPayment, releaseJobPayment, serializeJobPayment } from "../lib/payments.js";
import { enableLegalHoldForJob, saveIncomingPhotos, serializePhoto } from "../lib/photos.js";
import { notifyUsers } from "../lib/email.js";
import { bookingRateLimit, messageRateLimit, uploadRateLimit } from "../lib/rateLimit.js";
import { getSignOffWindowHours, resolveLiveCategory } from "../lib/settings.js";
import { maybePhotoUpload, uploadedFiles } from "../lib/upload.js";
import { assertNoContactInfo, isPreHireJob } from "../lib/contactFilter.js";
import { assertNoProhibitedServices } from "../lib/marketplacePolicy.js";
import { isMembershipActive } from "../lib/users.js";
import { parseOptionalGeoInput, storedCoordinates } from "../lib/geo.js";
import { optionalAuth, requireAuth, requireMember, requireMemberToCommunicate, type AuthedRequest } from "../middleware/auth.js";

export const jobsRouter = Router();
export const bookingsRouter = Router();

const jobInclude = {
  poster: true,
  hiredHelper: true,
  _count: { select: { offers: { where: { status: "pending" } } } },
} as const;

async function resolveCategory(value: string) {
  const live = await resolveLiveCategory(value);
  if (!live || !live.active) return null;
  return live.name;
}

async function createBooking(req: AuthedRequest, body: {
  helperId: string;
  category: string;
  serviceId?: string;
  description: string;
  country?: string;
  city: string;
  county?: string;
  neighborhood?: string;
  postalCode?: string;
  zip?: string;
  address?: string;
  preferredDate?: string;
  preferredTime?: string;
  budgetType?: "flat" | "hourly";
  budgetAmount?: number;
  hours?: number;
  agreedAmount?: number;
}) {
  const helper = await prisma.user.findUnique({
    where: { id: body.helperId },
    include: { services: true },
  });
  if (!helper || !helperOffersServices(helper)) throw new HttpError(404, "Helper is not available");
  if (helper.id === req.user.id) throw new HttpError(400, "You cannot book yourself");
  const category = (await resolveCategory(body.category)) || (body.serviceId ? CUSTOM_CATEGORY_NAME : "");
  if (!category) throw new HttpError(400, "Unknown or hidden category");
  if (isDatingJobCategory(category) || isDatingJobCategory(body.category)) {
    throw new HttpError(400, DATING_PAID_JOB_REJECTED_MESSAGE);
  }
  const catalog = categoryByName(category);
  const service = body.serviceId
    ? helper.services.find((item) => item.id === body.serviceId)
    : helper.services.find((item) => !item.isCustom && item.category === category) ||
      helper.services.find(
        (item) =>
          item.isCustom &&
          (category === CUSTOM_CATEGORY_NAME || (catalog && item.categoryGroup === catalog.group)),
      );
  if (!service) throw new HttpError(400, "This helper does not offer that category");
  assertNoContactInfo(body.description, body.neighborhood);
  assertNoProhibitedServices(body.description, body.neighborhood);
  const hours = body.hours && body.hours > 0 ? body.hours : null;
  const amount =
    body.agreedAmount ||
    body.budgetAmount ||
    (service.rateType === "hourly" && hours ? service.rateAmount * hours : service.rateAmount);
  const postalCode = (body.postalCode || body.zip || req.user.postalCode || "").trim();
  if (postalCode.length < 2) throw new HttpError(400, "Postal code is required");

  const job = await prisma.job.create({
    data: {
      posterId: req.user.id,
      hiredHelperId: helper.id,
      title: `${service.isCustom ? service.title || category : category} with ${helper.name}`,
      category: service.isCustom ? CUSTOM_CATEGORY_NAME : category,
      description: body.description.trim(),
      country: (body.country || req.user.country || helper.country || "US").toUpperCase(),
      city: body.city.trim(),
      county: body.county?.trim() || "",
      neighborhood: body.neighborhood?.trim() || "",
      postalCode,
      address: body.address?.trim() || "",
      preferredDate: body.preferredDate || "",
      preferredTime: body.preferredTime || "",
      budgetType: body.budgetType || (service.rateType as "flat" | "hourly"),
      budgetAmount: amount,
      hours,
      currency: service.currency || helper.currency,
      agreedAmount: amount,
      status: "pending_acceptance",
    },
    include: jobInclude,
  });

  try {
    await authorizeJobPayment({
      jobId: job.id,
      hirer: req.user,
      worker: helper,
      amount,
      currency: job.currency,
    });
  } catch (error) {
    await prisma.job.delete({ where: { id: job.id } });
    throw error;
  }

  const hirer = await prisma.user.findUnique({ where: { id: req.user.id } });
  await notifyUsers(
    [hirer?.email || "", helper.email],
    "New Bunny booking created",
    [
      `A booking was created: ${job.title}. This is a Protected Payment held until the hirer approves.`,
      isMembershipActive(helper)
        ? "Open Bunny to review and accept the booking."
        : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and accept the job.",
      "This alert does not include phone numbers, email addresses, or other contact details.",
    ].join("\n"),
  );
  await markHireInterestConverted(req.user.id, helper.id, category);
  return job;
}

const bookingSchema = z.object({
  helperId: z.string().min(1),
  category: z.string().min(2),
  serviceId: z.string().min(1).optional(),
  description: z.string().min(10),
  country: z.string().length(2).optional(),
  city: z.string().min(2),
  county: z.string().max(80).optional(),
  neighborhood: z.string().optional(),
  postalCode: z.string().min(2).optional(),
  zip: z.string().min(2).optional(),
  address: z.string().optional(),
  preferredDate: z.string().optional(),
  preferredTime: z.string().optional(),
  budgetType: z.enum(["flat", "hourly"]).optional(),
  budgetAmount: z.number().positive().optional(),
  hours: z.number().positive().optional(),
  agreedAmount: z.number().positive().optional(),
});

bookingsRouter.post(
  "/",
  bookingRateLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = bookingSchema.parse(req.body);
    const liveCategory = await resolveCategory(body.category);
    if (!body.serviceId && !liveCategory) {
      throw new HttpError(400, "Unknown or hidden category");
    }
    if (body.serviceId && !liveCategory) {
      body.category = CUSTOM_CATEGORY_NAME;
    }
    if (!isMembershipActive(user)) {
      await recordHireInterest({
        hirer: user,
        helperId: body.helperId,
        category: body.category,
        serviceId: body.serviceId,
        city: body.city,
        country: body.country,
      });
      throw new HttpError(
        402,
        "The helper was notified that you want to hire them. Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and hire.",
        "MEMBERSHIP_REQUIRED",
        { interestRecorded: true },
      );
    }
    const job = await createBooking(req as AuthedRequest, body);
    const serialized = await serializeJob(job, user.id, { isAdmin: Boolean(user.isAdmin) });
    res.status(201).json({ booking: serialized, job: serialized });
  }),
);

async function sendJobBoard(
  req: AuthedRequest,
  res: { json: (body: unknown) => void; setHeader: (name: string, value: string) => void },
) {
  const board = await listJobBoard(
    {
      county: typeof req.query.county === "string" ? req.query.county : "",
      country: typeof req.query.country === "string" ? req.query.country : "",
      city: typeof req.query.city === "string" ? req.query.city : "",
      category: typeof req.query.category === "string" ? req.query.category : "",
      q: typeof req.query.q === "string" ? req.query.q : "",
      sort: typeof req.query.sort === "string" ? req.query.sort : "",
      lat: typeof req.query.lat === "string" ? req.query.lat : "",
      lng: typeof req.query.lng === "string" ? req.query.lng : "",
      radiusMiles: typeof req.query.radiusMiles === "string" ? req.query.radiusMiles : "",
    },
    (req as AuthedRequest).user?.id,
    { isAdmin: Boolean((req as AuthedRequest).user?.isAdmin) },
  );
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json({ jobs: board.jobs, counties: board.counties, requests: board.jobs, services: board.services });
}

jobsRouter.get(
  "/",
  optionalAuth,
  asyncHandler(async (req, res) => {
    if (String(req.query.board || "") === "true") {
      await sendJobBoard(req as AuthedRequest, res);
      return;
    }
    res.json({ jobs: [], bookings: [] });
  }),
);

jobsRouter.get(
  "/board",
  optionalAuth,
  asyncHandler(async (req, res) => {
    await sendJobBoard(req as AuthedRequest, res);
  }),
);

jobsRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const userId = user.id;
    const jobs = await prisma.job.findMany({
      where: {
        OR: [{ posterId: userId }, { hiredHelperId: userId }],
        NOT: [{ category: "Dating" }],
      },
      include: jobInclude,
      orderBy: { createdAt: "desc" },
    });
    const serialized = await Promise.all(
      jobs.map((job) => serializeJob(job, userId, { isAdmin: Boolean(user.isAdmin) })),
    );
    const openPosts = serialized.filter((job) => job.isCustomRequest && job.status === "open" && job.poster.id === userId);
    const bookings = serialized.filter((job) => !(job.isCustomRequest && job.status === "open"));
    res.json({ jobs: serialized, bookings, openPosts });
  }),
);

const openJobSchema = z.object({
  title: z.string().min(3).max(80),
  description: z.string().min(10).max(1200),
  category: z.string().min(2).optional(),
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

jobsRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const hiredHelperId =
      (typeof req.body?.hiredHelperId === "string" && req.body.hiredHelperId) ||
      (typeof req.body?.helperId === "string" && req.body.helperId) ||
      "";
    if (hiredHelperId) {
      if (!isMembershipActive(user)) {
        const bookingBody = bookingSchema.parse({ ...req.body, helperId: hiredHelperId });
        await recordHireInterest({
          hirer: user,
          helperId: hiredHelperId,
          category: bookingBody.category,
          serviceId: bookingBody.serviceId,
          city: bookingBody.city,
          country: bookingBody.country,
        });
        throw new HttpError(
          402,
          "The helper was notified that you want to hire them. Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and hire.",
          "MEMBERSHIP_REQUIRED",
          { interestRecorded: true },
        );
      }
      const bookingBody = bookingSchema.parse({ ...req.body, helperId: hiredHelperId });
      const liveCategory = await resolveCategory(bookingBody.category);
      if (!bookingBody.serviceId && !liveCategory) {
        throw new HttpError(400, "Unknown or hidden category");
      }
      if (bookingBody.serviceId && !liveCategory) {
        bookingBody.category = CUSTOM_CATEGORY_NAME;
      }
      const job = await createBooking(req as AuthedRequest, bookingBody);
      const serialized = await serializeJob(job, user.id, { isAdmin: Boolean(user.isAdmin) });
      res.status(201).json({ booking: serialized, job: serialized });
      return;
    }
    const body = openJobSchema.parse(req.body);
    assertNoContactInfo(body.title, body.description, body.neighborhood);
    assertNoProhibitedServices(body.title, body.description, body.neighborhood);
    const requestedCategory = (body.category || "").trim();
    const liveCategory = requestedCategory ? await resolveCategory(requestedCategory) : null;
    if (requestedCategory && requestedCategory !== CUSTOM_CATEGORY_NAME && !liveCategory) {
      throw new HttpError(400, "Unknown or hidden category");
    }
    if (isDatingJobCategory(requestedCategory) || isDatingJobCategory(liveCategory)) {
      throw new HttpError(400, DATING_PAID_JOB_REJECTED_MESSAGE);
    }
    const categoryGroup = (body.categoryGroup || CUSTOM_SERVICE_DEFAULT_GROUP).trim();
    if (!liveCategory && !isCustomServiceGroup(categoryGroup)) {
      throw new HttpError(400, "Unknown category group");
    }
    const currency = (body.currency || currencyForCountry(body.country)).toUpperCase();
    if (!(CURRENCIES as readonly string[]).includes(currency)) throw new HttpError(400, "Unknown currency");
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
        category: liveCategory || CUSTOM_CATEGORY_NAME,
        categoryGroup: liveCategory ? categoryByName(liveCategory)?.group || categoryGroup : categoryGroup,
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
        currency,
        status: "open",
      },
      include: jobInclude,
    });
    const serialized = await serializeJob(job, user.id, { isAdmin: Boolean(user.isAdmin) });
    res.status(201).json({ job: serialized, request: serialized });
  }),
);

jobsRouter.post(
  "/:id/available",
  requireAuth,
  asyncHandler(async (req, res) => {
    const offer = await markAvailableForOpenJob(routeParam(req.params.id), (req as AuthedRequest).user);
    res.status(201).json({ offer });
  }),
);

jobsRouter.post(
  "/:id/offers",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const offer = await createOfferForOpenJob(routeParam(req.params.id), (req as AuthedRequest).user, req.body);
    res.status(201).json({ offer });
  }),
);

jobsRouter.post(
  "/:id/offers/:offerId/accept",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    res.json(
      await acceptOfferOnOpenJob(routeParam(req.params.id), routeParam(req.params.offerId), (req as AuthedRequest).user),
    );
  }),
);

jobsRouter.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({
      where: { id: routeParam(req.params.id) },
      include: jobInclude,
    });
    if (!job) throw new HttpError(404, "Booking not found");
    const viewer = (req as AuthedRequest).user;
    const isParty = viewer && (viewer.id === job.posterId || viewer.id === job.hiredHelperId);
    if (job.isCustomRequest && job.status === "open") {
      const serialized = await serializeJob(job, viewer?.id, { isAdmin: Boolean(viewer?.isAdmin) });
      res.json({
        job: serialized,
        booking: serialized,
        offers: [],
        payment: null,
        photos: [],
        dispute: null,
        reviews: [],
        redirectTo: `/custom-requests/${job.id}`,
      });
      return;
    }
    if (!isParty && !viewer?.isAdmin) throw new HttpError(403, "Only the hirer and booked helper can view this booking");
    const payment = await prisma.jobPayment.findUnique({
      where: { jobId: job.id },
      include: { job: true, hirer: true, worker: true },
    });
    const reviews = await prisma.review.findMany({
      where: { jobId: job.id },
      include: { reviewer: true, reviewee: true },
    });
    const photos = await prisma.jobPhoto.findMany({
      where: { jobId: job.id, ...(viewer?.isAdmin ? {} : { hiddenFromUsers: false }) },
      orderBy: { createdAt: "asc" },
    });
    const dispute = await prisma.dispute.findUnique({ where: { jobId: job.id } });
    const serialized = await serializeJob(job, viewer?.id, { isAdmin: Boolean(viewer?.isAdmin) });
    if (viewer && !viewer.isAdmin && !isMembershipActive(viewer) && job.status === "pending_acceptance") {
      serialized.neighborhood = "";
    }
    res.json({
      job: serialized,
      booking: serialized,
      offers: [],
      payment: payment ? serializeJobPayment(payment) : null,
      photos: photos.map(serializePhoto),
      dispute: dispute
        ? {
            id: dispute.id,
            jobId: dispute.jobId,
            reason: dispute.reason,
            details: dispute.details,
            status: dispute.status,
            resolution: dispute.resolution,
            refundAmount: dispute.refundAmount,
            createdAt: dispute.createdAt.toISOString(),
            resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
          }
        : null,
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

jobsRouter.post(
  "/:id/accept",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.hiredHelperId !== (req as AuthedRequest).user.id) {
      throw new HttpError(403, "Only the booked helper can accept");
    }
    if (job.status !== "pending_acceptance") throw new HttpError(400, "This booking is no longer waiting for a response");
    if (!(req as AuthedRequest).user.offerServices) {
      throw new HttpError(400, "Turn on Offer Services in Account Settings before accepting a job", "OFFER_SERVICES_REQUIRED");
    }
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "hired", checkInPin: generateCheckInPin(), acceptedAt: new Date() },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, (req as AuthedRequest).user.id, { isAdmin: Boolean((req as AuthedRequest).user.isAdmin) });
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.post(
  "/:id/decline",
  requireAuth,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.hiredHelperId !== (req as AuthedRequest).user.id) {
      throw new HttpError(403, "Only the booked helper can decline");
    }
    if (job.status !== "pending_acceptance") throw new HttpError(400, "This booking is no longer waiting for a response");
    await refundJobPayment(job.id);
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "declined", cancelledBy: "helper" },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, (req as AuthedRequest).user.id, { isAdmin: Boolean((req as AuthedRequest).user.isAdmin) });
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.post(
  "/:id/check-in",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.hiredHelperId !== (req as AuthedRequest).user.id) {
      throw new HttpError(403, "Only the booked helper can check in");
    }
    if (job.status !== "hired") throw new HttpError(400, "Check in after accepting the booking");
    const pin = z.object({ pin: z.string().regex(/^\d{4}$/) }).parse(req.body).pin;
    if (pin !== job.checkInPin) throw new HttpError(400, "That check-in PIN does not match");
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "in_progress", checkedInAt: new Date() },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, (req as AuthedRequest).user.id, { isAdmin: Boolean((req as AuthedRequest).user.isAdmin) });
    const parties = await prisma.job.findUnique({ where: { id: job.id }, include: { poster: true, hiredHelper: true } });
    await notifyUsers(
      [parties?.poster.email || "", parties?.hiredHelper?.email || ""],
      "Helper arrived for your Bunny booking",
      `${parties?.hiredHelper?.name || "The helper"} checked in with the arrival PIN for ${job.title}.`,
    );
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.post(
  "/:id/proof",
  uploadRateLimit,
  requireAuth,
  requireMember,
  maybePhotoUpload,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.hiredHelperId !== user.id) throw new HttpError(403, "Only the booked helper can upload completion proof");
    if (job.status !== "in_progress") throw new HttpError(400, "Check in with the arrival PIN before uploading proof");
    const rawPhotos = req.body.photos;
    const photos = Array.isArray(rawPhotos) ? rawPhotos : typeof rawPhotos === "string" && rawPhotos.startsWith("data:") ? [rawPhotos] : undefined;
    const body = z
      .object({
        note: z.string().min(4).max(800),
        photos: z.array(z.string().min(20)).max(6).optional(),
      })
      .parse({ note: req.body.note, photos });
    const saved = await saveIncomingPhotos({
      jobId: job.id,
      uploadedById: user.id,
      kind: "completion",
      dataUrls: body.photos,
      files: uploadedFiles(req),
    });
    if (saved.length < 1) throw new HttpError(400, "Upload at least one completion proof photo");
    const deadline = new Date(Date.now() + (await getSignOffWindowHours()) * 60 * 60 * 1000);
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "awaiting_signoff", completionNote: body.note.trim(), signOffDeadline: deadline },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) });
    const hirer = await prisma.user.findUnique({ where: { id: job.posterId } });
    await notifyUsers(
      [hirer?.email || ""],
      "Completion proof photos uploaded",
      `Proof photos were uploaded for ${job.title}. Review them and approve to release the Protected Payment.`,
    );
    res.json({ job: serialized, booking: serialized, photos: saved.map(serializePhoto) });
  }),
);

jobsRouter.post(
  "/:id/complete",
  requireAuth,
  requireMember,
  asyncHandler(async (_req, res) => {
    throw new HttpError(
      400,
      "This is a Protected Payment held until you approve. The helper must check in, upload proof, and wait for hirer sign-off.",
    );
  }),
);

jobsRouter.post(
  "/:id/sign-off",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can sign off");
    if (job.status !== "awaiting_signoff") throw new HttpError(400, "Sign-off opens after completion proof is uploaded");
    const body = z.object({ confirmed: z.literal(true) }).parse(req.body);
    if (!body.confirmed) throw new HttpError(400, "Confirm that you inspected the completed work");
    await prisma.job.update({ where: { id: job.id }, data: { status: "completed" } });
    const payment = await releaseJobPayment(job.id);
    const updated = await prisma.job.findUniqueOrThrow({ where: { id: job.id }, include: jobInclude });
    const fullPayment = await prisma.jobPayment.findUnique({
      where: { id: payment.id },
      include: { job: true, hirer: true, worker: true },
    });
    const serialized = await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) });
    const helper = job.hiredHelperId ? await prisma.user.findUnique({ where: { id: job.hiredHelperId } }) : null;
    await notifyUsers(
      [user.email, helper?.email || ""],
      "Protected Payment released",
      `The hirer approved ${job.title}. The Protected Payment was released.`,
    );
    res.json({
      job: serialized,
      booking: serialized,
      payment: fullPayment ? serializeJobPayment(fullPayment) : null,
    });
  }),
);

jobsRouter.post(
  "/:id/dispute",
  uploadRateLimit,
  requireAuth,
  requireMember,
  maybePhotoUpload,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can freeze payment");
    if (!["in_progress", "awaiting_signoff", "hired"].includes(job.status)) {
      throw new HttpError(400, "This booking cannot be disputed now");
    }
    const rawPhotos = req.body.photos;
    const photos = Array.isArray(rawPhotos) ? rawPhotos : typeof rawPhotos === "string" && rawPhotos.startsWith("data:") ? [rawPhotos] : undefined;
    const body = z
      .object({
        reason: z.enum(DISPUTE_REASONS),
        details: z.string().min(8).max(1200),
        photos: z.array(z.string().min(20)).max(6).optional(),
      })
      .parse({ reason: req.body.reason, details: req.body.details, photos });
    await saveIncomingPhotos({
      jobId: job.id,
      uploadedById: user.id,
      kind: "dispute",
      dataUrls: body.photos,
      files: uploadedFiles(req),
    });
    await enableLegalHoldForJob(job.id, "Open dispute");
    await freezeJobPayment(job.id);
    await prisma.dispute.upsert({
      where: { jobId: job.id },
      update: { reason: body.reason, details: body.details.trim(), status: "open" },
      create: {
        jobId: job.id,
        hirerId: user.id,
        reason: body.reason,
        details: body.details.trim(),
      },
    });
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "disputed" },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) });
    const helper = job.hiredHelperId ? await prisma.user.findUnique({ where: { id: job.hiredHelperId } }) : null;
    await notifyUsers(
      [user.email, helper?.email || ""],
      "Dispute opened on a Bunny booking",
      `A dispute was opened for ${job.title}. The Protected Payment is frozen until the owner resolves it.`,
    );
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.post(
  "/:id/no-show",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.posterId !== user.id) throw new HttpError(403, "Only the hirer can report a no-show");
    if (job.status !== "hired" || job.checkedInAt) {
      throw new HttpError(400, "A no-show can be reported only before the helper checks in");
    }
    await refundJobPayment(job.id);
    if (job.hiredHelperId) {
      await prisma.user.update({
        where: { id: job.hiredHelperId },
        data: { noShowCount: { increment: 1 } },
      });
    }
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "no_show", noShow: true, cancelledBy: "hirer" },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) });
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.post(
  "/:id/helper-cancel",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.hiredHelperId !== user.id) throw new HttpError(403, "Only the booked helper can cancel");
    if (!["hired", "in_progress"].includes(job.status)) {
      throw new HttpError(400, "This booking can no longer be cancelled by the helper");
    }
    await refundJobPayment(job.id);
    await prisma.user.update({
      where: { id: user.id },
      data: { helperCancelCount: { increment: 1 } },
    });
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "cancelled", cancelledBy: "helper" },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, user.id, { isAdmin: Boolean(user.isAdmin) });
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.post(
  "/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.posterId !== (req as AuthedRequest).user.id) throw new HttpError(403, "Only the hirer can cancel");
    if (["completed", "cancelled", "declined", "no_show", "disputed"].includes(job.status)) {
      throw new HttpError(400, "This booking cannot be cancelled");
    }
    if (job.status === "in_progress" || job.status === "awaiting_signoff") {
      throw new HttpError(400, "Use Report Issue & Freeze Payment after work has started");
    }
    if (job.status === "hired" || job.status === "pending_acceptance") await refundJobPayment(job.id);
    const updated = await prisma.job.update({
      where: { id: job.id },
      data: { status: "cancelled", cancelledBy: "hirer" },
      include: jobInclude,
    });
    const serialized = await serializeJob(updated, (req as AuthedRequest).user.id, { isAdmin: Boolean((req as AuthedRequest).user.isAdmin) });
    res.json({ job: serialized, booking: serialized });
  }),
);

jobsRouter.get(
  "/:id/messages",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    const viewer = (req as AuthedRequest).user;
    if (viewer.id !== job.posterId && viewer.id !== job.hiredHelperId && !viewer.isAdmin) {
      throw new HttpError(403, "You can only message on your own bookings");
    }
    const messages = await prisma.message.findMany({
      where: { jobId: job.id },
      include: { sender: true },
      orderBy: { createdAt: "asc" },
    });
    res.json({
      messages: messages.map((message) => ({
        id: message.id,
        jobId: message.jobId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        sender: { id: message.sender.id, name: message.sender.name },
      })),
    });
  }),
);

jobsRouter.post(
  "/:id/messages",
  requireAuth,
  requireMemberToCommunicate,
  messageRateLimit,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    const user = (req as AuthedRequest).user;
    if (user.id !== job.posterId && user.id !== job.hiredHelperId) {
      throw new HttpError(403, "You can only message on your own bookings");
    }
    const body = z.object({ body: z.string().min(1).max(2000) }).parse(req.body);
    if (isPreHireJob(job)) assertNoContactInfo(body.body);
    const message = await prisma.message.create({
      data: { jobId: job.id, senderId: user.id, body: body.body.trim() },
      include: { sender: true },
    });
    res.status(201).json({
      message: {
        id: message.id,
        jobId: message.jobId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        sender: { id: message.sender.id, name: message.sender.name },
      },
    });
  }),
);

jobsRouter.post(
  "/:id/reviews",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.status !== "completed") throw new HttpError(400, "Reviews open after the booking is completed");
    const user = (req as AuthedRequest).user;
    if (user.id !== job.posterId && user.id !== job.hiredHelperId) {
      throw new HttpError(403, "Only the hirer and helper can leave a review");
    }
    const body = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(400).optional() }).parse(req.body);
    const revieweeId = user.id === job.posterId ? job.hiredHelperId : job.posterId;
    if (!revieweeId) throw new HttpError(400, "No helper to review");
    const review = await prisma.review.upsert({
      where: { jobId_reviewerId: { jobId: job.id, reviewerId: user.id } },
      update: { rating: body.rating, comment: body.comment?.trim() || "" },
      create: {
        jobId: job.id,
        reviewerId: user.id,
        revieweeId,
        rating: body.rating,
        comment: body.comment?.trim() || "",
      },
      include: { reviewer: true, reviewee: true },
    });
    res.status(201).json({
      review: {
        id: review.id,
        jobId: review.jobId,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt.toISOString(),
        reviewer: { id: review.reviewer.id, name: review.reviewer.name },
        reviewee: { id: review.reviewee.id, name: review.reviewee.name },
      },
    });
  }),
);
