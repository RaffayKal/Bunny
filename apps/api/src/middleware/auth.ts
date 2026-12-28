import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { User } from "@prisma/client";
import { env } from "../env.js";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { isDeletedAccount } from "../lib/accountDeletion.js";
import { accountRestriction, refreshAccountRestriction } from "../lib/enforcement.js";
import { isMembershipActive, refreshMembership } from "../lib/users.js";

export type AuthedRequest = Request & { user: User };

export function signToken(userId: string, tokenVersion = 0) {
  return jwt.sign({ sub: userId, tv: tokenVersion }, env.jwtSecret, { expiresIn: "30d" });
}

async function loadUser(req: Request) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.jwtSecret) as { sub: string; tv?: number };
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || isDeletedAccount(user)) return null;
    if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) return null;
    return refreshMembership(await refreshAccountRestriction(user));
  } catch {
    return null;
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await loadUser(req);
  if (user) (req as AuthedRequest).user = user;
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await loadUser(req);
  if (!user) return next(new HttpError(401, "Please sign in to continue"));
  const restriction = accountRestriction(user);
  if (restriction.blocked) {
    return next(new HttpError(403, restriction.message, restriction.code));
  }
  (req as AuthedRequest).user = user;
  next();
}

export async function requireAuthAllowSuspended(req: Request, _res: Response, next: NextFunction) {
  const user = await loadUser(req);
  if (!user) return next(new HttpError(401, "Please sign in to continue"));
  (req as AuthedRequest).user = user;
  next();
}

export function requireMember(req: Request, _res: Response, next: NextFunction) {
  const user = (req as AuthedRequest).user;
  if (!user) return next(new HttpError(401, "Please sign in to continue"));
  if (!isMembershipActive(user)) {
    return next(
      new HttpError(
        402,
        "An active Bunny membership is required for this action",
        "MEMBERSHIP_REQUIRED",
      ),
    );
  }
  next();
}

export function requireMemberToCommunicate(req: Request, _res: Response, next: NextFunction) {
  const user = (req as AuthedRequest).user;
  if (!user) return next(new HttpError(401, "Please sign in to continue"));
  if (!isMembershipActive(user)) {
    return next(
      new HttpError(
        402,
        "Activate a Bunny membership to message other users, send or accept offers, and hire",
        "MEMBERSHIP_REQUIRED",
      ),
    );
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  const user = (req as AuthedRequest).user;
  if (!user?.isAdmin) return next(new HttpError(403, "Admin access required"));
  next();
}
