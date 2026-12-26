import type { User, VerificationSubmission } from "@prisma/client";
import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";
import { notifyUsers } from "./email.js";
import { HttpError } from "./http.js";
import { deleteStoredPhoto, readStoredPhoto, storePhotoObject } from "./storage.js";

export const VERIFICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
const REJECTED_VERIFICATION_STATUSES = ["rejected", "revoked"] as const;

export type UserVerificationStatus = {
  verified: boolean;
  status: "none" | VerificationStatus;
  submissionId: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
};

function isVerificationStatus(value: string): value is VerificationStatus {
  return (VERIFICATION_STATUSES as readonly string[]).includes(value);
}

function isRejectedVerificationStatus(value: string) {
  return (REJECTED_VERIFICATION_STATUSES as readonly string[]).includes(value);
}

function isAdminVerificationFilter(value: string) {
  return isVerificationStatus(value) || value === "revoked";
}

function userFacingVerificationStatus(value: string): VerificationStatus {
  if (isRejectedVerificationStatus(value)) return "rejected";
  return isVerificationStatus(value) ? value : "pending";
}

function sniffImageMime(buffer: Buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return "image/png";
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return "image/jpeg";
}

export function adminSelfieUrl(submissionId: string) {
  return `/api/admin/verifications/${submissionId}/selfie`;
}

export async function latestSubmissionForUser(userId: string) {
  return prisma.verificationSubmission.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function getUserVerificationStatus(user: Pick<User, "id" | "verifiedBadge">): Promise<UserVerificationStatus> {
  if (user.verifiedBadge) {
    const latest = await latestSubmissionForUser(user.id);
    return {
      verified: true,
      status: "approved",
      submissionId: latest?.id ?? null,
      rejectionReason: null,
      submittedAt: latest?.createdAt.toISOString() ?? null,
      reviewedAt: latest?.reviewedAt?.toISOString() ?? null,
    };
  }
  const latest = await latestSubmissionForUser(user.id);
  if (!latest) {
    return {
      verified: false,
      status: "none",
      submissionId: null,
      rejectionReason: null,
      submittedAt: null,
      reviewedAt: null,
    };
  }
  const status = userFacingVerificationStatus(latest.status);
  return {
    verified: false,
    status,
    submissionId: latest.id,
    rejectionReason: status === "rejected" ? latest.rejectionReason || null : null,
    submittedAt: latest.createdAt.toISOString(),
    reviewedAt: latest.reviewedAt?.toISOString() ?? null,
  };
}

export async function submitSelfieForReview(opts: {
  user: User;
  mimeType: string;
  buffer: Buffer;
}) {
  if (opts.user.verifiedBadge) {
    throw new HttpError(400, "Your account is already verified");
  }

  const filePath = await storePhotoObject({
    jobId: `verification-${opts.user.id}`,
    mimeType: opts.mimeType,
    buffer: opts.buffer,
  });

  const pending = await prisma.verificationSubmission.findFirst({
    where: { userId: opts.user.id, status: "pending" },
    orderBy: { createdAt: "desc" },
  });

  let submission: VerificationSubmission;
  if (pending) {
    const previousPath = pending.selfieUrl;
    submission = await prisma.verificationSubmission.update({
      where: { id: pending.id },
      data: { selfieUrl: filePath, rejectionReason: "", reviewedByUserId: null, reviewedAt: null },
    });
    if (previousPath && previousPath !== filePath) {
      await deleteStoredPhoto(previousPath).catch(() => undefined);
    }
  } else {
    submission = await prisma.verificationSubmission.create({
      data: {
        userId: opts.user.id,
        selfieUrl: filePath,
        status: "pending",
      },
    });
  }

  const current = await prisma.user.findUniqueOrThrow({ where: { id: opts.user.id } });
  if (current.verifiedBadge) {
    await prisma.user.update({ where: { id: opts.user.id }, data: { verifiedBadge: false } });
  }

  return submission;
}

async function profilePhotosForUser(userId: string) {
  const profile = await prisma.datingProfile.findUnique({
    where: { userId },
    include: { photos: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] } },
  });
  return (profile?.photos || []).map((photo) => ({
    id: photo.id,
    url: `/api/dating/photos/${photo.id}`,
    isPrimary: photo.isPrimary,
  }));
}

export async function serializeAdminVerification(submission: VerificationSubmission & { user: User; reviewedBy?: User | null }) {
  return {
    id: submission.id,
    userId: submission.userId,
    selfieUrl: adminSelfieUrl(submission.id),
    status: submission.status,
    reviewedByUserId: submission.reviewedByUserId,
    reviewedAt: submission.reviewedAt?.toISOString() ?? null,
    rejectionReason: submission.rejectionReason || null,
    createdAt: submission.createdAt.toISOString(),
    updatedAt: submission.updatedAt.toISOString(),
    user: {
      id: submission.user.id,
      name: submission.user.name,
      email: submission.user.email,
      city: submission.user.city,
      country: submission.user.country,
      verifiedBadge: submission.user.verifiedBadge,
    },
    reviewedBy: submission.reviewedBy
      ? { id: submission.reviewedBy.id, name: submission.reviewedBy.name, email: submission.reviewedBy.email }
      : null,
    profilePhotos: await profilePhotosForUser(submission.userId),
  };
}

