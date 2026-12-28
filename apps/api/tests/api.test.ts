import { beforeAll, describe, expect, it } from "vitest";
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
const { enableDatingForTests } = await import("./helpers.ts");

const app = createApp();

async function signup(email: string, name: string, extra: Record<string, string> = {}) {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city: extra.city || "Austin",
    country: extra.country || "US",
    postalCode: extra.postalCode || "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as { token: string; user: { id: string } };
}

async function activate(token: string) {
  const res = await request(app)
    .post("/api/membership/pay")
    .set("Authorization", `Bearer ${token}`)
    .send({ type: "card" });
  expect(res.status).toBe(200);
  expect(res.body.user.membershipStatus).toBe("active");
}

describe("Bunny API", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await prisma.marketplaceMessage.deleteMany();
    await prisma.marketplaceReport.deleteMany();
    await prisma.marketplaceOffer.deleteMany();
    await prisma.marketplaceSave.deleteMany();
    await prisma.marketplaceListingPhoto.deleteMany();
    await prisma.marketplaceListing.deleteMany();
    await prisma.review.deleteMany();
    await prisma.message.deleteMany();
    await prisma.jobPhoto.deleteMany();
    await prisma.dispute.deleteMany();
    await prisma.datingMessage.deleteMany();
    await prisma.datingMatch.deleteMany();
    await prisma.notificationDismissal.deleteMany();
    await prisma.partnerInquiry.deleteMany();
    await prisma.datingReport.deleteMany();
    await prisma.datingBlock.deleteMany();
    await prisma.datingAction.deleteMany();
    await prisma.datingPhoto.deleteMany();
    await prisma.datingProfile.deleteMany();
    await prisma.hireInterest.deleteMany();
    await prisma.favorite.deleteMany();
    await prisma.jobPayment.deleteMany();
    await prisma.offer.deleteMany();
    await prisma.job.deleteMany();
    await prisma.helperService.deleteMany();
    await prisma.savedPaymentMethod.deleteMany();
    await prisma.membershipPayment.deleteMany();
    await prisma.ownerPayout.deleteMany();
    await prisma.ownerBankAccount.deleteMany();
    await prisma.adminAuditLog.deleteMany();
    await prisma.authToken.deleteMany();
    await prisma.socialAccount.deleteMany();
    await prisma.oAuthState.deleteMany();
    await prisma.user.deleteMany();
    await prisma.platformCategory.deleteMany();
    await prisma.appSetting.deleteMany();
    await enableDatingForTests();
    await prisma.user.create({
      data: {
        email: "admin@bunny.app",
        passwordHash: "$2a$10$abcdefghijklmnopqrstuv",
        name: "Admin",
        isAdmin: true,
        membershipStatus: "active",
      },
    });
  });

  it("lists worldwide countries, grouped categories, and keeps category browse on /api/jobs", async () => {
    const meta = await request(app).get("/api/meta");
    expect(meta.status).toBe(200);
    expect(meta.body.countries.length).toBeGreaterThanOrEqual(240);
    expect(meta.body.currencies).toEqual(expect.arrayContaining(["USD", "NGN", "KES", "BRL", "PHP", "SAR", "PLN", "COP", "ARS"]));
    expect(meta.body.categories.length).toBe(37);
    expect(meta.body.categories.some((item: { name: string }) => item.name === "Dating")).toBe(false);
    expect(meta.body.categories.some((item: { name: string }) => item.name === "Massage & Wellness")).toBe(false);
    expect(meta.body.categories.some((item: { name: string }) => item.name === "Chiropractor")).toBe(false);
    expect(meta.body.categories.some((item: { name: string }) => item.name === "Social & Event Companion")).toBe(false);
    expect(meta.body.categoryGroups.length).toBeGreaterThanOrEqual(6);
    expect(meta.body.membershipPrice).toBe(0.99);
    expect(meta.body.membershipPriceCents).toBe(99);
    expect(meta.body.membershipPriceNote).toMatch(/\$0\.99 USD\/month \+ applicable taxes and any legally required fees/);

    const categories = await request(app).get("/api/categories");
    expect(categories.status).toBe(200);
    expect(categories.body.categories.length).toBe(37);
    expect(categories.body.categories.some((item: { name: string }) => item.name === "Dating")).toBe(false);
    expect(categories.body.categories[0].group).toBeTruthy();

    const jobs = await request(app).get("/api/jobs");
    expect(jobs.status).toBe(200);
    expect(jobs.body.jobs).toEqual([]);

    const blocked = await request(app).post("/api/jobs").send({ title: "Nope" });
    expect([401, 402, 410]).toContain(blocked.status);
  });

  it("blocks booking without membership and keeps membership at $0.99 USD", async () => {
    const sam = await signup("sam@example.com", "Sam Brooks");
    const helper = await signup("helper-block@example.com", "Helper Block");
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekends",
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40 }],
      });

    const blocked = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${sam.token}`)
      .send({
        helperId: helper.user.id,
        category: "Moving & Heavy Lifting",
        description: "Need help moving a sofa this weekend.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(blocked.status).toBe(402);
    expect(blocked.body.code).toBe("MEMBERSHIP_REQUIRED");

    const membership = await request(app)
      .get("/api/membership")
      .set("Authorization", `Bearer ${sam.token}`);
    expect(membership.status).toBe(200);
    expect(membership.body.membership.currency).toBe("USD");
    expect(membership.body.membership.priceAmount).toBe(0.99);
    expect(membership.body.membership.priceLabel).toMatch(/\$0\.99/);
    expect(membership.body.membership.ownerCashtag).toBeUndefined();
    expect(membership.body.membership.payUrl).toBeUndefined();
    expect(JSON.stringify(membership.body)).not.toMatch(/cash\.app\/\$|CASHAPP_CASHTAG|ownerCashtag/);

    const gone = await request(app)
      .post("/api/membership/cashapp/submit")
      .set("Authorization", `Bearer ${sam.token}`)
      .send({});
    expect(gone.status).toBe(404);
  });

  it("activates membership immediately after in-app payment", async () => {
    const user = await signup("pay@example.com", "Pay User");
    const paid = await request(app)
      .post("/api/membership/pay")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ type: "cashapp" });
    expect(paid.status).toBe(200);
    expect(paid.body.user.membershipStatus).toBe("active");
    expect(paid.body.receipt.status).toBe("approved");
    expect(paid.body.membership.active).toBe(true);
    expect(paid.body.membership.receipts.length).toBeGreaterThan(0);
    expect(paid.body.receipt.amount).toBe(0.99);
    expect(paid.body.membership.priceAmount).toBe(0.99);
  });

  it("books a helper, accepts, pays, completes, and reviews", async () => {
    const hirer = await signup("maya@example.com", "Maya Chen");
    const helper = await signup("jordan@example.com", "Jordan Hale");
    await activate(hirer.token);
    await activate(helper.token);

    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekends",
        serviceExperience: "Apartment moves around Austin.",
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40, experience: "Stairs and trucks." }],
      });
    expect(listed.status).toBe(200);
    expect(listed.body.user.offerServices).toBe(true);

    const helpers = await request(app).get("/api/helpers?category=moving&country=US&city=Austin");
    expect(helpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(true);

    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });

    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "moving",
        description: "Need two hours of help moving a sofa and boxes.",
        city: "Austin",
        postalCode: "78704",
        address: "100 Congress Ave",
        hours: 2,
        agreedAmount: 80,
        preferredDate: "2026-12-27",
      });
    expect(booking.status).toBe(201);
    expect(booking.body.job.status).toBe("pending_acceptance");
    expect(booking.body.job.currency).toBe("USD");

    const detail = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(detail.body.payment.status).toBe("held_in_escrow");
    expect(detail.body.payment.amount).toBe(80);

    const accept = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(accept.status).toBe(200);
    expect(accept.body.job.status).toBe("hired");

    const hirerView = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(hirerView.body.job.checkInPin).toMatch(/^\d{4}$/);
    const helperView = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperView.body.job.checkInPin).toBeNull();

    const blockedComplete = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/complete`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(blockedComplete.status).toBe(400);

    const checkIn = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/check-in`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ pin: hirerView.body.job.checkInPin });
    expect(checkIn.status).toBe(200);
    expect(checkIn.body.job.status).toBe("in_progress");

    const message = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/messages`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ body: "On my way, 10 minutes out." });
    expect(message.status).toBe(201);

    const photo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const proof = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/proof`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ note: "Sofa and boxes moved into the living room.", photos: [photo] });
    expect(proof.status).toBe(200);
    expect(proof.body.job.status).toBe("awaiting_signoff");
    expect(proof.body.job.signOffDeadline).toBeTruthy();
    expect(proof.body.photos).toHaveLength(1);
    const photoFile = await request(app)
      .get(proof.body.photos[0].url)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(photoFile.status).toBe(200);
    expect(photoFile.headers["content-type"]).toMatch(/image\/png/);

    const stillHeld = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(stillHeld.body.payment.status).toBe("held_in_escrow");

    const complete = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/sign-off`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ confirmed: true });
    expect(complete.status).toBe(200);
    expect(complete.body.payment.status).toBe("released");

    const review = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/reviews`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ rating: 5, comment: "Careful with the sofa and easy to book." });
    expect(review.status).toBe(201);
  });

  it("lets a helper decline a booking and refunds the hold", async () => {
    const hirer = await signup("decline-hirer@example.com", "Decline Hirer");
    const helper = await signup("decline-helper@example.com", "Decline Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Pet Care & Dog Walking", rateType: "flat", rateAmount: 25 }],
      });
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Pet Care & Dog Walking",
        description: "Need a 30 minute dog walk this evening.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(booking.status).toBe(201);
    const decline = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/decline`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(decline.status).toBe(200);
    expect(decline.body.job.status).toBe("declined");
    const detail = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(detail.body.payment.status).toBe("refunded");
  });

  it("cancels an in-app membership", async () => {
    const user = await signup("demo@example.com", "Demo User");
    await activate(user.token);
    const cancel = await request(app)
      .post("/api/membership/cancel")
      .set("Authorization", `Bearer ${user.token}`);
    expect(cancel.body.user.membershipStatus).toBe("canceled");
  });

  it("links demo bank accounts without storing raw numbers", async () => {
    const hirer = await signup("bank-hirer@example.com", "Bank Hirer");
    const worker = await signup("bank-worker@example.com", "Bank Worker");
    await activate(hirer.token);
    await activate(worker.token);

    const rejected = await request(app)
      .post("/api/payments/methods/demo/bank")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        bankName: "Chase",
        accountType: "checking",
        last4: "4321",
        routingNumber: "110000000",
        accountNumber: "000123456789",
      });
    expect(rejected.status).toBe(400);

    const linked = await request(app)
      .post("/api/payments/methods/demo/bank")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ bankName: "Chase", accountType: "checking", last4: "4321" });
    expect(linked.status).toBe(201);
    expect(linked.body.method.type).toBe("bank_account");
    expect(linked.body.method.last4).toBe("4321");

    const payout = await request(app)
      .post("/api/payments/payouts/demo/bank")
      .set("Authorization", `Bearer ${worker.token}`)
      .send({ bankName: "Ally", accountType: "savings", last4: "9988" });
    expect(payout.status).toBe(200);
    expect(payout.body.user.payoutLast4).toBe("9988");
  });

  it("filters helpers by country and city and supports worldwide signup", async () => {
    const helper = await signup("london-helper@example.com", "London Helper", {
      country: "GB",
      city: "London",
      postalCode: "SW1A 1AA",
    });
    await activate(helper.token);
    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Furniture Assembly", rateType: "flat", rateAmount: 55 }],
      });
    expect(listed.body.user.currency).toBe("GBP");
    expect(listed.body.user.services[0].currency).toBe("GBP");

    const filtered = await request(app).get("/api/helpers?category=furniture&country=GB&city=London");
    expect(filtered.body.helpers.some((item: { name: string }) => item.name === "London Helper")).toBe(true);
    expect(filtered.body.helpers.every((item: { country: string }) => item.country === "GB")).toBe(true);

    const nigeria = await signup("lagos@example.com", "Lagos Helper", {
      country: "NG",
      city: "Lagos",
      postalCode: "101241",
    });
    expect(nigeria.user.id).toBeTruthy();
    const nigeriaMe = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${nigeria.token}`);
    expect(nigeriaMe.body.user.currency).toBe("NGN");

    const membership = await request(app)
      .get("/api/membership")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(membership.body.membership.currency).toBe("USD");
    expect(membership.body.membership.priceLabel).toMatch(/\$0\.99/);
  });

  it("lets workers create, search, book, edit, and delete custom services", async () => {
    const hirer = await signup("custom-hirer@example.com", "Custom Hirer");
    const helper = await signup("custom-helper@example.com", "Custom Helper");
    await activate(hirer.token);
    await activate(helper.token);

    const created = await request(app)
      .post("/api/users/me/custom-services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Piano moving and tight staircases",
        description: "Two-person piano moves through narrow apartment stairwells.",
        rateType: "flat",
        rateAmount: 220,
        currency: "USD",
        categoryGroup: "Moving, Cleaning & Outdoors",
      });
    expect(created.status).toBe(201);
    const custom = created.body.user.services.find((item: { isCustom: boolean }) => item.isCustom);
    expect(custom.title).toBe("Piano moving and tight staircases");
    expect(created.body.user.offerServices).toBe(true);

    const search = await request(app).get("/api/categories?q=piano");
    expect(search.body.customServices.some((item: { title: string }) => item.title.includes("Piano"))).toBe(true);

    const customCategory = await request(app).get("/api/helpers?category=other");
    expect(customCategory.body.customServices.some((item: { id: string }) => item.id === custom.id)).toBe(true);

    const grouped = await request(app).get("/api/helpers?category=moving");
    expect(grouped.body.customServices.some((item: { id: string }) => item.id === custom.id)).toBe(true);

    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });

    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Custom / Anything Else",
        serviceId: custom.id,
        description: "Need help moving an upright piano up one flight of stairs.",
        city: "Austin",
        postalCode: "78704",
        address: "100 Congress Ave",
        agreedAmount: 220,
      });
    expect(booking.status).toBe(201);
    expect(booking.body.job.title).toMatch(/Piano moving/);

    const updated = await request(app)
      .patch(`/api/users/me/custom-services/${custom.id}`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ rateAmount: 240, categoryGroup: "Custom / Anything Else" });
    expect(updated.status).toBe(200);
    expect(updated.body.user.services.find((item: { id: string }) => item.id === custom.id).rateAmount).toBe(240);

    const removed = await request(app)
      .delete(`/api/users/me/custom-services/${custom.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.user.services.some((item: { id: string }) => item.id === custom.id)).toBe(false);
  });

  it("posts custom job requests, accepts offers, and converts them into bookings", async () => {
    const guest = await signup("guest-request@example.com", "Guest Hirer");
    const hirer = await signup("request-hirer@example.com", "Request Hirer", { country: "GB", city: "London", postalCode: "SW1A 1AA" });
    const helper = await signup("request-helper@example.com", "Request Helper", { country: "GB", city: "London", postalCode: "E1 6AN" });

    const postedFree = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${guest.token}`)
      .send({
        title: "Wait for a parcel",
        description: "Need someone to wait at the flat for a parcel this afternoon.",
        country: "GB",
        city: "London",
        postalCode: "SW1A 1AA",
        budgetType: "flat",
        budgetAmount: 25,
      });
    expect(postedFree.status).toBe(201);
    expect(postedFree.body.request.status).toBe("open");

    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekdays",
        services: [{ category: "Custom / Anything Else", rateType: "flat", rateAmount: 25 }],
      });
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });

    const created = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Wait for a sofa delivery",
        description: "Collect spare keys and wait for the sofa delivery in Pimlico.",
        country: "GB",
        city: "London",
        county: "Greater London",
        postalCode: "SW1V 3EN",
        preferredDate: "2026-12-29",
        preferredTime: "11:00",
        budgetType: "hourly",
        budgetAmount: 22,
        hours: 3,
      });
    expect(created.status).toBe(201);
    expect(created.body.request.status).toBe("open");
    expect(created.body.request.isCustomRequest).toBe(true);
    expect(created.body.request.categoryGroup).toBe("Custom / Anything Else");
    expect(created.body.request.currency).toBe("GBP");

    const listed = await request(app).get("/api/custom-requests?country=GB&city=London&q=sofa");
    expect(listed.status).toBe(200);
    expect(listed.body.requests.some((item: { id: string }) => item.id === created.body.request.id)).toBe(true);

    const publicJobs = await request(app).get("/api/jobs");
    expect(publicJobs.body.jobs).toEqual([]);

    const board = await request(app).get("/api/jobs/board?county=greater london");
    expect(board.status).toBe(200);
    expect(board.body.jobs.some((item: { id: string }) => item.id === created.body.request.id)).toBe(true);

    const edited = await request(app)
      .patch(`/api/custom-requests/${created.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ title: "Wait for a sofa delivery in Pimlico" });
    expect(edited.status).toBe(200);
    expect(edited.body.request.title).toMatch(/Pimlico/);

    const offer = await request(app)
      .post(`/api/custom-requests/${created.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can collect the keys and wait for the sofa.", proposedAmount: 66, rateNote: "Three hours" });
    expect(offer.status).toBe(201);

    const detail = await request(app)
      .get(`/api/custom-requests/${created.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(detail.body.offers).toHaveLength(1);

    const accepted = await request(app)
      .post(`/api/custom-requests/${created.body.request.id}/offers/${offer.body.offer.id}/accept`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.job.status).toBe("pending_acceptance");
    expect(accepted.body.job.hiredHelper.id).toBe(helper.user.id);
    expect(accepted.body.job.agreedAmount).toBe(66);

    const booking = await request(app)
      .get(`/api/jobs/${created.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(booking.status).toBe(200);
    expect(booking.body.payment.status).toBe("held_in_escrow");
    expect(booking.body.payment.amount).toBe(66);

    const helperAccept = await request(app)
      .post(`/api/jobs/${created.body.request.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperAccept.body.job.status).toBe("hired");

    const pinView = await request(app)
      .get(`/api/jobs/${created.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    await request(app)
      .post(`/api/jobs/${created.body.request.id}/check-in`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ pin: pinView.body.job.checkInPin });

    const message = await request(app)
      .post(`/api/jobs/${created.body.request.id}/messages`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ body: "Keys collected, waiting downstairs." });
    expect(message.status).toBe(201);

    const photo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    await request(app)
      .post(`/api/jobs/${created.body.request.id}/proof`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ note: "Sofa is in the lounge and photos are uploaded.", photos: [photo] });

    const complete = await request(app)
      .post(`/api/jobs/${created.body.request.id}/sign-off`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ confirmed: true });
    expect(complete.body.payment.status).toBe("released");

    const review = await request(app)
      .post(`/api/jobs/${created.body.request.id}/reviews`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ rating: 5, comment: "On time and careful with the sofa." });
    expect(review.status).toBe(201);

    const leftover = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Hold a table at the cafe",
        description: "Need someone to hold a window table for twenty minutes.",
        country: "GB",
        city: "London",
        postalCode: "SW1A 1AA",
        budgetType: "flat",
        budgetAmount: 15,
      });
    const cancelled = await request(app)
      .post(`/api/custom-requests/${leftover.body.request.id}/cancel`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.request.status).toBe("cancelled");
  });

  it("freezes escrow on dispute and refunds helper no-shows", async () => {
    const hirer = await signup("escrow-hirer@example.com", "Escrow Hirer");
    const helper = await signup("escrow-helper@example.com", "Escrow Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availableToday: true,
        bringsOwnTools: true,
        hasTruckVan: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 55 }],
      });
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });

    const filtered = await request(app).get("/api/helpers?category=handyman&availableToday=true&bringsOwnTools=true&hasTruckVan=true");
    expect(filtered.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(true);

    const favorite = await request(app)
      .post(`/api/favorites/${helper.user.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(favorite.status).toBe(201);

    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need a shelf hung in the hallway this afternoon.",
        city: "Austin",
        postalCode: "78704",
      });
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    const detail = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/check-in`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ pin: detail.body.job.checkInPin });
    const photo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/proof`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ note: "Shelf is up but the hirer wants to inspect.", photos: [photo] });

    const dispute = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/dispute`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ reason: "incomplete_work", details: "The shelf is crooked and one bracket is missing.", photos: [photo] });
    expect(dispute.status).toBe(200);
    expect(dispute.body.job.status).toBe("disputed");
    const frozen = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(frozen.body.payment.status).toBe("disputed");

    const blocked = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/sign-off`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ confirmed: true });
    expect(blocked.status).toBe(400);

    const noShowBooking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need help hanging a second shelf tomorrow morning.",
        city: "Austin",
        postalCode: "78704",
      });
    await request(app)
      .post(`/api/jobs/${noShowBooking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    const noShow = await request(app)
      .post(`/api/jobs/${noShowBooking.body.job.id}/no-show`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(noShow.body.job.status).toBe("no_show");
    const refunded = await request(app)
      .get(`/api/jobs/${noShowBooking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(refunded.body.payment.status).toBe("refunded");

    const helperAfterNoShow = await request(app).get(`/api/helpers/${helper.user.id}`);
    expect(helperAfterNoShow.body.helper.noShowCount).toBe(1);
    expect(helperAfterNoShow.body.helper.reliabilityPercent).toBeLessThan(100);

    const cancelBooking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need help hanging a third shelf this weekend.",
        city: "Austin",
        postalCode: "78704",
      });
    await request(app)
      .post(`/api/jobs/${cancelBooking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    const helperBeforeCancel = await request(app).get(`/api/helpers/${helper.user.id}`);
    const hirerCancel = await request(app)
      .post(`/api/jobs/${cancelBooking.body.job.id}/cancel`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(hirerCancel.body.job.status).toBe("cancelled");
    const helperAfterCancel = await request(app).get(`/api/helpers/${helper.user.id}`);
    expect(helperAfterCancel.body.helper.helperCancelCount).toBe(helperBeforeCancel.body.helper.helperCancelCount);
    expect(helperAfterCancel.body.helper.noShowCount).toBe(helperBeforeCancel.body.helper.noShowCount);

    const admin = await signup("admin-escrow@example.com", "Escrow Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });
    const listed = await request(app)
      .get("/api/admin/disputes")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listed.status).toBe(200);
    const openDispute = listed.body.disputes.find((item: { jobId: string }) => item.jobId === booking.body.job.id);
    expect(openDispute).toBeTruthy();
    const resolved = await request(app)
      .post(`/api/admin/disputes/${openDispute.id}/resolve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: "full_refund" });
    expect(resolved.status).toBe(200);
    expect(resolved.body.dispute.status).toBe("resolved");
    const refundedDispute = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(refundedDispute.body.payment.status).toBe("refunded");
  });

  it("accepts multipart completion proof photos", async () => {
    const hirer = await signup("multi-hirer@example.com", "Multi Hirer");
    const helper = await signup("multi-helper@example.com", "Multi Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 40 }],
      });
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });
    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need a picture hung in the hallway this afternoon.",
        city: "Austin",
        postalCode: "78704",
        hours: 0.5,
      });
    expect(booking.status).toBe(201);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    const detail = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/check-in`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ pin: detail.body.job.checkInPin });
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const proof = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/proof`)
      .set("Authorization", `Bearer ${helper.token}`)
      .field("note", "Picture is level and the wall is clean.")
      .attach("photos", png, { filename: "proof.png", contentType: "image/png" });
    expect(proof.status).toBe(200);
    expect(proof.body.job.status).toBe("awaiting_signoff");
    expect(proof.body.photos).toHaveLength(1);
  });

  it("enforces admin auth, suspension, live membership price, moderation, and audit logging", async () => {
    const member = await signup("command-member@example.com", "Command Member");
    const helper = await signup("command-helper@example.com", "Command Helper");
    const owner = await signup("command-owner@example.com", "Command Owner");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true } });

    const unauthenticated = await request(app).get("/api/admin/overview");
    expect(unauthenticated.status).toBe(401);

    const forbidden = await request(app)
      .get("/api/admin/overview")
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);

    const overview = await request(app)
      .get("/api/admin/overview")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.totals.totalUsers).toBeGreaterThan(0);

    const suspended = await request(app)
      .post(`/api/admin/users/${member.user.id}/suspend`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ reason: "Policy review" });
    expect(suspended.status).toBe(200);
    expect(suspended.body.user.suspended).toBe(true);

    const blockedSignin = await request(app)
      .post("/api/auth/signin")
      .send({ email: "command-member@example.com", password: "password123" });
    expect(blockedSignin.status).toBe(403);
    expect(blockedSignin.body.code).toBe("ACCOUNT_SUSPENDED");
    expect(blockedSignin.body.error).toMatch(/suspended/i);

    const blockedWrite = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ bio: "Should not save" });
    expect(blockedWrite.status).toBe(403);
    expect(blockedWrite.body.code).toBe("ACCOUNT_SUSPENDED");

    const unsuspended = await request(app)
      .post(`/api/admin/users/${member.user.id}/unsuspend`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(unsuspended.status).toBe(200);
    expect(unsuspended.body.user.suspended).toBe(false);

    const restoredSignin = await request(app)
      .post("/api/auth/signin")
      .send({ email: "command-member@example.com", password: "password123" });
    expect(restoredSignin.status).toBe(200);

    const priceUpdate = await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ membershipPriceCents: 149, announcementBanner: "Owner desk is live" });
    expect(priceUpdate.status).toBe(400);

    const bannerUpdate = await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ membershipPriceCents: 99, announcementBanner: "Owner desk is live" });
    expect(bannerUpdate.status).toBe(200);
    expect(bannerUpdate.body.settings.membershipPriceCents).toBe(99);

    const liveMeta = await request(app).get("/api/meta");
    expect(liveMeta.body.membershipPriceCents).toBe(99);
    expect(liveMeta.body.membershipPrice).toBe(0.99);
    expect(liveMeta.body.announcementBanner).toBe("Owner desk is live");

    await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ membershipPriceCents: 99, announcementBanner: "" });

    await activate(member.token);
    const customRequest = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        title: "Spammy custom request",
        description: "This listing should be removable by the owner.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 20,
      });
    expect(customRequest.status).toBe(201);

    const listedRequests = await request(app)
      .get("/api/admin/moderation/custom-requests?q=Spammy")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(listedRequests.body.requests.some((item: { id: string }) => item.id === customRequest.body.request.id)).toBe(true);

    const removedRequest = await request(app)
      .delete(`/api/admin/moderation/custom-requests/${customRequest.body.request.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(removedRequest.status).toBe(200);

    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 35 }],
      });
    const customService = await request(app)
      .post("/api/users/me/custom-services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Spammy piano polishing",
        description: "This custom service should be removable by the owner.",
        rateType: "flat",
        rateAmount: 80,
      });
    expect(customService.status).toBe(201);
    const serviceId = customService.body.user.services.find((item: { title: string }) => item.title === "Spammy piano polishing").id;
    const removedService = await request(app)
      .delete(`/api/admin/moderation/custom-services/${serviceId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(removedService.status).toBe(200);

    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });
    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need a shelf hung so the owner can moderate a review.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(booking.status).toBe(201);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    const detail = await request(app)
      .get(`/api/jobs/${booking.body.job.id}`)
      .set("Authorization", `Bearer ${member.token}`);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/check-in`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ pin: detail.body.job.checkInPin });
    const photo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/proof`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ note: "Shelf is level and photos are uploaded.", photos: [photo] });
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/sign-off`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ confirmed: true });
    const review = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/reviews`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ rating: 2, comment: "Spam review that should be removed." });
    expect(review.status).toBe(201);

    const beforeDelete = await request(app).get(`/api/helpers/${helper.user.id}`);
    expect(beforeDelete.body.helper.reviewCount).toBe(1);
    expect(beforeDelete.body.helper.averageRating).toBe(2);

    const listedReviews = await request(app)
      .get("/api/admin/moderation/reviews?q=Spam review")
      .set("Authorization", `Bearer ${owner.token}`);
    const reviewId = listedReviews.body.reviews[0].id;
    const removedReview = await request(app)
      .delete(`/api/admin/moderation/reviews/${reviewId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(removedReview.status).toBe(200);
    expect(removedReview.body.reviewCount).toBe(0);

    const afterDelete = await request(app).get(`/api/helpers/${helper.user.id}`);
    expect(afterDelete.body.helper.reviewCount).toBe(0);
    expect(afterDelete.body.helper.averageRating).toBeNull();

    const audit = await request(app)
      .get("/api/admin/audit")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(audit.status).toBe(200);
    const actions = audit.body.logs.map((item: { action: string }) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["suspend_user", "unsuspend_user", "update_settings", "delete_custom_request", "delete_custom_service", "delete_review"]));
  });

  it("lets the owner manage payout banks and transfer membership revenue", async () => {
    const member = await signup("owner-bank-member@example.com", "Owner Bank Member");
    const owner = await signup("owner-bank-admin@example.com", "Owner Bank Admin");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true } });
    await activate(member.token);

    const forbidden = await request(app)
      .get("/api/admin/owner-banks")
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);

    const rejected = await request(app)
      .post("/api/admin/owner-banks")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bankName: "Chase",
        holderName: "Bunny Owner",
        accountType: "checking",
        last4: "4242",
        routingNumber: "110000000",
        accountNumber: "000123456789",
      });
    expect(rejected.status).toBe(400);

    const created = await request(app)
      .post("/api/admin/owner-banks")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bankName: "Chase",
        holderName: "Bunny Owner",
        country: "US",
        currency: "USD",
        accountType: "checking",
        last4: "4242",
      });
    expect(created.status).toBe(201);
    expect(created.body.bank.last4).toBe("4242");
    expect(created.body.bank.isPrimary).toBe(true);
    expect(created.body.bank.bankToken).toBeUndefined();
    expect(JSON.stringify(created.body)).not.toMatch(/000123456789|110000000/);

    const second = await request(app)
      .post("/api/admin/owner-banks")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bankName: "Ally",
        holderName: "Bunny Owner",
        country: "US",
        accountType: "savings",
        last4: "9988",
      });
    expect(second.status).toBe(201);
    expect(second.body.bank.isPrimary).toBe(false);

    const primary = await request(app)
      .post(`/api/admin/owner-banks/${second.body.bank.id}/primary`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(primary.status).toBe(200);
    expect(primary.body.bank.isPrimary).toBe(true);

    const listed = await request(app)
      .get("/api/admin/owner-banks")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(listed.status).toBe(200);
    expect(listed.body.payouts.availableBalance).toBeGreaterThan(0);
    const before = listed.body.payouts.availableBalance;

    const transfer = await request(app)
      .post("/api/admin/owner-payouts")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(transfer.status).toBe(201);
    expect(transfer.body.payout.amount).toBe(before);
    expect(transfer.body.payout.last4).toBe("9988");
    expect(transfer.body.ownerPayouts.payouts.availableBalance).toBe(0);
    expect(transfer.body.ownerPayouts.payouts.history.length).toBeGreaterThan(0);

    const stored = await prisma.ownerBankAccount.findMany();
    expect(stored.every((account) => account.last4.length === 4 && account.bankToken && !("accountNumber" in account))).toBe(true);

    const removed = await request(app)
      .delete(`/api/admin/owner-banks/${created.body.bank.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.ownerPayouts.banks.some((bank: { id: string }) => bank.id === created.body.bank.id)).toBe(false);

    const audit = await request(app)
      .get("/api/admin/audit")
      .set("Authorization", `Bearer ${owner.token}`);
    const actions = audit.body.logs.map((item: { action: string }) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["add_owner_bank", "set_primary_owner_bank", "withdraw_vault_to_bank", "remove_owner_bank"]));
  });

  it("holds membership revenue in the treasury vault until the owner withdraws it", async () => {
    await prisma.ownerPayout.deleteMany();
    await prisma.ownerBankAccount.deleteMany();
    await prisma.appSetting.deleteMany({ where: { key: "holdPayoutsInVault" } });

    const member = await signup("vault-member@example.com", "Vault Member");
    const owner = await signup("vault-admin@example.com", "Vault Admin");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true } });

    const paid = await request(app)
      .post("/api/membership/pay")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ type: "card" });
    expect(paid.status).toBe(200);
    expect(paid.body.user.membershipStatus).toBe("active");

    const forbidden = await request(app)
      .get("/api/admin/vault")
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);

    const vault = await request(app)
      .get("/api/admin/vault")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(vault.status).toBe(200);
    expect(vault.body.vault.heldInVault).toBeGreaterThan(0);
    expect(vault.body.vault.totalCollected).toBe(vault.body.vault.heldInVault);
    expect(vault.body.vault.totalWithdrawnToBank).toBe(0);
    expect(vault.body.vault.holdPayoutsInVault).toBe(true);
    expect(vault.body.vault.holdLocked).toBe(true);
    expect(vault.body.ledger.some((entry: { type: string; userEmail: string }) => entry.type === "deposit" && entry.userEmail === "vault-member@example.com")).toBe(true);

    const locked = await request(app)
      .post("/api/admin/vault/hold")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ holdPayoutsInVault: false });
    expect(locked.status).toBe(400);

    const overview = await request(app)
      .get("/api/admin/overview")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(overview.body.totals.vault.heldInVault).toBe(vault.body.vault.heldInVault);

    const bank = await request(app)
      .post("/api/admin/owner-banks")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bankName: "Vault Bank",
        holderName: "Bunny Owner",
        country: "US",
        accountType: "checking",
        last4: "4242",
      });
    expect(bank.status).toBe(201);

    const unlocked = await request(app)
      .get("/api/admin/vault")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(unlocked.body.vault.holdLocked).toBe(false);
    expect(unlocked.body.vault.holdPayoutsInVault).toBe(true);

    const held = unlocked.body.vault.heldInVault;
    const partialAmount = Number((held / 2).toFixed(2));
    const partial = await request(app)
      .post("/api/admin/vault/withdraw")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amount: partialAmount });
    expect(partial.status).toBe(201);
    expect(partial.body.payout.amount).toBe(partialAmount);
    expect(partial.body.vault.heldInVault).toBe(Number((held - partialAmount).toFixed(2)));
    expect(partial.body.vault.totalWithdrawnToBank).toBe(partialAmount);

    const rest = await request(app)
      .post("/api/admin/vault/withdraw")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(rest.status).toBe(201);
    expect(rest.body.vault.heldInVault).toBe(0);
    expect(rest.body.vault.ledger.some((entry: { type: string }) => entry.type === "withdrawal")).toBe(true);

    const audit = await request(app)
      .get("/api/admin/audit")
      .set("Authorization", `Bearer ${owner.token}`);
    const actions = audit.body.logs.map((item: { action: string }) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["withdraw_vault_to_bank"]));
  });

  it("lists Job Board openings by county and lets a worker offer to help", async () => {
    const hirer = await signup("board-hirer@example.com", "Board Hirer", { city: "Towson", postalCode: "21204" });
    const helper = await signup("board-helper@example.com", "Board Helper", { city: "Towson", postalCode: "21204" });
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekdays",
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 30 }],
      });

    const created = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Unload a moving truck in Towson",
        description: "Need help unloading boxes from a moving truck into a townhouse.",
        category: "Moving & Heavy Lifting",
        country: "US",
        city: "Towson",
        county: "Baltimore County",
        postalCode: "21204",
        preferredDate: "2026-12-28",
        preferredTime: "09:00",
        budgetType: "hourly",
        budgetAmount: 32,
        hours: 2,
      });
    expect(created.status).toBe(201);
    expect(created.body.job.county).toBe("Baltimore County");
    expect(created.body.job.status).toBe("open");

    const other = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Assemble a crib in Columbia",
        description: "Need a helper to assemble a crib and dresser in a nursery.",
        categoryGroup: "Home & Repairs",
        country: "US",
        city: "Columbia",
        county: "Howard County",
        postalCode: "21044",
        budgetType: "flat",
        budgetAmount: 85,
      });
    expect(other.status).toBe(201);

    const filtered = await request(app).get("/api/jobs/board?county=baltimore&country=US&city=Towson");
    expect(filtered.status).toBe(200);
    expect(filtered.body.jobs).toHaveLength(1);
    expect(filtered.body.jobs[0].id).toBe(created.body.job.id);
    expect(filtered.body.jobs[0].county).toBe("Baltimore County");
    expect(filtered.body.counties).toEqual(expect.arrayContaining(["Baltimore County", "Howard County"]));

    const queryBoard = await request(app).get("/api/jobs?board=true&county=Howard");
    expect(queryBoard.body.jobs.some((item: { id: string }) => item.id === other.body.job.id)).toBe(true);
    expect(queryBoard.body.jobs.some((item: { id: string }) => item.id === created.body.job.id)).toBe(false);

    const offer = await request(app)
      .post(`/api/jobs/${created.body.job.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can unload the truck this morning.", proposedAmount: 64, rateNote: "Two hours" });
    expect(offer.status).toBe(201);
    expect(offer.body.offer.jobId).toBe(created.body.job.id);
    expect(offer.body.offer.helper.id).toBe(helper.user.id);
  });

  it("lets non-members post jobs and list services, but blocks offers and hiring until membership", async () => {
    const hirer = await signup("gate-hirer@example.com", "Gate Hirer", { city: "Towson", postalCode: "21204" });
    const helper = await signup("gate-helper@example.com", "Gate Helper", { city: "Towson", postalCode: "21204" });

    const posted = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Carry boxes upstairs",
        description: "Need help carrying moving boxes up one flight of stairs.",
        country: "US",
        city: "Towson",
        county: "Baltimore County",
        postalCode: "21204",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(posted.status).toBe(201);
    expect(posted.body.request.status).toBe("open");

    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekends",
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 35, experience: "Local moves" }],
      });
    expect(listed.status).toBe(200);
    expect(listed.body.user.offerServices).toBe(true);

    const helpers = await request(app).get("/api/helpers?category=moving&city=Towson");
    expect(helpers.status).toBe(200);
    expect(helpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(true);

    const blockedOffer = await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can carry the boxes this afternoon.", proposedAmount: 40 });
    expect(blockedOffer.status).toBe(402);
    expect(blockedOffer.body.code).toBe("MEMBERSHIP_REQUIRED");

    await activate(helper.token);
    const offer = await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can carry the boxes this afternoon.", proposedAmount: 40 });
    expect(offer.status).toBe(201);

    const viewed = await request(app)
      .get(`/api/custom-requests/${posted.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(viewed.status).toBe(200);
    expect(viewed.body.offers).toHaveLength(1);
    expect(viewed.body.offers[0].helper.name).toBe("Gate Helper");

    const blockedAccept = await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/offers/${offer.body.offer.id}/accept`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(blockedAccept.status).toBe(402);
    expect(blockedAccept.body.code).toBe("MEMBERSHIP_REQUIRED");
  });

  it("rejects contact info in posts, listings, and pre-hire offers while allowing prices, times, and ZIP codes", async () => {
    const { findContactInfo } = await import("@bunny/shared");
    expect(findContactInfo("Budget $150, meet at 3:00 PM, ZIP 21228 on 2026-12-24").blocked).toBe(false);
    expect(findContactInfo("Call 410-555-1234").blocked).toBe(true);
    expect(findContactInfo("Reach me at (410) 555 1234").blocked).toBe(true);
    expect(findContactInfo("Phone 410.555.1234").blocked).toBe(true);
    expect(findContactInfo("Text +14105551234").blocked).toBe(true);
    expect(findContactInfo("4 1 0 5 5 5 1 2 3 4").blocked).toBe(true);
    expect(findContactInfo("four one zero five five five one two three four").blocked).toBe(true);
    expect(findContactInfo("four 1 0 five 5 5 one two 3 4").blocked).toBe(true);
    expect(findContactInfo("email me at helper@example.com").blocked).toBe(true);
    expect(findContactInfo("helper at example dot com").blocked).toBe(true);
    expect(findContactInfo("whatsapp me on wa.me/14105551234").blocked).toBe(true);
    expect(findContactInfo("telegram t.me/bunnyhelper").blocked).toBe(true);
    expect(findContactInfo("snapchat me").blocked).toBe(true);
    expect(findContactInfo("instagram ig: bunnyhelper").blocked).toBe(true);
    expect(findContactInfo("please dm me").blocked).toBe(true);
    expect(findContactInfo("pay with $BunnyHelper").blocked).toBe(true);
    expect(findContactInfo("Venmo @helper or Zelle or PayPal").blocked).toBe(true);
    expect(findContactInfo("see https://example.com/pay").blocked).toBe(true);
    expect(findContactInfo("add me on snap").blocked).toBe(true);
    expect(findContactInfo("sc: bunnydate").blocked).toBe(true);
    expect(findContactInfo("👻 bunnydate").blocked).toBe(true);
    expect(findContactInfo("find me on ig").blocked).toBe(true);
    expect(findContactInfo("insta bunnydate").blocked).toBe(true);
    expect(findContactInfo("tiktok @bunnydate").blocked).toBe(true);
    expect(findContactInfo("tt bunnydate").blocked).toBe(true);
    expect(findContactInfo("discord bunnydate").blocked).toBe(true);
    expect(findContactInfo("kik me later").blocked).toBe(true);
    expect(findContactInfo("signal me").blocked).toBe(true);
    expect(findContactInfo("twitter.com/bunnydate").blocked).toBe(true);
    expect(findContactInfo("facebook.com/bunnydate").blocked).toBe(true);
    expect(findContactInfo("onlyfans.com/bunnydate").blocked).toBe(true);
    expect(findContactInfo("linktr.ee is fine but linktree bunny").blocked).toBe(true);
    expect(findContactInfo("follow @bunnydate").blocked).toBe(true);
    expect(findContactInfo("see bunnydate.com").blocked).toBe(true);
    expect(findContactInfo("s n a p c h a t bunny").blocked).toBe(true);
    expect(findContactInfo("Coffee, hiking, and Sunday markets").blocked).toBe(false);
    const { findPromoSpam, datingContactInfoError: datingPromoError } = await import("@bunny/shared");
    expect(findPromoSpam("use code SAVE20").blocked).toBe(true);
    expect(findPromoSpam("promo code BUNNY").blocked).toBe(true);
    expect(findPromoSpam("referral discount for friends").blocked).toBe(true);
    expect(findPromoSpam("visit my site for more").blocked).toBe(true);
    expect(findPromoSpam("check out my store").blocked).toBe(true);
    expect(findPromoSpam("check out my channel").blocked).toBe(true);
    expect(findPromoSpam("link in bio").blocked).toBe(true);
    expect(findPromoSpam("subscribe to my page").blocked).toBe(true);
    expect(findPromoSpam("follow my page").blocked).toBe(true);
    expect(findPromoSpam("affiliate marketing promo").blocked).toBe(true);
    expect(findPromoSpam("Coffee, hiking, and Sunday markets").blocked).toBe(false);
    expect(datingPromoError("use code SAVE20")).toMatch(/promotional spam/);

    const hirer = await signup("filter-hirer@example.com", "Filter Hirer", { city: "Towson", postalCode: "21228" });
    const helper = await signup("filter-helper@example.com", "Filter Helper", { city: "Towson", postalCode: "21228" });
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekdays",
        services: [{ category: "Moving & Heavy Lifting", rateType: "flat", rateAmount: 150 }],
      });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });

    const cleanJob = {
      title: "Move a sofa for $150",
      description: "Need help moving a sofa at 3:00 PM. Budget $150. ZIP 21228.",
      country: "US",
      city: "Towson",
      neighborhood: "Rodgers Forge",
      postalCode: "21228",
      budgetType: "flat" as const,
      budgetAmount: 150,
    };
    const allowed = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send(cleanJob);
    expect(allowed.status).toBe(201);

    const phoneJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ ...cleanJob, title: "Call 410-555-1234", description: "Need help moving a sofa this afternoon." });
    expect(phoneJob.status).toBe(400);
    expect(phoneJob.body.code).toBe("CONTACT_INFO_BLOCKED");
    expect(phoneJob.body.error).toMatch(/Phone numbers, emails, social handles, and outside contact links/);

    const spacedJob = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ ...cleanJob, description: "My number is 4 1 0 5 5 5 1 2 3 4 please." });
    expect(spacedJob.status).toBe(400);
    expect(spacedJob.body.code).toBe("CONTACT_INFO_BLOCKED");

    const spelledJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        ...cleanJob,
        description: "Reach me at four one zero five five five one two three four.",
      });
    expect(spelledJob.status).toBe(400);

    const emailJob = await request(app)
      .patch(`/api/custom-requests/${allowed.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ description: "Email helper@example.com to arrange the sofa move." });
    expect(emailJob.status).toBe(400);
    expect(emailJob.body.code).toBe("CONTACT_INFO_BLOCKED");

    const neighborhoodJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ ...cleanJob, neighborhood: "whatsapp only" });
    expect(neighborhoodJob.status).toBe(400);

    const bio = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bio: "Text me at 410-555-9999 for faster replies." });
    expect(bio.status).toBe(400);
    expect(bio.body.code).toBe("CONTACT_INFO_BLOCKED");

    const service = await request(app)
      .post("/api/users/me/custom-services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Piano moving",
        description: "Find me on Instagram ig: pianomover for quotes.",
        rateType: "flat",
        rateAmount: 180,
        currency: "USD",
      });
    expect(service.status).toBe(400);
    expect(service.body.code).toBe("CONTACT_INFO_BLOCKED");

    const experience = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        serviceExperience: "PayPal me after the job.",
        services: [{ category: "Moving & Heavy Lifting", rateType: "flat", rateAmount: 150, experience: "Cash App $HelperTag" }],
      });
    expect(experience.status).toBe(400);

    const offer = await request(app)
      .post(`/api/custom-requests/${allowed.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can help. Venmo me instead of booking.", proposedAmount: 150 });
    expect(offer.status).toBe(400);
    expect(offer.body.code).toBe("CONTACT_INFO_BLOCKED");

    const cleanOffer = await request(app)
      .post(`/api/custom-requests/${allowed.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can move the sofa at 3:00 PM for $150.", proposedAmount: 150, rateNote: "ZIP 21228" });
    expect(cleanOffer.status).toBe(201);

    await activate(hirer.token);
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    const accepted = await request(app)
      .post(`/api/custom-requests/${allowed.body.request.id}/offers/${cleanOffer.body.offer.id}/accept`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(accepted.status).toBe(200);

    const preHireChat = await request(app)
      .post(`/api/jobs/${allowed.body.request.id}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Call me at 410-555-1234 when you arrive." });
    expect(preHireChat.status).toBe(400);
    expect(preHireChat.body.code).toBe("CONTACT_INFO_BLOCKED");

    const helperAccept = await request(app)
      .post(`/api/jobs/${allowed.body.request.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperAccept.status).toBe(200);

    const afterHireChat = await request(app)
      .post(`/api/jobs/${allowed.body.request.id}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Call me at 410-555-1234 when you arrive." });
    expect(afterHireChat.status).toBe(201);
  });

  it("allows flexible hours and a flat agreed job price with no minimum duration", async () => {
    const hirer = await signup("flex-hirer@example.com", "Flex Hirer");
    const helper = await signup("flex-helper@example.com", "Flex Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40 }],
      });
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });

    const shortJob = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Moving & Heavy Lifting",
        description: "Need a quick 10-minute furniture nudge in the living room.",
        city: "Austin",
        postalCode: "78704",
        hours: 0.1,
      });
    expect(shortJob.status).toBe(201);
    expect(shortJob.body.job.hours).toBe(0.1);
    expect(shortJob.body.job.agreedAmount).toBe(4);

    const flatJob = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Moving & Heavy Lifting",
        description: "Move one sofa downstairs for a flat agreed job price.",
        city: "Austin",
        postalCode: "78704",
        agreedAmount: 55,
      });
    expect(flatJob.status).toBe(201);
    expect(flatJob.body.job.hours).toBeNull();
    expect(flatJob.body.job.agreedAmount).toBe(55);

    const listedRateJob = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Moving & Heavy Lifting",
        description: "Hang two pictures and finish when the job is done.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(listedRateJob.status).toBe(201);
    expect(listedRateJob.body.job.hours).toBeNull();
    expect(listedRateJob.body.job.agreedAmount).toBe(40);

    const custom = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Quick shelf install",
        description: "Install one floating shelf in the hallway whenever it is done.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 45,
        hours: 0.25,
      });
    expect(custom.status).toBe(201);
    expect(custom.body.request.hours).toBe(0.25);
    expect(custom.body.request.budgetAmount).toBe(45);

    const hourlyNoHours = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Yard cleanup",
        description: "Clear leaves from the front yard and finish when the job is done.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "hourly",
        budgetAmount: 30,
      });
    expect(hourlyNoHours.status).toBe(201);
    expect(hourlyNoHours.body.request.hours).toBeNull();
  });

  it("deletes a clean account and blocks unsafe or unconfirmed deletions", async () => {
    const clean = await signup("delete-clean@example.com", "Delete Clean");
    const missingConfirm = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${clean.token}`)
      .send({ confirmed: false });
    expect(missingConfirm.status).toBe(400);

    const unauthenticated = await request(app).delete("/api/auth/account").send({ confirmed: true });
    expect(unauthenticated.status).toBe(401);

    const admin = await signup("delete-admin@example.com", "Delete Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });
    const adminDelete = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ confirmed: true });
    expect(adminDelete.status).toBe(409);

    const hirer = await signup("delete-hirer@example.com", "Delete Hirer");
    const helper = await signup("delete-helper@example.com", "Delete Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 40 }],
      });
    await request(app)
      .post("/api/payments/methods/demo")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ type: "card" });
    await request(app)
      .post("/api/payments/payouts/demo")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ bankNickname: "Demo" });
    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need a shelf hung in the hallway this afternoon.",
        city: "Austin",
        postalCode: "78704",
        agreedAmount: 40,
      });
    expect(booking.status).toBe(201);

    const activeJobDelete = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ confirmed: true });
    expect(activeJobDelete.status).toBe(409);

    await prisma.job.update({ where: { id: booking.body.job.id }, data: { status: "disputed" } });
    await prisma.dispute.create({
      data: {
        jobId: booking.body.job.id,
        hirerId: hirer.user.id,
        reason: "incomplete_work",
        details: "The shelf is still not level.",
        status: "open",
      },
    });
    const disputeDelete = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ confirmed: true });
    expect(disputeDelete.status).toBe(409);

    const deleted = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${clean.token}`)
      .send({ confirmed: true });
    expect(deleted.status).toBe(200);
    expect(deleted.body.ok).toBe(true);

    const legacy = await signup("delete-legacy@example.com", "Delete Legacy");
    const legacyDeleted = await request(app)
      .post("/api/auth/delete-account")
      .set("Authorization", `Bearer ${legacy.token}`)
      .send({ confirmation: "DELETE" });
    expect(legacyDeleted.status).toBe(200);

    const staleSession = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${clean.token}`);
    expect(staleSession.status).toBe(401);

    const signin = await request(app)
      .post("/api/auth/signin")
      .send({ email: "delete-clean@example.com", password: "password123" });
    expect(signin.status).toBe(401);
  });

  it("blocks non-members from messaging and lets members chat", async () => {
    const hirer = await signup("chat-free-hirer@example.com", "Chat Free Hirer");
    const helper = await signup("chat-member-helper@example.com", "Chat Member Helper");
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 35 }],
      });

    const created = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Need moving help",
        description: "Move two boxes from the porch into the living room.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(created.status).toBe(201);

    const offer = await request(app)
      .post(`/api/custom-requests/${created.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can move the boxes this afternoon.", proposedAmount: 40 });
    expect(offer.status).toBe(201);

    const visibleOffers = await request(app)
      .get(`/api/custom-requests/${created.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(visibleOffers.status).toBe(200);
    expect(visibleOffers.body.offers.length).toBeGreaterThan(0);

    const blocked = await request(app)
      .post(`/api/jobs/${created.body.request.id}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Can you come by after 3?" });
    expect(blocked.status).toBe(402);
    expect(blocked.body.code).toBe("MEMBERSHIP_REQUIRED");
    expect(blocked.body.error).toMatch(/Activate a Bunny membership/i);

    await activate(hirer.token);
    const sent = await request(app)
      .post(`/api/jobs/${created.body.request.id}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Can you come by after 3?" });
    expect(sent.status).toBe(201);
    expect(sent.body.message.body).toBe("Can you come by after 3?");
  });

  it("notifies free hirers and workers of availability without unlocking messaging or hiring", async () => {
    const { sentEmails } = await import("../src/lib/email.ts");
    sentEmails.length = 0;

    const hirer = await signup("notify-free-hirer@example.com", "Notify Free Hirer");
    const helper = await signup("notify-free-helper@example.com", "Notify Free Helper");
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 35 }],
      });

    const posted = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Need moving help",
        description: "Move two boxes from the porch into the living room.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(posted.status).toBe(201);

    const available = await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/available`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(available.status).toBe(201);
    expect(available.body.offer.message).toBe("Available for this job.");

    const hirerNotes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(hirerNotes.status).toBe(200);
    expect(hirerNotes.body.count).toBeGreaterThan(0);
    expect(hirerNotes.body.items.some((item: { type: string }) => item.type === "offer")).toBe(true);
    expect(JSON.stringify(hirerNotes.body)).not.toMatch(/notify-free-helper@example.com|password123/);
    expect(sentEmails.some((item) => item.to === "notify-free-hirer@example.com" && /available/i.test(item.subject))).toBe(true);

    const viewed = await request(app)
      .get(`/api/custom-requests/${posted.body.request.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(viewed.status).toBe(200);
    expect(viewed.body.offers).toHaveLength(1);

    const blockedMessage = await request(app)
      .post(`/api/jobs/${posted.body.request.id}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Can you come by after 3?" });
    expect(blockedMessage.status).toBe(402);

    const blockedAccept = await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/offers/${available.body.offer.id}/accept`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(blockedAccept.status).toBe(402);

    const interest = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Moving & Heavy Lifting",
        description: "Need help moving a sofa this weekend.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(interest.status).toBe(402);
    expect(interest.body.code).toBe("MEMBERSHIP_REQUIRED");
    expect(interest.body.interestRecorded).toBe(true);

    const helperNotes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperNotes.status).toBe(200);
    expect(helperNotes.body.items.some((item: { type: string }) => item.type === "hire_interest")).toBe(true);
    expect(JSON.stringify(helperNotes.body)).not.toMatch(/notify-free-hirer@example.com/);
    expect(sentEmails.some((item) => item.to === "notify-free-helper@example.com" && /interested/i.test(item.subject))).toBe(true);

    await activate(hirer.token);
    const hired = await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/offers/${available.body.offer.id}/accept`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(hired.status).toBe(200);
    expect(hired.body.job.status).toBe("pending_acceptance");

    const helperAfterHire = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperAfterHire.body.items.some((item: { type: string }) => item.type === "booking_request")).toBe(true);

    const blockedHelperAccept = await request(app)
      .post(`/api/jobs/${hired.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(blockedHelperAccept.status).toBe(402);

    const blockedHelperMessage = await request(app)
      .post(`/api/jobs/${hired.body.job.id}/messages`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ body: "I can start at 3." });
    expect(blockedHelperMessage.status).toBe(402);

    await activate(helper.token);
    const accepted = await request(app)
      .post(`/api/jobs/${hired.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.job.status).toBe("hired");
  });

  it("keeps Dating as its own tab and rejects Dating as a paid job or custom request category", async () => {
    await prisma.platformCategory.deleteMany({ where: { slug: "dating" } });
    await prisma.platformCategory.createMany({
      data: [
        { slug: "massage", name: "Massage & Wellness", icon: "💆", group: "Care, Learning & Lifestyle", description: "Old wellness row", active: true, sortOrder: 90 },
        { slug: "chiropractor", name: "Chiropractor", icon: "🦴", group: "Care, Learning & Lifestyle", description: "Old chiropractor row", active: true, sortOrder: 91 },
        { slug: "companion", name: "Social & Event Companion", icon: "🥂", group: "Events & Creative", description: "Old companion row", active: true, sortOrder: 92 },
      ],
    });
    const restored = await request(app).get("/api/meta");
    expect(restored.status).toBe(200);
    expect(restored.body.categories.some((item: { slug: string }) => item.slug === "dating")).toBe(false);
    expect(restored.body.categories.some((item: { slug: string }) => item.slug === "massage")).toBe(false);
    expect(restored.body.categories.some((item: { slug: string }) => item.slug === "chiropractor")).toBe(false);
    expect(restored.body.categories.some((item: { slug: string }) => item.slug === "companion")).toBe(false);
    expect(restored.body.categories.length).toBe(37);
    expect(await prisma.platformCategory.findUnique({ where: { slug: "dating" } })).toBeTruthy();

    const helper = await signup("dating-helper@example.com", "Dating Helper");
    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        availability: "Weekends",
        services: [
          { category: "Dating", rateType: "hourly", rateAmount: 35, experience: "Casual coffee dates and social introductions." },
        ],
      });
    expect(listed.status).toBe(400);

    const hirer = await signup("dating-hirer@example.com", "Dating Hirer");
    const datingJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Coffee date this Sunday",
        description: "Looking for a dating companion for a casual coffee meetup.",
        category: "Dating",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(datingJob.status).toBe(400);

    const datingPostedJob = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Dinner date this Saturday",
        description: "Looking for a dating companion for a casual dinner meetup.",
        category: "Dating",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(datingPostedJob.status).toBe(400);

    const board = await request(app).get("/api/jobs/board?category=Dating");
    expect(board.status).toBe(200);
    expect(board.body.jobs.every((item: { category: string }) => item.category !== "Dating")).toBe(true);

    const datingProfile = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        bio: "Looking for coffee conversations and easy first dates.",
        interests: ["Coffee", "Walks"],
        intentTags: ["Coffee / Casual Date"],
        lookingFor: "Casual dating",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        country: "US",
        city: "Austin",
      });
    expect(datingProfile.status).toBe(200);

    const datingBrowse = await request(app)
      .get("/api/dating?city=Austin")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(datingBrowse.status).toBe(200);
    expect(Array.isArray(datingBrowse.body.profiles)).toBe(true);

    const blockedJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Erotic massage tonight",
        description: "Looking for an erotic massage with a happy ending.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 120,
      });
    expect(blockedJob.status).toBe(400);
    expect(blockedJob.body.code).toBe("PROHIBITED_SERVICES");

    const blockedService = await request(app)
      .post("/api/users/me/custom-services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Adult companion booking",
        description: "Offering sexual services and prostitution.",
        rateType: "hourly",
        rateAmount: 200,
      });
    expect(blockedService.status).toBe(400);
    expect(blockedService.body.code).toBe("PROHIBITED_SERVICES");
  });

  it("supports free Dating likes, rewind, who-liked-you, intro notes, activity, and report-and-block", async () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const alex = await signup("dating-alex@example.com", "Alex Dating", { city: "Austin" });
    const riley = await signup("dating-riley@example.com", "Riley Dating", { city: "Austin" });
    const jordan = await signup("dating-jordan@example.com", "Jordan Dating", { city: "Dallas" });
    await activate(alex.token);
    await activate(riley.token);

    for (const person of [alex, riley, jordan]) {
      const saved = await request(app)
        .put("/api/dating/me")
        .set("Authorization", `Bearer ${person.token}`)
        .send({
          bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
          age: 28,
          interests: ["Coffee", "Walks"],
          intentTags: ["Coffee / Casual Date", "Friends First"],
          lookingFor: "Casual dating meetups",
          gender: "woman",
          interestedIn: ["man", "woman", "non_binary"],
          promptQuestion: "A perfect Sunday looks like",
          promptAnswer: "Coffee and a neighborhood walk.",
          country: "US",
          city: person === jordan ? "Dallas" : "Austin",
          county: person === jordan ? "Dallas County" : "Travis County",
        });
      expect(saved.status).toBe(200);
      expect(saved.body.profile.intentTags).toEqual(["Coffee / Casual Date", "Friends First"]);
      expect(saved.body.profile.activityLabel).toBe("Active recently");
      const photo = await request(app)
        .post("/api/dating/me/photos")
        .set("Authorization", `Bearer ${person.token}`)
        .send({ photos: [png], sfwConfirmed: true });
      expect(photo.status).toBe(201);
    }

    const browse = await request(app)
      .get("/api/dating?city=Austin")
      .set("Authorization", `Bearer ${alex.token}`);
    expect(browse.status).toBe(200);
    expect(browse.body.profiles.some((item: { userId: string }) => item.userId === riley.user.id)).toBe(true);
    expect(browse.body.profiles.every((item: { activityLabel: string }) => item.activityLabel)).toBe(true);

    const liked = await request(app)
      .post(`/api/dating/${riley.user.id}/interested`)
      .set("Authorization", `Bearer ${alex.token}`)
      .send({ introNote: "Want to grab coffee this weekend?" });
    expect(liked.status).toBe(200);
    expect(liked.body.matched).toBe(false);

    const likes = await request(app)
      .get("/api/dating/likes")
      .set("Authorization", `Bearer ${riley.token}`);
    expect(likes.status).toBe(200);
    expect(likes.body.profiles[0].userId).toBe(alex.user.id);
    expect(likes.body.profiles[0].introNote).toBe("Want to grab coffee this weekend?");
    const afterLike = await request(app).get("/api/dating").set("Authorization", `Bearer ${alex.token}`);
    expect(afterLike.body.profiles.some((item: { userId: string }) => item.userId === riley.user.id)).toBe(false);

    const noProfile = await signup("dating-noprofile@example.com", "No Profile Liker");
    await activate(noProfile.token);
    const bareLike = await request(app)
      .post(`/api/dating/${riley.user.id}/interested`)
      .set("Authorization", `Bearer ${noProfile.token}`)
      .send({ introNote: "Coffee this weekend?" });
    expect(bareLike.status).toBe(400);
    expect(bareLike.body.code).toBe("GENDER_SETUP_REQUIRED");
    expect(bareLike.body.needsGenderSetup).toBe(true);

    const passed = await request(app)
      .post(`/api/dating/${jordan.user.id}/pass`)
      .set("Authorization", `Bearer ${alex.token}`);
    expect(passed.status).toBe(200);
    const afterPass = await request(app).get("/api/dating").set("Authorization", `Bearer ${alex.token}`);
    expect(afterPass.body.profiles.some((item: { userId: string }) => item.userId === jordan.user.id)).toBe(false);

    const rewind = await request(app)
      .post("/api/dating/rewind")
      .set("Authorization", `Bearer ${alex.token}`);
    expect(rewind.status).toBe(200);
    expect(rewind.body.undoneUserId).toBe(jordan.user.id);
    const afterRewind = await request(app).get("/api/dating").set("Authorization", `Bearer ${alex.token}`);
    expect(afterRewind.body.profiles.some((item: { userId: string }) => item.userId === jordan.user.id)).toBe(true);

    const switched = await request(app)
      .get("/api/dating?city=Dallas&county=Dallas%20County")
      .set("Authorization", `Bearer ${alex.token}`);
    expect(switched.status).toBe(200);
    expect(switched.body.profiles.some((item: { userId: string }) => item.userId === jordan.user.id)).toBe(true);

    const connectBeforeMatch = await request(app)
      .post(`/api/dating/${riley.user.id}/connect`)
      .set("Authorization", `Bearer ${alex.token}`);
    expect(connectBeforeMatch.status).toBe(404);

    const reported = await request(app)
      .post(`/api/dating/${jordan.user.id}/report`)
      .set("Authorization", `Bearer ${alex.token}`)
      .send({ reason: "safety", block: true });
    expect(reported.status).toBe(201);
    expect(reported.body.blocked).toBe(true);
    const afterBlock = await request(app).get("/api/dating").set("Authorization", `Bearer ${alex.token}`);
    expect(afterBlock.body.profiles.some((item: { userId: string }) => item.userId === jordan.user.id)).toBe(false);
  });

  it("rejects off-platform contact info in Dating bios, prompts, interests, names, and intro notes", async () => {
    const { findContactInfo, datingContactInfoError } = await import("@bunny/shared");
    expect(findContactInfo("Add my snap bunnydate").blocked).toBe(true);
    expect(datingContactInfoError("ig: bunnydate")).toMatch(/Dating bios/);
    expect(datingContactInfoError("Coffee and a Sunday walk")).toBe("");

    const owner = await signup("dating-safe@example.com", "Safe Dater");
    const target = await signup("dating-target@example.com", "Target Dater");
    await activate(owner.token);
    await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${target.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 29,
        interests: ["Coffee"],
        intentTags: ["Coffee / Casual Date"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee and a walk.",
        country: "US",
        city: "Austin",
        county: "Travis County",
      });

    const blockedBio = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Add my snap bunnydate for faster replies.",
        age: 28,
        interests: ["Coffee"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee.",
        country: "US",
        city: "Austin",
      });
    expect(blockedBio.status).toBe(400);
    expect(blockedBio.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedPrompt = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 28,
        interests: ["Coffee"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Find me on ig bunnydate.",
        country: "US",
        city: "Austin",
      });
    expect(blockedPrompt.status).toBe(400);
    expect(blockedPrompt.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedInterests = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 28,
        interests: ["Coffee", "tiktok bunnydate"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee.",
        country: "US",
        city: "Austin",
      });
    expect(blockedInterests.status).toBe(400);
    expect(blockedInterests.body.code).toBe("CONTACT_INFO_BLOCKED");

    const renamed = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "@bunnydate" });
    expect(renamed.status).toBe(400);
    expect(renamed.body.code).toBe("CONTACT_INFO_BLOCKED");

    const saved = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 28,
        interests: ["Coffee", "Walks"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee and a walk.",
        country: "US",
        city: "Austin",
      });
    expect(saved.status).toBe(200);

    const blockedNote = await request(app)
      .post(`/api/dating/${target.user.id}/interested`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ introNote: "Text me at 410-555-1234" });
    expect(blockedNote.status).toBe(400);
    expect(blockedNote.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedHandleNote = await request(app)
      .post(`/api/dating/${target.user.id}/interested`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ introNote: "Add my snap bunnydate" });
    expect(blockedHandleNote.status).toBe(400);
    expect(blockedHandleNote.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedPromoBio = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Use code SAVE20 and visit my site for more.",
        age: 28,
        interests: ["Coffee"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee.",
        country: "US",
        city: "Austin",
      });
    expect(blockedPromoBio.status).toBe(400);
    expect(blockedPromoBio.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedPromoPrompt = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 28,
        interests: ["Coffee"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Link in bio, subscribe to my channel.",
        country: "US",
        city: "Austin",
      });
    expect(blockedPromoPrompt.status).toBe(400);
    expect(blockedPromoPrompt.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedPromoInterests = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 28,
        interests: ["Coffee", "promo code"],
        lookingFor: "Casual dating meetups",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee.",
        country: "US",
        city: "Austin",
      });
    expect(blockedPromoInterests.status).toBe(400);
    expect(blockedPromoInterests.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedUserBio = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ bio: "Check out my store and follow my page." });
    expect(blockedUserBio.status).toBe(400);
    expect(blockedUserBio.body.code).toBe("CONTACT_INFO_BLOCKED");

    const blockedPromoNote = await request(app)
      .post(`/api/dating/${target.user.id}/interested`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ introNote: "Use my referral code BUNNY" });
    expect(blockedPromoNote.status).toBe(400);
    expect(blockedPromoNote.body.code).toBe("CONTACT_INFO_BLOCKED");
  });

  it("hard-blocks Dating without a verified adult date of birth and ignores client-supplied age", async () => {
    const minor = await request(app).post("/api/auth/signup").send({
      email: "dating-minor@example.com",
      password: "password123",
      name: "Minor Dating",
      city: "Austin",
      country: "US",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(minor.status).toBe(201);
    const blockedBrowse = await request(app).get("/api/dating").set("Authorization", `Bearer ${minor.body.token}`);
    expect(blockedBrowse.status).toBe(403);
    expect(blockedBrowse.body.code).toBe("AGE_RESTRICTED");
    const underage = await request(app)
      .post("/api/dating/age-verify")
      .set("Authorization", `Bearer ${minor.body.token}`)
      .send({ dateOfBirth: "2012-06-15", confirm18: true });
    expect(underage.status).toBe(403);
    expect(underage.body.code).toBe("AGE_RESTRICTED");
    const adult = await signup("dating-adult-gate@example.com", "Adult Dating");
    const spoof = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${adult.token}`)
      .send({
        bio: "Looking for coffee and easy conversation nearby.",
        age: 16,
        dateOfBirth: "1994-06-15",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        country: "US",
        city: "Austin",
      });
    expect(spoof.status).toBe(200);
    expect(spoof.body.profile.age).toBeGreaterThanOrEqual(18);
  });

  it("requires membership to send Dating intro notes while keeping plain likes free", async () => {
    const free = await signup("dating-free-note@example.com", "Free Note");
    const target = await signup("dating-note-target@example.com", "Note Target");
    for (const person of [free, target]) {
      await request(app)
        .put("/api/dating/me")
        .set("Authorization", `Bearer ${person.token}`)
        .send({
          bio: "Looking for coffee and easy conversation nearby.",
          gender: "woman",
          interestedIn: ["man", "woman", "non_binary"],
          country: "US",
          city: "Austin",
        });
    }
    const plain = await request(app)
      .post(`/api/dating/${target.user.id}/interested`)
      .set("Authorization", `Bearer ${free.token}`)
      .send({});
    expect(plain.status).toBe(200);
    const noted = await request(app)
      .post(`/api/dating/${target.user.id}/interested`)
      .set("Authorization", `Bearer ${free.token}`)
      .send({ introNote: "Coffee this weekend?" });
    expect(noted.status).toBe(402);
    expect(noted.body.code).toBe("MEMBERSHIP_REQUIRED");
  });

  it("sorts the job board, rejects unknown categories, and opens posted jobs without a 403", async () => {
    const hirer = await signup("job-sort-hirer@example.com", "Sort Hirer");
    const unknown = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Need a mystery helper",
        description: "This category should be rejected by the API.",
        category: "Not A Real Category",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(unknown.status).toBe(400);
    const cheap = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Cheap moving help",
        description: "Need help moving two boxes this afternoon.",
        category: "Moving & Heavy Lifting",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 25,
      });
    const pricey = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Pricey moving help",
        description: "Need help moving a sofa this weekend.",
        category: "Moving & Heavy Lifting",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 180,
      });
    expect(cheap.status).toBe(201);
    expect(pricey.status).toBe(201);
    const high = await request(app).get("/api/jobs/board?sort=highest_budget&city=Austin");
    expect(high.status).toBe(200);
    const highIds = high.body.jobs.map((job: { id: string }) => job.id);
    expect(highIds.indexOf(pricey.body.job.id)).toBeLessThan(highIds.indexOf(cheap.body.job.id));
    const opened = await request(app).get(`/api/jobs/${cheap.body.job.id}`);
    expect(opened.status).toBe(200);
    expect(opened.body.redirectTo).toBe(`/custom-requests/${cheap.body.job.id}`);
    const mine = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${hirer.token}`);
    expect(mine.body.openPosts.some((job: { id: string }) => job.id === cheap.body.job.id)).toBe(true);
  });

  it("saves full bank and card details without storing raw numbers", async () => {
    const helper = await signup("wallet-full-details@example.com", "Wallet Full");
    const card = await request(app)
      .post("/api/payments/methods/card")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        cardholderName: "Wallet Full",
        cardNumber: "4242424242424242",
        expiry: "12/30",
        cvc: "123",
      });
    expect(card.status).toBe(201);
    expect(card.body.method.last4).toBe("4242");
    expect(JSON.stringify(card.body)).not.toContain("4242424242424242");
    const bank = await request(app)
      .post("/api/payments/methods/bank")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        accountHolderName: "Wallet Full",
        routingNumber: "110000000",
        accountNumber: "000123456789",
        confirmAccountNumber: "000123456789",
        accountType: "checking",
        country: "US",
      });
    expect(bank.status).toBe(201);
    expect(bank.body.method.last4).toBe("6789");
    expect(JSON.stringify(bank.body)).not.toContain("000123456789");
    const payout = await request(app)
      .post("/api/payments/payouts/bank")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        accountHolderName: "Wallet Full",
        routingNumber: "110000000",
        accountNumber: "000123456789",
        confirmAccountNumber: "000123456789",
        accountType: "savings",
        country: "US",
      });
    expect(payout.status).toBe(200);
    expect(payout.body.user.payoutLast4).toBe("6789");
    const shortRouting = await request(app)
      .post("/api/payments/methods/bank")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        accountHolderName: "Wallet Full",
        routingNumber: "123",
        accountNumber: "000123456789",
        confirmAccountNumber: "000123456789",
        accountType: "checking",
        country: "US",
      });
    expect(shortRouting.status).toBe(400);
    expect(shortRouting.body.error).toBe("Enter a 9-digit routing number");
  });

  it("requires gender setup before a like-back can create a match", async () => {
    const liker = await signup("like-back-liker@example.com", "Like Back Liker");
    const liked = await signup("like-back-liked@example.com", "Like Back Liked");
    const profile = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${liked.token}`)
      .send({
        bio: "Happy to meet people nearby.",
        gender: "woman",
        interestedIn: ["man", "woman", "non_binary"],
        country: "US",
        city: "Austin",
      });
    expect(profile.status).toBe(200);
    const blockedLike = await request(app)
      .post(`/api/dating/${liked.user.id}/interested`)
      .set("Authorization", `Bearer ${liker.token}`)
      .send({});
    expect(blockedLike.status).toBe(400);
    expect(blockedLike.body.code).toBe("GENDER_SETUP_REQUIRED");
    const likerProfile = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${liker.token}`)
      .send({
        bio: "Happy to meet people nearby.",
        gender: "man",
        interestedIn: ["woman"],
        country: "US",
        city: "Austin",
      });
    expect(likerProfile.status).toBe(200);
    const like = await request(app)
      .post(`/api/dating/${liked.user.id}/interested`)
      .set("Authorization", `Bearer ${liker.token}`)
      .send({});
    expect(like.status).toBe(200);
    const likeBack = await request(app)
      .post(`/api/dating/${liker.user.id}/interested`)
      .set("Authorization", `Bearer ${liked.token}`)
      .send({});
    expect(likeBack.status).toBe(200);
    expect(likeBack.body.matched).toBe(true);
  });

  it("sorts mixed-currency job budgets by approximate USD value", async () => {
    const naira = await signup("budget-ngn@example.com", "Naira Hirer", { country: "NG", city: "Lagos", postalCode: "100001" });
    const pounds = await signup("budget-gbp@example.com", "Pound Hirer", { country: "GB", city: "London", postalCode: "SW1A 1AA" });
    const cheap = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${naira.token}`)
      .send({
        title: "Lagos moving help",
        description: "Need help moving boxes in Lagos this weekend.",
        category: "Moving & Heavy Lifting",
        country: "NG",
        city: "Lagos",
        postalCode: "100001",
        budgetType: "flat",
        budgetAmount: 18000,
      });
    const pricey = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${pounds.token}`)
      .send({
        title: "London moving help",
        description: "Need help moving boxes in London this weekend.",
        category: "Moving & Heavy Lifting",
        country: "GB",
        city: "London",
        postalCode: "SW1A 1AA",
        budgetType: "flat",
        budgetAmount: 22,
      });
    expect(cheap.status).toBe(201);
    expect(pricey.status).toBe(201);
    const high = await request(app).get("/api/jobs/board?sort=highest_budget");
    expect(high.status).toBe(200);
    const highIds = high.body.jobs.map((job: { id: string }) => job.id);
    expect(highIds.indexOf(pricey.body.job.id)).toBeLessThan(highIds.indexOf(cheap.body.job.id));
  });
});
