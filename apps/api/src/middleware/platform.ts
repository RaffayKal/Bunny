import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../lib/http.js";
import { getPlatformControls } from "../lib/settings.js";
import type { AuthedRequest } from "./auth.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function requestPath(req: Request) {
  return (req.originalUrl || req.url || "").split("?")[0];
}

function isExemptWrite(path: string) {
  return (
    path === "/api/health" ||
    path === "/api/meta" ||
    path.startsWith("/api/auth") ||
    path.startsWith("/api/admin") ||
    path.startsWith("/api/webhooks") ||
    path.startsWith("/api/ops")
  );
}

function isJobCreation(path: string, method: string) {
  if (method !== "POST") return false;
  return path === "/api/jobs" || path === "/api/bookings" || path === "/api/custom-requests";
}

function isMarketplaceListingCreation(path: string, method: string) {
  return method === "POST" && path === "/api/marketplace/listings";
}

function isDatingActivityWrite(path: string, method: string) {
  if (!path.startsWith("/api/dating")) return false;
  if (method === "PUT" && path === "/api/dating/me") return true;
  if (method === "POST" && (path === "/api/dating/me/photos" || path === "/api/dating/rewind")) return true;
  return method === "POST" && /^\/api\/dating\/[^/]+\/(interested|pass)$/.test(path);
}

export async function platformControlGuard(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return next();

  const path = requestPath(req);
  if (isExemptWrite(path)) return next();

  const user = (req as AuthedRequest).user;
  if (user?.isAdmin) return next();

  try {
    const controls = await getPlatformControls();
    if (controls.maintenanceMode) {
      return next(
        new HttpError(
          503,
          "Bunny is temporarily paused for maintenance. Please try again soon.",
          "MAINTENANCE_MODE",
        ),
      );
    }
    if (!controls.jobsEnabled && isJobCreation(path, req.method.toUpperCase())) {
      return next(new HttpError(503, "New jobs and bookings are paused right now.", "JOBS_PAUSED"));
    }
    if (!controls.marketplaceEnabled && isMarketplaceListingCreation(path, req.method.toUpperCase())) {
      return next(new HttpError(503, "New Marketplace listings are paused right now.", "MARKETPLACE_PAUSED"));
    }
    if (controls.datingEnabled && !controls.datingActive && isDatingActivityWrite(path, req.method.toUpperCase())) {
      return next(new HttpError(503, "Dating activity is paused right now. New profiles, likes, and matches are temporarily unavailable.", "DATING_PAUSED"));
    }
    return next();
  } catch (error) {
    return next(error);
  }
}
