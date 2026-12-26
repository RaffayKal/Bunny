import type { NextFunction, Request, RequestHandler, Response } from "express";

type Bucket = { count: number; resetAt: number };

function clientKey(req: Request) {
  const cfIp = req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0]!.trim();
  return req.ip || req.socket.remoteAddress || "unknown";
}

export function createRateLimiter(opts: {
  windowMs: number;
  max: number;
  message: string;
  keyFor?: (req: Request) => string;
}) {
  const hits = new Map<string, Bucket>();
  const handler: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    if (process.env.RATE_LIMIT_DISABLED === "true") {
      next();
      return;
    }
    const now = Date.now();
    const key = opts.keyFor ? opts.keyFor(req) : clientKey(req);
    const current = hits.get(key);
    const bucket = !current || current.resetAt <= now ? { count: 0, resetAt: now + opts.windowMs } : current;
    bucket.count += 1;
    hits.set(key, bucket);
    const remaining = Math.max(0, opts.max - bucket.count);
    res.setHeader("RateLimit-Limit", String(opts.max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil((bucket.resetAt - now) / 1000)));
    if (bucket.count > opts.max) {
      res.status(429).json({ error: opts.message });
      return;
    }
    next();
  };
  return handler;
}

export const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many sign-in attempts. Please wait and try again.",
});

export const signupRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: "Too many signup attempts. Please wait and try again.",
});

export const passwordResetRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 8,
  message: "Too many password reset attempts. Please wait and try again.",
});

export const bookingRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many booking requests. Please wait and try again.",
});

export const uploadRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: "Too many photo uploads. Please wait and try again.",
});

function userOrIpKey(req: Request) {
  const auth = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  return `${clientKey(req)}|${auth || "anon"}`;
}

export const aiRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many assistant requests. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const opsRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 24,
  message: "Too many Bunny Desk requests. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const datingActionRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 80,
  message: "Too many Dating actions. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const messageRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: "Too many messages. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const reportRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  message: "Too many reports. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const paymentRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many wallet changes. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const listingRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many listing changes. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const meetupRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many meetup requests. Please wait and try again.",
  keyFor: userOrIpKey,
});

export const pinRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: "Too many PIN attempts. Please wait and try again.",
  keyFor: userOrIpKey,
});
