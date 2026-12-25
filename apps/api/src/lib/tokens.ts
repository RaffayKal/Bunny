import crypto from "node:crypto";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createRawToken() {
  return crypto.randomBytes(32).toString("hex");
}

export async function issueAuthToken(
  userId: string,
  type: "email_verify" | "password_reset" | "oauth_exchange",
  hours = 24,
) {
  await prisma.authToken.updateMany({
    where: { userId, type, usedAt: null },
    data: { usedAt: new Date() },
  });
  const token = createRawToken();
  await prisma.authToken.create({
    data: {
      userId,
      type,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
    },
  });
  return token;
}

export async function consumeAuthToken(
  token: string,
  type: "email_verify" | "password_reset" | "oauth_exchange",
) {
  const row = await prisma.authToken.findFirst({
    where: { tokenHash: hashToken(token), type },
    include: { user: true },
  });
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "This link is invalid or has expired");
  }
  await prisma.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
  return row.user;
}
