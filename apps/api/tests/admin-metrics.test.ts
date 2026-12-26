import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ADMIN_METRIC_KEYS } from "../src/lib/adminMetrics.ts";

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
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const RUN = `${Date.now()}`;

async function signup(email: string, name: string) {
  const res = await request(app).post("/api/auth/signup").send({
    email: email.replace("@", `-${RUN}@`),
    password: "password123",
    name,
    city: "Austin",
    country: "US",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as { token: string; user: { id: string; email: string } };
}

async function activate(token: string) {
  const res = await request(app).post("/api/membership/pay").set("Authorization", `Bearer ${token}`).send({ type: "card" });
  expect(res.status).toBe(200);
}

async function makeAdmin(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { isAdmin: true } });
}

async function createDatingProfile(token: string) {
  const saved = await request(app)
    .put("/api/dating/me")
    .set("Authorization", `Bearer ${token}`)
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
  expect(saved.status).toBe(200);
  const photo = await request(app)
    .post("/api/dating/me/photos")
    .set("Authorization", `Bearer ${token}`)
    .send({ photos: [TINY_PNG], sfwConfirmed: true });
  expect(photo.status).toBe(201);
  return saved.body.profile as { id: string };
}

async function publishListing(token: string, title: string) {
  const draft = await request(app)
    .post("/api/marketplace/listings")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "Solid oak table with six chairs. Pickup in Austin.",
      priceCents: 18000,
      negotiable: true,
      category: "Furniture",
      condition: "good",
      fulfillment: "pickup",
      country: "US",
      state: "TX",
      county: "Travis",
      city: "Austin",
      sellerNote: "Porch pickup after 5pm.",
    });
  expect(draft.status).toBe(201);
  for (let i = 0; i < 3; i += 1) {
    const uploaded = await request(app)
      .post(`/api/marketplace/listings/${draft.body.listing.id}/photos`)
      .set("Authorization", `Bearer ${token}`)
      .send({ photo: TINY_PNG });
    expect(uploaded.status).toBe(201);
  }
  const published = await request(app)
    .post(`/api/marketplace/listings/${draft.body.listing.id}/publish`)
    .set("Authorization", `Bearer ${token}`);
  expect(published.status).toBe(200);
  return published.body.listing as { id: string };
}

