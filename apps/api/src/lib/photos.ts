import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { getPhotoRetentionDays } from "./settings.js";
import { deleteStoredPhoto, readStoredPhoto, storePhotoObject } from "./storage.js";

const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

export function retentionExpiryFrom(createdAt: Date, days: number) {
  return new Date(createdAt.getTime() + days * 24 * 60 * 60 * 1000);
}

export function photoRetentionDate(photo: { createdAt: Date; retentionExpiresAt?: Date | null }, fallbackDays: number) {
  return photo.retentionExpiresAt || retentionExpiryFrom(photo.createdAt, fallbackDays);
}

export const AUTO_LEGAL_HOLD_REASONS = ["Dispute evidence", "Open dispute"] as const;

export async function enableLegalHoldForJob(jobId: string, reason = "Open dispute") {
  await prisma.jobPhoto.updateMany({
    where: { jobId, legalHold: false, legalHoldManual: false },
    data: { legalHold: true, legalHoldReason: reason },
  });
}

export async function releaseDisputeLegalHolds(jobId: string) {
  const openDispute = await prisma.dispute.findFirst({ where: { jobId, status: "open" } });
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { status: true } });
  if (openDispute || job?.status === "disputed") return;
  await prisma.jobPhoto.updateMany({
    where: {
      jobId,
      legalHold: true,
      legalHoldManual: false,
      legalHoldReason: { in: [...AUTO_LEGAL_HOLD_REASONS] },
    },
    data: { legalHold: false, legalHoldReason: "" },
  });
}

export async function backfillPhotoRetention() {
  const days = await getPhotoRetentionDays();
  const missing = await prisma.jobPhoto.findMany({
    where: { retentionExpiresAt: null },
    select: { id: true, createdAt: true, kind: true, legalHold: true, legalHoldManual: true },
  });
  for (const photo of missing) {
    await prisma.jobPhoto.update({
      where: { id: photo.id },
      data: {
        retentionExpiresAt: retentionExpiryFrom(photo.createdAt, days),
        ...(photo.kind === "dispute" && !photo.legalHold && !photo.legalHoldManual
          ? { legalHold: true, legalHoldReason: "Dispute evidence" }
          : {}),
      },
    });
  }
  const openDisputes = await prisma.dispute.findMany({
    where: { status: "open" },
    select: { jobId: true },
  });
  const disputedJobs = await prisma.job.findMany({
    where: { status: "disputed" },
    select: { id: true },
  });
  const jobIds = [...new Set([...openDisputes.map((item) => item.jobId), ...disputedJobs.map((item) => item.id)])];
  if (jobIds.length) {
    await prisma.jobPhoto.updateMany({
      where: { jobId: { in: jobIds }, legalHold: false, legalHoldManual: false },
      data: { legalHold: true, legalHoldReason: "Open dispute" },
    });
  }
}

export function serializePhoto(photo: {
  id: string;
  jobId: string;
  kind: string;
  mimeType: string;
  createdAt: Date;
  uploadedById: string;
  hiddenFromUsers?: boolean;
}) {
  return {
    id: photo.id,
    jobId: photo.jobId,
    kind: photo.kind as "completion" | "dispute",
    mimeType: photo.mimeType,
    url: `/api/photos/${photo.id}`,
    createdAt: photo.createdAt.toISOString(),
    uploadedById: photo.uploadedById,
  };
}

export async function savePhotoBuffer(opts: {
  jobId: string;
  uploadedById: string;
  kind: "completion" | "dispute";
  mimeType: string;
  buffer: Buffer;
}) {
  if (!opts.mimeType.startsWith("image/")) throw new HttpError(400, "Only image uploads are supported");
  if (opts.buffer.length < 24) throw new HttpError(400, "Photo file is empty");
  if (opts.buffer.length > 4_500_000) throw new HttpError(400, "Each photo must be under 4.5 MB");
  const filePath = await storePhotoObject({
    jobId: opts.jobId,
    mimeType: opts.mimeType,
    buffer: opts.buffer,
  });
  const createdAt = new Date();
  const days = await getPhotoRetentionDays();
  const disputeEvidence = opts.kind === "dispute";
  return prisma.jobPhoto.create({
    data: {
      jobId: opts.jobId,
      uploadedById: opts.uploadedById,
      kind: opts.kind,
      mimeType: opts.mimeType === "image/jpg" ? "image/jpeg" : opts.mimeType,
      filePath,
      createdAt,
      retentionExpiresAt: retentionExpiryFrom(createdAt, days),
      legalHold: disputeEvidence,
      legalHoldReason: disputeEvidence ? "Dispute evidence" : "",
    },
  });
}

export async function saveDataUrlPhoto(opts: {
  jobId: string;
  uploadedById: string;
  kind: "completion" | "dispute";
  dataUrl: string;
}) {
  const match = DATA_URL.exec(opts.dataUrl.trim());
  if (!match) throw new HttpError(400, "Photos must be image data URLs");
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  return savePhotoBuffer({ ...opts, mimeType, buffer });
}

export async function saveIncomingPhotos(opts: {
  jobId: string;
  uploadedById: string;
  kind: "completion" | "dispute";
  dataUrls?: string[];
  files?: Array<{ mimetype: string; buffer: Buffer }>;
}) {
  const saved = [];
  for (const dataUrl of opts.dataUrls || []) {
    saved.push(await saveDataUrlPhoto({ ...opts, dataUrl }));
  }
  for (const file of opts.files || []) {
    saved.push(
      await savePhotoBuffer({
        jobId: opts.jobId,
        uploadedById: opts.uploadedById,
        kind: opts.kind,
        mimeType: file.mimetype,
        buffer: file.buffer,
      }),
    );
  }
  return saved;
}

export async function readPhotoFile(filePath: string) {
  return readStoredPhoto(filePath);
}

export async function removePhotoFile(filePath: string) {
  return deleteStoredPhoto(filePath);
}

export function photoKindLabel(kind: string) {
  return kind === "dispute" ? "Dispute Evidence" : "Completion Proof";
}
