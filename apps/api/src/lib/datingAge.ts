import type { User } from "@prisma/client";
import {
  DATING_AGE_RESTRICTED_CODE,
  DATING_AGE_RESTRICTED_MESSAGE,
  DATING_MAX_AGE,
  DATING_MIN_AGE,
  ageFromDateOfBirth,
  isAdultDateOfBirth,
  parseDateOfBirth,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export function datingAgeRestrictedError() {
  return new HttpError(403, DATING_AGE_RESTRICTED_MESSAGE, DATING_AGE_RESTRICTED_CODE);
}

export function userIsDatingAdult(user: Pick<User, "dateOfBirth" | "ageVerifiedAt"> | null | undefined) {
  if (!user?.dateOfBirth || !user.ageVerifiedAt) return false;
  return isAdultDateOfBirth(user.dateOfBirth);
}

export function assertDatingAdult(user: Pick<User, "dateOfBirth" | "ageVerifiedAt"> | null | undefined) {
  if (!userIsDatingAdult(user)) throw datingAgeRestrictedError();
}

export async function verifyDatingAge(user: User, dateOfBirth: string, confirm18: boolean) {
  if (!confirm18) {
    throw new HttpError(400, "Confirm that you are 18 or older to use Dating");
  }
  if (!parseDateOfBirth(dateOfBirth)) {
    throw new HttpError(400, "Enter your full date of birth as YYYY-MM-DD");
  }
  const age = ageFromDateOfBirth(dateOfBirth);
  if (age == null) throw new HttpError(400, "Enter a valid date of birth");
  if (age < DATING_MIN_AGE || age > DATING_MAX_AGE) {
    await prisma.user.update({
      where: { id: user.id },
      data: { dateOfBirth, ageVerifiedAt: null },
    });
    throw datingAgeRestrictedError();
  }
  const verifiedAt = new Date();
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { dateOfBirth, ageVerifiedAt: verifiedAt },
  });
  await prisma.datingProfile.updateMany({
    where: { userId: user.id },
    data: { dateOfBirth, age, ageVerifiedAt: verifiedAt },
  });
  return { user: updated, age, dateOfBirth, ageVerifiedAt: verifiedAt.toISOString() };
}

export function datingAgeStatus(user: Pick<User, "dateOfBirth" | "ageVerifiedAt"> | null | undefined) {
  const age = user?.dateOfBirth ? ageFromDateOfBirth(user.dateOfBirth) : null;
  return {
    verified: userIsDatingAdult(user),
    dateOfBirth: user?.dateOfBirth || "",
    age,
    ageVerifiedAt: user?.ageVerifiedAt ? user.ageVerifiedAt.toISOString() : null,
    restricted: Boolean(user?.dateOfBirth) && (age == null || age < DATING_MIN_AGE),
  };
}
