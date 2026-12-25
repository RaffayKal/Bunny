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
import { datingRouter } from "./routes/dating.js";
import { buySellRouter } from "./routes/buySell.js";
import { helpOffersRouter } from "./routes/helpOffers.js";
import { partnersRouter } from "./routes/partners.js";
import { errorHandler, HttpError } from "./lib/http.js";
import { CATEGORY_GROUPS, COUNTRIES, CURRENCIES, formatMembershipPriceWithTax } from "@bunny/shared";
import { getPublicSettings } from "./lib/settings.js";
import { env } from "./env.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    next();
  });
  app.use(
    cors({
      origin(origin, callback) {
        if (
          !origin ||
          origin === "https://playbunny.app" ||
          origin === "https://www.playbunny.app" ||
          origin === "https://bunny-web-dgc.pages.dev" ||
          env.allowedOrigins.includes(origin) ||
          env.nodeEnv !== "production"
        ) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin is not allowed"));
      },
      credentials: true,
    }),
  );
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === "https://playbunny.app" ||
        origin === "https://www.playbunny.app" ||
        origin === "https://bunny-web-dgc.pages.dev" ||
        env.allowedOrigins.includes(origin) ||
        env.nodeEnv !== "production")
    ) {
      res.setHeader("Vary", "Origin");
    }
    next();
  });
  app.use("/api/webhooks", express.raw({ type: "application/json" }), webhooksRouter);
  app.use(express.json({ limit: "8mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, name: "Bunny API" });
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
  app.use("/api/dating", datingRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/marketplace", buySellRouter);
  app.use("/api/help-offers", helpOffersRouter);
  app.use("/api/partners", partnersRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: err.issues[0]?.message || "Invalid request" });
    }
    if (err instanceof HttpError) return errorHandler(err, req, res, next);
    if (err instanceof Error && err.message === "Origin is not allowed") {
      return res.status(403).json({ error: "Origin is not allowed" });
    }
    return errorHandler(err, req, res, next);
  });

  return app;
}