export async function listAdminVerifications(status?: string) {
  const where =
    status === "rejected"
      ? { status: { in: [...REJECTED_VERIFICATION_STATUSES] } }
      : status && isAdminVerificationFilter(status)
        ? { status }
        : undefined;
  const [submissions, pendingCount, approvedCount, rejectedCount] = await Promise.all([
    prisma.verificationSubmission.findMany({
      where,
      include: { user: true, reviewedBy: true },
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.verificationSubmission.count({ where: { status: "pending" } }),
    prisma.verificationSubmission.count({ where: { status: "approved" } }),
    prisma.verificationSubmission.count({ where: { status: { in: [...REJECTED_VERIFICATION_STATUSES] } } }),
  ]);

  const serialized = [];
  for (const submission of submissions) {
    serialized.push(await serializeAdminVerification(submission));
  }

  serialized.sort((a, b) => {
    const rank = (value: string) => (value === "pending" ? 0 : isRejectedVerificationStatus(value) ? 1 : 2);
    const delta = rank(a.status) - rank(b.status);
    if (delta !== 0) return delta;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return {
    submissions: serialized,
    pendingCount,
    approvedCount,
    rejectedCount,
  };
}

export async function readVerificationSelfie(submissionId: string) {
  const submission = await prisma.verificationSubmission.findUnique({ where: { id: submissionId } });
  if (!submission) throw new HttpError(404, "Verification submission not found");
  const buffer = await readStoredPhoto(submission.selfieUrl);
  return { buffer, mimeType: sniffImageMime(buffer) };
}

export async function approveVerificationSubmission(opts: { submissionId: string; admin: User }) {
  const submission = await prisma.verificationSubmission.findUnique({
    where: { id: opts.submissionId },
    include: { user: true },
  });
  if (!submission) throw new HttpError(404, "Verification submission not found");
  if (submission.status === "approved") {
    throw new HttpError(400, "This verification photo is already approved");
  }

  const reviewedAt = new Date();
  const [updated] = await prisma.$transaction([
    prisma.verificationSubmission.update({
      where: { id: submission.id },
      data: {
        status: "approved",
        reviewedByUserId: opts.admin.id,
        reviewedAt,
        rejectionReason: "",
      },
    }),
    prisma.user.update({
      where: { id: submission.userId },
      data: { verifiedBadge: true },
    }),
  ]);

  await writeAuditLog({
    actorId: opts.admin.id,
    action: "approve_verification",
    targetType: "verification_submission",
    targetId: submission.id,
    details: `Approved selfie verification for ${submission.user.email}`,
  });
  await notifyUsers(
    [submission.user.email],
    "Your Bunny verification was approved",
    `Hi ${submission.user.name},\n\nYour verification photo was reviewed and approved. A Verified badge now appears on your Bunny profile.\n\nBunny`,
  );

  const fresh = await prisma.verificationSubmission.findUniqueOrThrow({
    where: { id: updated.id },
    include: { user: true, reviewedBy: true },
  });
  return serializeAdminVerification(fresh);
}

export async function rejectVerificationSubmission(opts: {
  submissionId: string;
  admin: User;
  reason?: string;
}) {
  const submission = await prisma.verificationSubmission.findUnique({
    where: { id: opts.submissionId },
    include: { user: true },
  });
  if (!submission) throw new HttpError(404, "Verification submission not found");
  if (submission.status === "rejected") {
    throw new HttpError(400, "This verification photo is already rejected");
  }

  const reason = (opts.reason || "").trim();
  const reviewedAt = new Date();
  const [updated] = await prisma.$transaction([
    prisma.verificationSubmission.update({
      where: { id: submission.id },
      data: {
        status: "rejected",
        reviewedByUserId: opts.admin.id,
        reviewedAt,
        rejectionReason: reason,
      },
    }),
    prisma.user.update({
      where: { id: submission.userId },
      data: { verifiedBadge: false },
    }),
  ]);

  await writeAuditLog({
    actorId: opts.admin.id,
    action: "reject_verification",
    targetType: "verification_submission",
    targetId: submission.id,
    details: `Rejected selfie verification for ${submission.user.email}${reason ? `: ${reason}` : ""}`,
  });
  await notifyUsers(
    [submission.user.email],
    "Your Bunny verification needs a new photo",
    `Hi ${submission.user.name},\n\nYour verification photo was reviewed and was not approved.${reason ? ` Reason: ${reason}` : ""}\n\nOpen Profile and submit a new verification photo when you are ready.\n\nBunny`,
  );

  const fresh = await prisma.verificationSubmission.findUniqueOrThrow({
    where: { id: updated.id },
    include: { user: true, reviewedBy: true },
  });
  return serializeAdminVerification(fresh);
}

export async function applyStripeIdentityVerified(opts: { userId?: string | null; sessionId?: string | null }) {
  const user =
    (opts.userId ? await prisma.user.findUnique({ where: { id: opts.userId } }) : null) ||
    (opts.sessionId ? await prisma.user.findFirst({ where: { stripeIdentitySessionId: opts.sessionId } }) : null);
  if (!user) return null;
  if (user.stripeIdentitySessionId?.startsWith("sim_") || user.stripeIdentitySessionId?.startsWith("selfie_verified_")) {
    return user;
  }
  return prisma.user.update({
    where: { id: user.id },
    data: { verifiedBadge: true },
  });
}

export async function removeVerificationData(userId: string) {
  const submissions = await prisma.verificationSubmission.findMany({
    where: { userId },
    select: { id: true, selfieUrl: true },
  });
  for (const submission of submissions) {
    await deleteStoredPhoto(submission.selfieUrl).catch(() => undefined);
  }
  await prisma.verificationSubmission.deleteMany({ where: { userId } });
}
