import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DISTANCE_RADIUS_MILES, haversineMiles } from "@bunny/shared";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-geo-radius.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { disableDatingForTests, enableDatingForTests } = await import("./helpers.ts");

const app = createApp();
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const VIEWER = { latitude: 39.2721, longitude: -76.7319 };
const CATONSVILLE = { city: "Catonsville", postalCode: "21228", county: "Baltimore County", state: "MD", country: "US" };
const KENNER = { city: "Kenner", postalCode: "70062", county: "Jefferson Parish", state: "LA", country: "US" };
const KENNER_GPS = { latitude: 29.9912, longitude: -90.2479 };

type Account = { token: string; user: { id: string } };

function assertNoRawCoordinates(payload: unknown) {
  const json = JSON.stringify(payload);
  expect(json).not.toMatch(/"latitude"/);
  expect(json).not.toMatch(/"longitude"/);
}

function offsetNorth(miles: number) {
  return { latitude: VIEWER.latitude + miles / 69, longitude: VIEWER.longitude };
}

function geoQuery(radiusMiles?: number | null) {
  const params = new URLSearchParams({
    lat: String(VIEWER.latitude),
    lng: String(VIEWER.longitude),
  });
  if (radiusMiles) params.set("radiusMiles", String(radiusMiles));
  return params.toString();
}

async function signup(email: string, name: string, place: { city: string; postalCode: string; country?: string }) {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city: place.city,
    country: place.country || "US",
    postalCode: place.postalCode,
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as Account;
}

async function offerService(account: Account, title: string) {
  const listed = await request(app)
    .patch("/api/users/me/services")
    .set("Authorization", `Bearer ${account.token}`)
    .send({
      offerServices: true,
      services: [{ category: "Handyman & Repairs", title, rateType: "hourly", rateAmount: 30 }],
    });
  expect(listed.status).toBe(200);
}

async function postJob(account: Account, title: string, place: typeof CATONSVILLE, gps?: { latitude: number; longitude: number } | null) {
  const created = await request(app)
    .post("/api/jobs")
    .set("Authorization", `Bearer ${account.token}`)
    .send({
      title,
      description: `${title} needs a careful local helper this weekend.`,
      category: "Handyman & Repairs",
      country: place.country,
      city: place.city,
      county: place.county,
      postalCode: place.postalCode,
      budgetType: "flat",
      budgetAmount: 55,
      ...(gps ? gps : {}),
    });
  expect(created.status).toBe(201);
  assertNoRawCoordinates(created.body);
  return created.body.job.id as string;
}

async function publishListing(
  account: Account,
  title: string,
  place: typeof CATONSVILLE,
  gps?: { latitude: number; longitude: number } | null,
) {
  const draft = await request(app)
    .post("/api/marketplace/listings")
    .set("Authorization", `Bearer ${account.token}`)
    .send({
      title,
      description: `${title} is ready for pickup nearby.`,
      priceCents: 4200,
      negotiable: true,
      category: "Furniture",
      condition: "good",
      fulfillment: "pickup",
      country: place.country,
      state: place.state,
      county: place.county,
      city: place.city,
      sellerNote: "Porch pickup.",
      ...(gps ? gps : {}),
    });
  expect(draft.status).toBe(201);
  assertNoRawCoordinates(draft.body);
  const listingId = draft.body.listing.id as string;
  for (let i = 0; i < 3; i += 1) {
    const uploaded = await request(app)
      .post(`/api/marketplace/listings/${listingId}/photos`)
      .set("Authorization", `Bearer ${account.token}`)
      .send({ photo: TINY_PNG });
    expect(uploaded.status).toBe(201);
  }
  const published = await request(app)
    .post(`/api/marketplace/listings/${listingId}/publish`)
    .set("Authorization", `Bearer ${account.token}`);
  expect(published.status).toBe(200);
  return listingId;
}

async function saveDating(
  account: Account,
  place: typeof CATONSVILLE,
  prefs: { gender: "man" | "woman"; interestedIn: Array<"man" | "woman" | "non_binary"> },
  gps?: { latitude: number; longitude: number } | null,
) {
  const saved = await request(app)
    .put("/api/dating/me")
    .set("Authorization", `Bearer ${account.token}`)
    .send({
      bio: "Looking for coffee and easy conversation nearby.",
      gender: prefs.gender,
      interestedIn: prefs.interestedIn,
      country: place.country,
      city: place.city,
      county: place.county,
      ...(gps ? gps : {}),
    });
  expect(saved.status).toBe(200);
  assertNoRawCoordinates(saved.body);
}

