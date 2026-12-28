import { afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { setStripeForTests } = await import("../src/lib/stripe.ts");
const { stripeMethodFields } = await import("../src/lib/methods.ts");

const app = createApp();

async function signup(email: string, name: string) {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city: "Austin",
    country: "US",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  return res.body as { token: string; user: { id: string; currency: string } };
}

describe("Bunny wallet payment and payout methods", () => {
  const originalStripeKey = process.env.STRIPE_SECRET_KEY;
  const originalDemoMembership = process.env.DEMO_MEMBERSHIP;

  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  afterEach(() => {
    setStripeForTests(undefined);
    process.env.STRIPE_SECRET_KEY = originalStripeKey || "";
    process.env.DEMO_MEMBERSHIP = originalDemoMembership || "true";
  });

  it("lets a signed-in non-member start Stripe setup and passes currency to Checkout", async () => {
    const created: Array<Record<string, unknown>> = [];
    setStripeForTests({
      customers: {
        create: async () => ({ id: "cus_wallet_setup" }),
      },
      checkout: {
        sessions: {
          create: async (params: Record<string, unknown>) => {
            created.push(params);
            return { url: "https://checkout.stripe.test/setup" };
          },
        },
      },
    } as never);

    const helper = await signup("wallet-setup-free@example.com", "Wallet Setup Free");
    const setup = await request(app)
      .post("/api/payments/methods/setup")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(setup.status).toBe(200);
    expect(setup.body.url).toBe("https://checkout.stripe.test/setup");
    expect(setup.body.code).not.toBe("MEMBERSHIP_REQUIRED");
    expect(created[0]?.mode).toBe("setup");
    expect(created[0]?.currency).toBe("usd");
    expect(created[0]?.payment_method_types).toEqual(expect.arrayContaining(["card", "us_bank_account"]));

    const bank = await request(app)
      .post("/api/payments/methods/bank/setup")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(bank.status).toBe(200);
    expect(bank.body.url).toBe("https://checkout.stripe.test/setup");
    expect(created[1]?.mode).toBe("setup");
    expect(created[1]?.currency).toBe("usd");
    expect(created[1]?.payment_method_types).toEqual(["us_bank_account"]);
  });

  it("falls back when Cash App Pay is rejected in setup mode and returns a readable Stripe error", async () => {
    const created: Array<Record<string, unknown>> = [];
    setStripeForTests({
      customers: {
        create: async () => ({ id: "cus_wallet_cashapp" }),
      },
      checkout: {
        sessions: {
          create: async (params: Record<string, unknown>) => {
            created.push(params);
            const types = params.payment_method_types as string[];
            if (types.includes("cashapp")) {
              throw Object.assign(new Error("The payment method type cashapp is invalid in setup mode"), {
                type: "StripeInvalidRequestError",
              });
            }
            return { url: "https://checkout.stripe.test/setup-fallback" };
          },
        },
      },
    } as never);

    const helper = await signup("wallet-setup-fallback@example.com", "Wallet Setup Fallback");
    const setup = await request(app)
      .post("/api/payments/methods/setup")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(setup.status).toBe(200);
    expect(setup.body.url).toBe("https://checkout.stripe.test/setup-fallback");
    expect(created.at(-1)?.payment_method_types).toEqual(["card", "us_bank_account"]);
    expect(created.at(-1)?.currency).toBe("usd");

    setStripeForTests({
      customers: {
        create: async () => ({ id: "cus_wallet_error" }),
      },
      checkout: {
        sessions: {
          create: async () => {
            throw Object.assign(new Error("currency is required when using us_bank_account in setup mode"), {
              type: "StripeInvalidRequestError",
            });
          },
        },
      },
    } as never);
    const failed = await request(app)
      .post("/api/payments/methods/bank/setup")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(failed.status).toBe(400);
    expect(failed.body.error).toMatch(/currency is required/);
    expect(JSON.stringify(failed.body)).not.toMatch(/Something went wrong/);
  });

  it("syncs saved Stripe cards and bank accounts into Wallet", async () => {
    const helper = await signup("wallet-sync@example.com", "Wallet Sync");
    await prisma.user.update({
      where: { id: helper.user.id },
      data: { stripeCustomerId: "cus_wallet_sync" },
    });
    setStripeForTests({
      paymentMethods: {
        list: async () => ({
          data: [
            {
              id: "pm_card_sync",
              type: "card",
              card: { brand: "visa", last4: "4242" },
              billing_details: { address: { country: "US" } },
            },
            {
              id: "pm_bank_sync",
              type: "us_bank_account",
              us_bank_account: { bank_name: "Chase", last4: "6789", account_type: "checking" },
              billing_details: { address: { country: "US" } },
            },
          ],
        }),
      },
    } as never);

    const synced = await request(app)
      .post("/api/payments/methods/sync")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(synced.status).toBe(200);
    expect(synced.body.methods).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "card", last4: "4242", isDemo: false }),
        expect.objectContaining({ type: "bank_account", bankName: "Chase", last4: "6789", isDemo: false }),
      ]),
    );

    const listed = await request(app).get("/api/payments/methods").set("Authorization", `Bearer ${helper.token}`);
    expect(listed.body.methods).toHaveLength(2);

    const syncedAgain = await request(app)
      .post("/api/payments/methods/sync")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(syncedAgain.status).toBe(200);
    expect(syncedAgain.body.methods).toHaveLength(2);
  });

  it("starts a card-only Stripe Checkout setup session", async () => {
    const created: Array<Record<string, unknown>> = [];
    setStripeForTests({
      customers: {
        create: async () => ({ id: "cus_wallet_card_setup" }),
      },
      checkout: {
        sessions: {
          create: async (params: Record<string, unknown>) => {
            created.push(params);
            return { url: "https://checkout.stripe.test/card-setup" };
          },
        },
      },
    } as never);

    const helper = await signup("wallet-card-setup@example.com", "Wallet Card Setup");
    const setup = await request(app)
      .post("/api/payments/methods/setup-session")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ methodType: "card" });
    expect(setup.status).toBe(200);
    expect(setup.body.url).toBe("https://checkout.stripe.test/card-setup");
    expect(created[0]?.mode).toBe("setup");
    expect(created[0]?.payment_method_types).toEqual(["card", "link"]);
    expect(created[0]?.success_url).toMatch(/\/wallet\?setup=success/);
    expect(created[0]?.success_url).toMatch(/session_id=\{CHECKOUT_SESSION_ID\}/);
  });

  it("falls back to card-only Checkout when Stripe rejects Link in setup mode", async () => {
    const created: Array<Record<string, unknown>> = [];
    setStripeForTests({
      customers: {
        create: async () => ({ id: "cus_wallet_link_fallback" }),
      },
      checkout: {
        sessions: {
          create: async (params: Record<string, unknown>) => {
            created.push(params);
            const types = params.payment_method_types as string[];
            if (types.includes("link")) {
              throw Object.assign(new Error("The payment method type link is invalid in setup mode"), {
                type: "StripeInvalidRequestError",
              });
            }
            return { url: "https://checkout.stripe.test/card-setup-fallback" };
          },
        },
      },
    } as never);

    const helper = await signup("wallet-link-fallback@example.com", "Wallet Link Fallback");
    const setup = await request(app)
      .post("/api/payments/methods/setup-session")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ methodType: "card" });
    expect(setup.status).toBe(200);
    expect(setup.body.url).toBe("https://checkout.stripe.test/card-setup-fallback");
    expect(created.at(-1)?.payment_method_types).toEqual(["card"]);
  });

  it("preserves a safe returnTo on Checkout success and cancel URLs and ignores external URLs", async () => {
    const created: Array<Record<string, unknown>> = [];
    setStripeForTests({
      customers: {
        create: async () => ({ id: "cus_wallet_return" }),
      },
      checkout: {
        sessions: {
          create: async (params: Record<string, unknown>) => {
            created.push(params);
            return { url: "https://checkout.stripe.test/return-setup" };
          },
        },
      },
    } as never);

    const helper = await signup("wallet-return-to@example.com", "Wallet Return To");
    const safe = await request(app)
      .post("/api/payments/methods/setup-session")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ methodType: "card", returnTo: "/jobs/job_123" });
    expect(safe.status).toBe(200);
    expect(String(created[0]?.success_url)).toContain("returnTo=%2Fjobs%2Fjob_123");
    expect(String(created[0]?.cancel_url)).toContain("returnTo=%2Fjobs%2Fjob_123");

    const unsafe = await request(app)
      .post("/api/payments/methods/setup")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ returnTo: "https://evil.example/phish" });
    expect(unsafe.status).toBe(200);
    expect(String(created[1]?.success_url)).not.toContain("evil.example");
    expect(String(created[1]?.cancel_url)).not.toContain("returnTo=");

    const protocolRelative = await request(app)
      .post("/api/payments/methods/bank/setup")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ returnTo: "//evil.example" });
    expect(protocolRelative.status).toBe(200);
    expect(String(created[2]?.success_url)).not.toContain("evil.example");
    expect(String(created[2]?.cancel_url)).not.toContain("returnTo=");
  });

  it("formats Link, Apple Pay, and Google Pay payment methods for Wallet", () => {
    expect(
      stripeMethodFields({
        id: "pm_link",
        type: "link",
        link: { email: "wallet@example.com" },
        card: { last4: "4242" },
      }),
    ).toEqual(expect.objectContaining({ type: "link", brand: "Stripe Link", last4: "4242" }));

    expect(
      stripeMethodFields({
        id: "pm_apple",
        type: "card",
        card: { brand: "visa", last4: "1111", wallet: { type: "apple_pay" } },
      }),
    ).toEqual(expect.objectContaining({ type: "card", brand: "Apple Pay · Visa", last4: "1111" }));

    expect(
      stripeMethodFields({
        id: "pm_google",
        type: "card",
        card: { brand: "mastercard", last4: "4444", wallet: { type: "google_pay" } },
      }),
    ).toEqual(expect.objectContaining({ type: "card", brand: "Google Pay · Mastercard", last4: "4444" }));
  });

  it("syncs a Checkout setup session payment method and saved Link methods", async () => {
    const helper = await signup("wallet-session-sync@example.com", "Wallet Session Sync");
    await prisma.user.update({
      where: { id: helper.user.id },
      data: { stripeCustomerId: "cus_wallet_session" },
    });
    const attached: string[] = [];
    setStripeForTests({
      checkout: {
        sessions: {
          retrieve: async (sessionId: string) => {
            expect(sessionId).toBe("cs_setup_link");
            return {
              id: sessionId,
              customer: "cus_wallet_session",
              metadata: { userId: helper.user.id },
              setup_intent: {
                id: "seti_link",
                payment_method: "pm_link_session",
              },
            };
          },
        },
      },
      paymentMethods: {
        retrieve: async (id: string) => ({
          id,
          type: "link",
          customer: null,
          link: { email: "wallet-session-sync@example.com" },
          card: { last4: "4242" },
        }),
        attach: async (id: string) => {
          attached.push(id);
          return {
            id,
            type: "link",
            customer: "cus_wallet_session",
            link: { email: "wallet-session-sync@example.com" },
            card: { last4: "4242" },
          };
        },
        list: async (params: { type?: string }) => ({
          data:
            params.type === "link"
              ? [
                  {
                    id: "pm_link_listed",
                    type: "link",
                    link: { email: "wallet-session-sync@example.com" },
                    card: { last4: "9999" },
                  },
                ]
              : [],
        }),
      },
    } as never);

    const synced = await request(app)
      .post("/api/payments/methods/sync")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ sessionId: "cs_setup_link" });
    expect(synced.status).toBe(200);
    expect(attached).toContain("pm_link_session");
    expect(synced.body.methods).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "link", brand: "Stripe Link", last4: "4242", isDemo: false, isDefault: true }),
        expect.objectContaining({ type: "link", brand: "Stripe Link", last4: "9999", isDemo: false }),
      ]),
    );
  });

  it("rejects raw card numbers when Stripe is enabled", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_wallet_live";
    setStripeForTests({} as never);

    const helper = await signup("wallet-raw-card@example.com", "Wallet Raw Card");
    const card = await request(app)
      .post("/api/payments/methods/card")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        cardholderName: "Wallet Raw Card",
        cardNumber: "4242424242424242",
        expiry: "12/30",
        cvc: "123",
      });
    expect(card.status).toBe(400);
    expect(card.body.error).toMatch(/setup-session/);
    expect(card.body.code).toBe("STRIPE_CHECKOUT_REQUIRED");

    const payout = await request(app)
      .post("/api/payments/payouts/card")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        cardholderName: "Wallet Raw Card",
        cardNumber: "4242424242424242",
        expiry: "12/30",
        cvc: "123",
        country: "US",
      });
    expect(payout.status).toBe(400);
    expect(payout.body.error).toMatch(/payouts\/connect/);
    expect(payout.body.code).toBe("STRIPE_CONNECT_REQUIRED");
  });

  it("saves live payout bank and debit card methods when Stripe is enabled and demo membership is off", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_wallet_live";
    process.env.DEMO_MEMBERSHIP = "false";
    setStripeForTests({} as never);

    const helper = await signup("wallet-live-payout@example.com", "Wallet Live Payout");
    const blockedDemo = await request(app)
      .post("/api/payments/payouts/demo/bank")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankName: "Ally", accountType: "checking", last4: "2468" });
    expect(blockedDemo.status).toBe(403);

    const bank = await request(app)
      .post("/api/payments/payouts/method")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        methodType: "bank",
        bankName: "Ally",
        accountType: "checking",
        last4: "2468",
        country: "US",
        rail: "ach",
        cashtag: "helperpay",
      });
    expect(bank.status).toBe(200);
    expect(bank.body.user.payoutAccountStatus).toBe("active");
    expect(bank.body.user.payoutBankName).toBe("Ally");
    expect(bank.body.user.payoutAccountType).toBe("checking");
    expect(bank.body.user.payoutLast4).toBe("2468");
    expect(bank.body.user.payoutRail).toBe("ach");
    expect(bank.body.user.payoutCashtag).toBe("$helperpay");

    const rawBank = await request(app)
      .post("/api/payments/payouts/method")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        methodType: "bank",
        bankName: "Ally",
        accountType: "checking",
        last4: "2468",
        accountNumber: "123456789",
        routingNumber: "021000021",
      });
    expect(rawBank.status).toBe(400);

    const card = await request(app)
      .post("/api/payments/payouts/method")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        methodType: "card",
        cardBrand: "Visa",
        last4: "4242",
        country: "US",
      });
    expect(card.status).toBe(200);
    expect(card.body.user.payoutAccountStatus).toBe("active");
    expect(card.body.user.payoutBankName).toBe("Visa");
    expect(card.body.user.payoutAccountType).toBe("debit");
    expect(card.body.user.payoutLast4).toBe("4242");
    expect(card.body.user.payoutRail).toBe("card");

    const rawCard = await request(app)
      .post("/api/payments/payouts/method")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        methodType: "card",
        cardBrand: "Visa",
        last4: "4242",
        cardNumber: "4242424242424242",
      });
    expect(rawCard.status).toBe(400);

    const removed = await request(app)
      .delete("/api/payments/payouts")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.user.payoutAccountStatus).toBe("none");
    expect(removed.body.user.payoutLast4).toBe("");
    expect(removed.body.user.payoutBankName).toBe("");
    expect(removed.body.user.payoutRail).toBe("");
  });
});