describe("Admin homepage metric drill-down", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await enableDatingForTests();
  });

  it("blocks non-admins and returns live records for every homepage metric", async () => {
    const member = await signup("metric-member@example.com", "Metric Member");
    const owner = await signup("metric-owner@example.com", "Metric Owner");
    await makeAdmin(owner.user.id);
    await activate(member.token);

    const dater = await signup("metric-dater@example.com", "Metric Dater");
    const other = await signup("metric-other@example.com", "Metric Other");
    await createDatingProfile(dater.token);
    await createDatingProfile(other.token);
    expect((await request(app).post(`/api/dating/${other.user.id}/interested`).set("Authorization", `Bearer ${dater.token}`).send({})).status).toBe(200);
    const matched = await request(app).post(`/api/dating/${dater.user.id}/interested`).set("Authorization", `Bearer ${other.token}`).send({});
    expect(matched.status).toBe(200);
    expect(matched.body.matched).toBe(true);
    await request(app)
      .post(`/api/dating/${other.user.id}/report`)
      .set("Authorization", `Bearer ${dater.token}`)
      .send({ reason: "safety", details: "Profile needs a review.", block: false });

    const seller = await signup("metric-seller@example.com", "Metric Seller");
    const buyer = await signup("metric-buyer@example.com", "Metric Buyer");
    await activate(buyer.token);
    const listing = await publishListing(seller.token, "Metric oak table");
    await request(app)
      .post(`/api/marketplace/listings/${listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 15000, message: "Would you take this offer?" });
    await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "misleading", details: "Photos do not match the description." });

    const unauthenticated = await request(app).get("/api/admin/metrics/total-users");
    expect(unauthenticated.status).toBe(401);
    const forbidden = await request(app).get("/api/admin/metrics/total-users").set("Authorization", `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);
    const unknown = await request(app).get("/api/admin/metrics/not-a-metric").set("Authorization", `Bearer ${owner.token}`);
    expect(unknown.status).toBe(404);

    const overview = await request(app).get("/api/admin/overview").set("Authorization", `Bearer ${owner.token}`);
    expect(overview.status).toBe(200);

    for (const key of ADMIN_METRIC_KEYS) {
      const drilldown = await request(app).get(`/api/admin/metrics/${key}`).set("Authorization", `Bearer ${owner.token}`);
      expect(drilldown.status, key).toBe(200);
      expect(drilldown.body.metricKey).toBe(key);
      expect(typeof drilldown.body.count).toBe("number");
      expect(Array.isArray(drilldown.body.items)).toBe(true);
      expect(typeof drilldown.body.emptyMessage).toBe("string");
      if (drilldown.body.count === 0) {
        expect(drilldown.body.items).toEqual([]);
        expect(drilldown.body.emptyMessage.length).toBeGreaterThan(0);
      } else {
        expect(drilldown.body.items.length).toBeGreaterThan(0);
        expect(drilldown.body.items[0].fields.length).toBeGreaterThan(0);
      }
    }

    const users = await request(app).get("/api/admin/metrics/total-users").set("Authorization", `Bearer ${owner.token}`);
    expect(users.body.count).toBe(overview.body.totals.totalUsers);
    expect(users.body.items.some((item: { subtitle: string }) => item.subtitle.includes("metric-member"))).toBe(true);
    expect(users.body.items[0].fields.map((field: { label: string }) => field.label)).toEqual(
      expect.arrayContaining(["Email", "Role", "Membership", "Signed up", "Location"]),
    );

    const members = await request(app).get("/api/admin/metrics/active-members").set("Authorization", `Bearer ${owner.token}`);
    expect(members.body.count).toBe(overview.body.totals.activeMembers);
    expect(members.body.items.some((item: { title: string }) => item.title === "Metric Member")).toBe(true);

    const revenue = await request(app).get("/api/admin/metrics/membership-revenue").set("Authorization", `Bearer ${owner.token}`);
    expect(revenue.body.amount).toBe(overview.body.totals.membershipRevenue);
    expect(revenue.body.items.length).toBeGreaterThan(0);

    const dating = await request(app).get("/api/admin/metrics/dating-profiles").set("Authorization", `Bearer ${owner.token}`);
    expect(dating.body.count).toBe(overview.body.totals.dating.totalProfiles);
    expect(dating.body.items.some((item: { title: string }) => item.title === "Metric Dater")).toBe(true);

    const activeDating = await request(app).get("/api/admin/metrics/active-dating-profiles").set("Authorization", `Bearer ${owner.token}`);
    expect(activeDating.body.count).toBe(overview.body.totals.dating.activeProfiles);

    const datingReports = await request(app).get("/api/admin/metrics/open-dating-reports").set("Authorization", `Bearer ${owner.token}`);
    expect(datingReports.body.count).toBe(overview.body.totals.dating.openReports);
    expect(datingReports.body.items[0].fields.map((field: { label: string }) => field.label)).toEqual(
      expect.arrayContaining(["Reporter", "Reported user", "Reason", "Details", "Status", "Date"]),
    );

    const matches = await request(app).get("/api/admin/metrics/mutual-dating-matches").set("Authorization", `Bearer ${owner.token}`);
    expect(matches.body.count).toBe(overview.body.totals.dating.mutualMatches);
    expect(matches.body.items[0].title).toMatch(/Metric/);

    const listings = await request(app).get("/api/admin/metrics/active-marketplace-listings").set("Authorization", `Bearer ${owner.token}`);
    expect(listings.body.count).toBe(overview.body.totals.marketplace.activeListings);
    expect(listings.body.items.some((item: { title: string }) => item.title === "Metric oak table")).toBe(true);

    const offers = await request(app).get("/api/admin/metrics/marketplace-offers").set("Authorization", `Bearer ${owner.token}`);
    expect(offers.body.count).toBe(overview.body.totals.marketplace.totalOffers);

    const marketplaceReports = await request(app).get("/api/admin/metrics/open-marketplace-reports").set("Authorization", `Bearer ${owner.token}`);
    expect(marketplaceReports.body.count).toBe(overview.body.totals.marketplace.openReports);

    const vault = await request(app).get("/api/admin/metrics/held-in-vault").set("Authorization", `Bearer ${owner.token}`);
    expect(vault.body.amount).toBe(overview.body.totals.vault.heldInVault);
    const collected = await request(app).get("/api/admin/metrics/total-collected").set("Authorization", `Bearer ${owner.token}`);
    expect(collected.body.amount).toBe(overview.body.totals.vault.totalCollected);
    const withdrawn = await request(app).get("/api/admin/metrics/total-withdrawn-to-bank").set("Authorization", `Bearer ${owner.token}`);
    expect(withdrawn.body.amount).toBe(overview.body.totals.vault.totalWithdrawnToBank);

    const bookings = await request(app).get("/api/admin/metrics/bookings").set("Authorization", `Bearer ${owner.token}`);
    const bookingTotals = overview.body.totals.bookings;
    expect(bookings.body.count).toBe(
      bookingTotals.open + bookingTotals.inProgress + bookingTotals.awaitingSignoff + bookingTotals.completed + bookingTotals.disputed,
    );
  });
});