function ids(items: Array<{ id: string }>) {
  return items.map((item) => item.id);
}

describe("strict radius filters across every discovery surface", () => {
  const accounts: Record<string, Account> = {};
  const jobs: Record<string, string> = {};
  const listings: Record<string, string> = {};

  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-geo-radius.db" },
      stdio: "pipe",
    });
    await prisma.job.deleteMany();
    await prisma.marketplaceListing.deleteMany();
    await prisma.datingProfile.deleteMany();
    await prisma.helperService.deleteMany();
    await prisma.user.deleteMany();
    await enableDatingForTests();

    accounts.viewer = await signup("radius-viewer@example.com", "Radius Viewer", CATONSVILLE);
    accounts.near = await signup("radius-near@example.com", "Near Helper", CATONSVILLE);
    accounts.kennerGps = await signup("radius-kenner-gps@example.com", "Kenner GPS Helper", KENNER);
    accounts.kennerZip = await signup("radius-kenner-zip@example.com", "Kenner ZIP Helper", KENNER);
    accounts.unknown = await signup("radius-unknown@example.com", "Unknown Helper", { city: "", postalCode: "" });
    accounts.nearWoman = await signup("radius-near-woman@example.com", "Near Woman", CATONSVILLE);
    accounts.kennerWoman = await signup("radius-kenner-woman@example.com", "Kenner Woman", KENNER);
    accounts.unknownWoman = await signup("radius-unknown-woman@example.com", "Unknown Woman", { city: "", postalCode: "" });

    await offerService(accounts.near, "Catonsville shelf help");
    await offerService(accounts.kennerGps, "Kenner GPS shelf help");
    await offerService(accounts.kennerZip, "Kenner ZIP shelf help");
    await offerService(accounts.unknown, "Unlocated shelf help");

    await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${accounts.kennerGps.token}`)
      .send(KENNER_GPS);

    jobs.near = await postJob(accounts.near, "Catonsville porch repair", CATONSVILLE);
    jobs.kennerGps = await postJob(accounts.kennerGps, "Kenner porch repair", KENNER, KENNER_GPS);
    jobs.kennerZip = await postJob(accounts.kennerZip, "Kenner ZIP porch repair", KENNER);
    jobs.unknown = await postJob(accounts.unknown, "Unlocated porch repair", {
      city: "Unknown",
      postalCode: "00000",
      county: "",
      state: "",
      country: "US",
    });

    listings.near = await publishListing(accounts.near, "Catonsville oak table", CATONSVILLE);
    listings.kennerGps = await publishListing(accounts.kennerGps, "Kenner oak table", KENNER, KENNER_GPS);
    listings.kennerZip = await publishListing(accounts.kennerZip, "Kenner ZIP oak table", KENNER);
    listings.unknown = await publishListing(accounts.unknown, "Unlocated oak table", {
      city: "Unknown",
      postalCode: "",
      county: "",
      state: "",
      country: "US",
    });

    await saveDating(accounts.viewer, CATONSVILLE, { gender: "man", interestedIn: ["woman"] });
    await saveDating(accounts.nearWoman, CATONSVILLE, { gender: "woman", interestedIn: ["man"] });
    await saveDating(accounts.kennerWoman, KENNER, { gender: "woman", interestedIn: ["man"] }, KENNER_GPS);
    await saveDating(accounts.unknownWoman, { city: "", postalCode: "", county: "", state: "", country: "US" }, {
      gender: "woman",
      interestedIn: ["man"],
    });
    await saveDating(accounts.near, CATONSVILLE, { gender: "man", interestedIn: ["woman"] });

    await prisma.user.update({
      where: { id: accounts.kennerZip.user.id },
      data: { latitude: null, longitude: null },
    });
    await prisma.user.update({
      where: { id: accounts.unknown.user.id },
      data: { latitude: null, longitude: null, city: "", postalCode: "" },
    });
    await prisma.job.update({
      where: { id: jobs.kennerZip },
      data: { latitude: null, longitude: null },
    });
    await prisma.job.update({
      where: { id: jobs.unknown },
      data: { latitude: null, longitude: null, city: "", postalCode: "", county: "" },
    });
    await prisma.marketplaceListing.update({
      where: { id: listings.kennerZip },
      data: { latitude: null, longitude: null },
    });
    await prisma.marketplaceListing.update({
      where: { id: listings.unknown },
      data: { latitude: null, longitude: null, city: "", county: "", state: "" },
    });
    await prisma.marketplaceListing.update({
      where: { id: listings.unknown },
      data: { sellerId: accounts.unknown.user.id },
    });
    await prisma.datingProfile.updateMany({
      where: { userId: accounts.kennerWoman.user.id },
      data: { latitude: null, longitude: null },
    });
    await prisma.user.update({
      where: { id: accounts.kennerWoman.user.id },
      data: { latitude: null, longitude: null },
    });
    await prisma.datingProfile.updateMany({
      where: { userId: accounts.unknownWoman.user.id },
      data: { latitude: null, longitude: null, city: "", county: "" },
    });
    await prisma.user.update({
      where: { id: accounts.unknownWoman.user.id },
      data: { latitude: null, longitude: null, city: "", postalCode: "" },
    });
  });

  it("stores ZIP centroids on jobs, listings, and Dating profiles without exposing raw coordinates", async () => {
    const nearJob = await prisma.job.findUniqueOrThrow({ where: { id: jobs.near } });
    const kennerJob = await prisma.job.findUniqueOrThrow({ where: { id: jobs.kennerZip } });
    expect(nearJob.latitude).not.toBeNull();
    expect(haversineMiles(VIEWER, { latitude: nearJob.latitude!, longitude: nearJob.longitude! })).toBeLessThan(5);

    const restoredKenner = await prisma.job.findUniqueOrThrow({ where: { id: jobs.kennerGps } });
    expect(restoredKenner.latitude).toBeCloseTo(KENNER_GPS.latitude);

    const publicBoard = await request(app).get("/api/jobs/board");
    expect(publicBoard.status).toBe(200);
    assertNoRawCoordinates(publicBoard.body);
    const publicDating = await request(app)
      .get("/api/dating")
      .set("Authorization", `Bearer ${accounts.viewer.token}`);
    expect(publicDating.status).toBe(200);
    assertNoRawCoordinates(publicDating.body);
    expect(kennerJob.postalCode).toBe("70062");
  });

  it("rejects a radius filter when the viewer has no coordinates", async () => {
    const board = await request(app).get("/api/jobs/board?radiusMiles=10");
    expect(board.status).toBe(400);
    const helpers = await request(app).get("/api/helpers?radiusMiles=25");
    expect(helpers.status).toBe(400);
    const market = await request(app).get("/api/marketplace/listings?radiusMiles=50");
    expect(market.status).toBe(400);
    const dating = await request(app)
      .get("/api/dating?radiusMiles=5")
      .set("Authorization", `Bearer ${accounts.viewer.token}`);
    expect(dating.status).toBe(400);
  });

  it("includes nearby results and excludes Kenner, missing coordinates, and every radius boundary", async () => {
    for (const radius of DISTANCE_RADIUS_MILES) {
      const inside = offsetNorth(Math.max(0.4, radius * 0.4));
      const outside = offsetNorth(radius + 2);
      expect(haversineMiles(VIEWER, inside)).toBeLessThan(radius);
      expect(haversineMiles(VIEWER, outside)).toBeGreaterThan(radius);

      const insideJob = await postJob(accounts.near, `Inside ${radius} mile job`, CATONSVILLE, inside);
      const outsideJob = await postJob(accounts.near, `Outside ${radius} mile job`, CATONSVILLE, outside);

      const board = await request(app).get(`/api/jobs/board?${geoQuery(radius)}`);
      expect(board.status).toBe(200);
      assertNoRawCoordinates(board.body);
      expect(ids(board.body.jobs)).toEqual(expect.arrayContaining([jobs.near, insideJob]));
      expect(ids(board.body.jobs)).not.toContain(outsideJob);
      expect(ids(board.body.jobs)).not.toContain(jobs.kennerGps);
      expect(ids(board.body.jobs)).not.toContain(jobs.kennerZip);
      expect(ids(board.body.jobs)).not.toContain(jobs.unknown);
      expect(board.body.jobs.every((job: { distanceMiles: number | null }) => job.distanceMiles != null && job.distanceMiles <= radius)).toBe(
        true,
      );

      const serviceHelpers = board.body.services.map((item: { helper: { id: string } }) => item.helper.id);
      expect(serviceHelpers).toContain(accounts.near.user.id);
      expect(serviceHelpers).not.toContain(accounts.kennerGps.user.id);
      expect(serviceHelpers).not.toContain(accounts.kennerZip.user.id);
      expect(serviceHelpers).not.toContain(accounts.unknown.user.id);

      const helpers = await request(app).get(`/api/helpers?category=handyman&${geoQuery(radius)}`);
      expect(helpers.status).toBe(200);
      assertNoRawCoordinates(helpers.body);
      expect(ids(helpers.body.helpers)).toContain(accounts.near.user.id);
      expect(ids(helpers.body.helpers)).not.toContain(accounts.kennerGps.user.id);
      expect(ids(helpers.body.helpers)).not.toContain(accounts.kennerZip.user.id);
      expect(ids(helpers.body.helpers)).not.toContain(accounts.unknown.user.id);

      const market = await request(app).get(`/api/marketplace/listings?${geoQuery(radius)}`);
      expect(market.status).toBe(200);
      assertNoRawCoordinates(market.body);
      expect(ids(market.body.listings)).toContain(listings.near);
      expect(ids(market.body.listings)).not.toContain(listings.kennerGps);
      expect(ids(market.body.listings)).not.toContain(listings.kennerZip);
      expect(ids(market.body.listings)).not.toContain(listings.unknown);

      const dating = await request(app)
        .get(`/api/dating?${geoQuery(radius)}`)
        .set("Authorization", `Bearer ${accounts.viewer.token}`);
      expect(dating.status).toBe(200);
      assertNoRawCoordinates(dating.body);
      const datingUsers = dating.body.profiles.map((profile: { userId: string }) => profile.userId);
      expect(datingUsers).toContain(accounts.nearWoman.user.id);
      expect(datingUsers).not.toContain(accounts.kennerWoman.user.id);
      expect(datingUsers).not.toContain(accounts.unknownWoman.user.id);
      expect(datingUsers).not.toContain(accounts.near.user.id);
    }
  });

  it("returns out-of-area and unlocated results when Any distance is selected", async () => {
    const board = await request(app).get(`/api/jobs/board?lat=${VIEWER.latitude}&lng=${VIEWER.longitude}`);
    expect(board.status).toBe(200);
    expect(ids(board.body.jobs)).toEqual(expect.arrayContaining([jobs.near, jobs.kennerGps, jobs.kennerZip, jobs.unknown]));
    const serviceHelpers = board.body.services.map((item: { helper: { id: string } }) => item.helper.id);
    expect(serviceHelpers).toEqual(
      expect.arrayContaining([
        accounts.near.user.id,
        accounts.kennerGps.user.id,
        accounts.kennerZip.user.id,
        accounts.unknown.user.id,
      ]),
    );

    const helpers = await request(app).get(`/api/helpers?lat=${VIEWER.latitude}&lng=${VIEWER.longitude}`);
    expect(ids(helpers.body.helpers)).toEqual(
      expect.arrayContaining([
        accounts.near.user.id,
        accounts.kennerGps.user.id,
        accounts.kennerZip.user.id,
        accounts.unknown.user.id,
      ]),
    );

    const market = await request(app).get(`/api/marketplace/listings?lat=${VIEWER.latitude}&lng=${VIEWER.longitude}`);
    expect(ids(market.body.listings)).toEqual(
      expect.arrayContaining([listings.near, listings.kennerGps, listings.kennerZip, listings.unknown]),
    );

    const dating = await request(app)
      .get(`/api/dating?lat=${VIEWER.latitude}&lng=${VIEWER.longitude}`)
      .set("Authorization", `Bearer ${accounts.viewer.token}`);
    const datingUsers = dating.body.profiles.map((profile: { userId: string }) => profile.userId);
    expect(datingUsers).toEqual(
      expect.arrayContaining([accounts.nearWoman.user.id, accounts.kennerWoman.user.id, accounts.unknownWoman.user.id]),
    );
    expect(datingUsers).not.toContain(accounts.near.user.id);
  });

  it("keeps city, county, and country filters working with every radius option", async () => {
    for (const radius of DISTANCE_RADIUS_MILES) {
      const cityBoard = await request(app).get(`/api/jobs/board?city=Catonsville&${geoQuery(radius)}`);
      expect(ids(cityBoard.body.jobs)).toContain(jobs.near);
      expect(ids(cityBoard.body.jobs)).not.toContain(jobs.kennerGps);
      expect(cityBoard.body.services.every((item: { helper: { city: string } }) => item.helper.city === "Catonsville" || item.helper.city === "")).toBe(
        true,
      );

      const countyBoard = await request(app).get(`/api/jobs/board?county=Baltimore&${geoQuery(radius)}`);
      expect(ids(countyBoard.body.jobs)).toContain(jobs.near);
      expect(ids(countyBoard.body.jobs)).not.toContain(jobs.kennerGps);

      const countryBoard = await request(app).get(`/api/jobs/board?country=US&${geoQuery(radius)}`);
      expect(ids(countryBoard.body.jobs)).toContain(jobs.near);
      expect(ids(countryBoard.body.jobs)).not.toContain(jobs.kennerZip);

      const cityMarket = await request(app).get(`/api/marketplace/listings?city=Catonsville&county=Baltimore&country=US&${geoQuery(radius)}`);
      expect(ids(cityMarket.body.listings)).toContain(listings.near);
      expect(ids(cityMarket.body.listings)).not.toContain(listings.kennerGps);

      const dating = await request(app)
        .get(`/api/dating?city=Catonsville&county=Baltimore&country=US&${geoQuery(radius)}`)
        .set("Authorization", `Bearer ${accounts.viewer.token}`);
      const datingUsers = dating.body.profiles.map((profile: { userId: string }) => profile.userId);
      expect(datingUsers).toContain(accounts.nearWoman.user.id);
      expect(datingUsers).not.toContain(accounts.kennerWoman.user.id);
    }

    const helpersCity = await request(app).get(`/api/helpers?city=Catonsville&country=US&${geoQuery(10)}`);
    expect(ids(helpersCity.body.helpers)).toContain(accounts.near.user.id);
    expect(ids(helpersCity.body.helpers)).not.toContain(accounts.kennerGps.user.id);
  });

  it("shows nationwide results when Use my location is off", async () => {
    const board = await request(app).get("/api/jobs/board");
    expect(ids(board.body.jobs)).toEqual(expect.arrayContaining([jobs.near, jobs.kennerGps, jobs.unknown]));
    expect(board.body.jobs.every((job: { distanceMiles?: number | null }) => job.distanceMiles == null)).toBe(true);

    const saved = await request(app)
      .patch("/api/users/me/location")
      .set("Authorization", `Bearer ${accounts.viewer.token}`)
      .send({ ...VIEWER, enabled: true });
    expect(saved.status).toBe(200);
    expect(saved.body.enabled).toBe(true);

    const cleared = await request(app)
      .patch("/api/users/me/location")
      .set("Authorization", `Bearer ${accounts.viewer.token}`)
      .send({ latitude: null, longitude: null, enabled: false });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual({ latitude: null, longitude: null, enabled: false });
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: accounts.viewer.user.id } });
    expect(stored.latitude).toBeNull();
    expect(stored.longitude).toBeNull();
  });

  it("keeps Dating hidden when the admin Show/Hide toggle is off", async () => {
    await disableDatingForTests();
    const hidden = await request(app)
      .get(`/api/dating?${geoQuery(10)}`)
      .set("Authorization", `Bearer ${accounts.viewer.token}`);
    expect(hidden.status).toBe(404);
    expect(hidden.body.error).toBe("Dating is not currently available");
    await enableDatingForTests();
    const visible = await request(app)
      .get(`/api/dating?${geoQuery(10)}`)
      .set("Authorization", `Bearer ${accounts.viewer.token}`);
    expect(visible.status).toBe(200);
    expect(visible.body.profiles.some((profile: { userId: string }) => profile.userId === accounts.nearWoman.user.id)).toBe(true);
  });
});
