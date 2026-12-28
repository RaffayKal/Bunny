import express from "express";
import cors from "cors";
import helmet from "helmet";
import { ZodError } from "zod";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { bookingsRouter, jobsRouter } from "./routes/jobs.js";
import { customRequestsRouter } from "./routes/customRequests.js";
import { categoriesRouter, helpersRouter } from "./routes/helpers.js";
import { membershipRouter } from "./routes/membership.js";
import { adminRouter } from "./routes/admin.js";
import { paymentsRouter } from "./routes/payments.js";
import { webhooksRouter } from "./routes/webhooks.js";
import { favoritesRouter } from "./routes/favorites.js";
import { photosRouter } from "./routes/photos.js";
import { verificationRouter } from "./routes/verification.js";
import { notificationsRouter } from "./routes/notifications.js";
import { aiRouter } from "./routes/ai.js";
import { opsRouter } from "./routes/ops.js";
import { datingRouter } from "./routes/dating.js";
import { buySellRouter } from "./routes/buySell.js";
import { partnersRouter } from "./routes/partners.js";
import { reportsRouter } from "./routes/reports.js";
import { publicOpsRouter } from "./routes/publicOps.js";
import { errorHandler, HttpError } from "./lib/http.js";
import { optionalAuth } from "./middleware/auth.js";
import { platformControlGuard } from "./middleware/platform.js";
import { CATEGORY_GROUPS, COUNTRIES, CURRENCIES, formatMembershipPriceWithTax } from "@bunny/shared";
import { getDatingEnabled, getPublicSettings } from "./lib/settings.js";
import { checkrEnabled, env } from "./env.js";
import { prisma } from "./db.js";
import { isAllowedOrigin, originGuard, securityHeadersMiddleware } from "./lib/security.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
      hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );
  app.use(securityHeadersMiddleware);
  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin is not allowed"));
      },
      credentials: true,
    }),
  );
  app.use(originGuard);
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    next();
  });
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader("Vary", "Origin");
    }
    next();
  });
  app.use("/api/webhooks", express.raw({ type: "application/json" }), webhooksRouter);
  app.use(express.json({ limit: "8mb" }));
  app.use(optionalAuth);
  app.use(platformControlGuard);

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, name: "Bunny API", db: "ok" });
    } catch {
      res.status(503).json({ ok: false, name: "Bunny API", db: "unavailable" });
    }
  });
  app.get("/api/meta", async (_req, res) => {
    const settings = await getPublicSettings();
    const groups = [...new Set([...CATEGORY_GROUPS, ...settings.categories.map((category) => category.group)])];
    res.json({
      categories: settings.categories,
      categoryGroups: groups,
      countries: COUNTRIES,
      currencies: CURRENCIES,
      membershipPrice: settings.membershipPrice,
      membershipPriceCents: settings.membershipPriceCents,
      membershipCurrency: "USD",
      membershipPriceNote: `${formatMembershipPriceWithTax(settings.membershipPriceCents)} worldwide`,
      signOffWindowHours: settings.signOffWindowHours,
      allowNewSignups: settings.allowNewSignups,
      announcementBanner: settings.announcementBanner,
      maintenanceMode: settings.maintenanceMode,
      jobsEnabled: settings.jobsEnabled,
      marketplaceEnabled: settings.marketplaceEnabled,
      datingEnabled: settings.datingEnabled,
      datingActive: settings.datingActive,
      checkrEnabled: checkrEnabled(),
      stripePublishableKey: env.stripePublishableKey || null,
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/categories", categoriesRouter);
  app.use("/api/helpers", helpersRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/custom-requests", customRequestsRouter);
  app.use("/api/jobs", jobsRouter);
  app.use("/api/membership", membershipRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/favorites", favoritesRouter);
  app.use("/api/photos", photosRouter);
  app.use("/api/verification", verificationRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/dating", async (req, res, next) => {
    try {
      if (!(await getDatingEnabled())) {
        return res.status(404).json({ error: "Dating is not currently available" });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  }, datingRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/ops", opsRouter);
  app.use("/api/marketplace", buySellRouter);
  app.use("/api/partners", partnersRouter);
  app.use("/api/reports", reportsRouter);
  app.use("/api", publicOpsRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const field = issue?.path?.length ? String(issue.path[issue.path.length - 1]) : "";
      const labels: Record<string, string> = {
        routingNumber: "Enter a 9-digit routing number",
        accountNumber: "Enter a valid account number",
        confirmAccountNumber: "Confirm the account number",
        cardNumber: "Enter a valid card number",
        expiry: "Enter a valid expiration as MM/YY",
        cvc: "Enter a valid CVC",
      };
      return res.status(400).json({ error: labels[field] || issue?.message || "Invalid request" });
    }
    if (err instanceof HttpError) return errorHandler(err, req, res, next);
    if (err instanceof Error && err.message === "Origin is not allowed") {
      return res.status(403).json({ error: "Origin is not allowed" });
    }
    void prisma.appErrorLog.create({
      data: { path: req.path, message: err instanceof Error ? err.message : "Unknown error" },
    }).catch(() => undefined);
    return errorHandler(err, req, res, next);
  });

  return app;
}
