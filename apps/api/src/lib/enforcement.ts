import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export const ACCOUNT_SUSPENDED_MESSAGE =
  "Your Bunny account has been suspended. Contact the owner if you think this is a mistake.";
export const ACCOUNT_BANNED_MESSAGE =
  "Your Bunny account has been banned. Contact the owner if you think this is a mistake.";

export type RestrictableUser = Pick<User, "id" | "suspended" | "suspendedUntil" | "banned" | "bannedReason" | "suspendedReason">;

export function isSuspensionActive(user: Pick<User, "suspended" | "suspendedUntil">) {
  if (!user.suspended) return false;
  if (user.suspendedUntil && user.suspendedUntil.getTime() <= Date.now()) return false;
  return true;
}

export function accountRestriction(user: RestrictableUser) {
  if (user.banned) {
    return { blocked: true as const, code: "ACCOUNT_BANNED", message: ACCOUNT_BANNED_MESSAGE };
  }
  if (isSuspensionActive(user)) {
    const until = user.suspendedUntil ? ` until ${user.suspendedUntil.toISOString()}` : "";
    return {
      blocked: true as const,
      code: "ACCOUNT_SUSPENDED",
      message: `${ACCOUNT_SUSPENDED_MESSAGE}${until ? ` This suspension lasts${until}.` : ""}`,
    };
  }
  return { blocked: false as const, code: "", message: "" };
}

export async function refreshAccountRestriction<T extends User>(user: T): Promise<T> {
  if (user.suspended && user.suspendedUntil && user.suspendedUntil.getTime() <= Date.now() && !user.banned) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { suspended: false, suspendedAt: null, suspendedUntil: null, suspendedReason: "" },
    });
    return updated as T;
  }
  return user;
}

export function assertAccountNotRestricted(user: RestrictableUser) {
  const restriction = accountRestriction(user);
  if (restriction.blocked) {
    throw new HttpError(403, restriction.message, restriction.code);
  }
}

export function isAccountRestricted(user: RestrictableUser) {
  return accountRestriction(user).blocked;
}
