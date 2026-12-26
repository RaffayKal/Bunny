import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../env.js";
import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";

export const PRODUCTION_WEB_ORIGINS = [
  "https://playbunny.app",
  "https://www.playbunny.app",
  "https://bunny-web-dgc.pages.dev",
] as const;

export const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(self)",
  "Content-Security-Policy":
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data: blob:; connect-src 'self' https://api.stripe.com https://checkout.stripe.com",
} as const;

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isLocalDevOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return (url.hostname === "localhost" || url.hostname === "127.0.0.1") && (url.protocol === "http:" || url.protocol === "https:");
  } catch {
    return false;
  }
}

export function isAllowedOrigin(origin: string | undefined | null) {
  if (!origin) return true;
  if (PRODUCTION_WEB_ORIGINS.includes(origin as (typeof PRODUCTION_WEB_ORIGINS)[number])) return true;
  if (env.allowedOrigins.includes(origin)) return true;
  if (env.nodeEnv !== "production" && isLocalDevOrigin(origin)) return true;
  return false;
}

export function applySecurityHeaders(res: { setHeader: (name: string, value: string) => void }) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  applySecurityHeaders(res);
  next();
}

export function originGuard(req: Request, res: Response, next: NextFunction) {
  if (!STATE_CHANGING.has(req.method.toUpperCase())) {
    next();
    return;
  }
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (origin && !isAllowedOrigin(origin)) {
    res.status(403).json({ error: "Origin is not allowed" });
    return;
  }
  next();
}

export function timingSafeEqualString(left: string, right: string) {
  const leftDigest = crypto.createHash("sha256").update(left).digest();
  const rightDigest = crypto.createHash("sha256").update(right).digest();
  return crypto.timingSafeEqual(leftDigest, rightDigest);
}

export async function writeSecurityAudit(opts: {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
}) {
  const payload = {
    type: "security_audit",
    action: opts.action,
    actorId: opts.actorId,
    targetType: opts.targetType,
    targetId: opts.targetId || "",
    details: opts.details || "",
    at: new Date().toISOString(),
  };
  console.info(JSON.stringify(payload));
  try {
    const actor = await prisma.user.findUnique({ where: { id: opts.actorId }, select: { id: true } });
    if (!actor) return;
    await writeAuditLog(opts);
  } catch (error) {
    console.error("Could not persist security audit log", error);
  }
}
