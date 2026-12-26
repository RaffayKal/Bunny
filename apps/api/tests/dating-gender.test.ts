import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  datingGenderSetupComplete,
  datingProfilesMutuallyCompatible,
  parseDatingInterestedIn,
  suggestDatingInterestedIn,
} from "@bunny/shared";
import { enableDatingForTests } from "./helpers.ts";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-dating-gender.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");

const app = createApp();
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
  return res.body as { token: string; user: { id: string } };
}

async function saveProfile(
  token: string,
  prefs: { gender: string; interestedIn: string[]; lookingFor?: string; bio?: string },
) {
  const saved = await request(app)
    .put("/api/dating/me")
    .set("Authorization", `Bearer ${token}`)
    .send({
      bio: prefs.bio || "Looking for coffee and easy conversation nearby.",
      gender: prefs.gender,
      interestedIn: prefs.interestedIn,
      lookingFor: prefs.lookingFor || "",
      country: "US",
      city: "Austin",
      county: "Travis County",
    });
  return saved;
}

async function browse(token: string) {
  return request(app).get("/api/dating?city=Austin").set("Authorization", `Bearer ${token}`);
}

describe("Dating gender preferences and mutual matching", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-dating-gender.db" },
      stdio: "pipe",
    });
    await prisma.datingPhoto.deleteMany();
    await prisma.datingAction.deleteMany();
    await prisma.datingProfile.deleteMany();
    await prisma.user.deleteMany();
    await enableDatingForTests();
  });

  it("parses gender helpers and lookingFor suggestions", () => {
    expect(parseDatingInterestedIn('["woman","man"]')).toEqual(["woman", "man"]);
    expect(datingGenderSetupComplete("man", ["woman"])).toBe(true);
    expect(datingGenderSetupComplete("", ["woman"])).toBe(false);
    expect(suggestDatingInterestedIn("Women")).toEqual(["woman"]);
    expect(suggestDatingInterestedIn("Men and non-binary")).toEqual(["man", "non_binary"]);
    expect(
      datingProfilesMutuallyCompatible(
        { gender: "man", interestedIn: ["woman"] },
        { gender: "woman", interestedIn: ["man"] },
      ),
    ).toBe(true);
    expect(
      datingProfilesMutuallyCompatible(
        { gender: "man", interestedIn: ["woman"] },
        { gender: "woman", interestedIn: ["woman"] },
      ),
    ).toBe(false);
  });

  it("requires gender and at least one interestedIn value on create or update", async () => {
    const person = await signup("gender-required@example.com", "Gender Required");
    const missing = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${person.token}`)
      .send({ bio: "Looking for coffee and easy conversation nearby.", country: "US", city: "Austin" });
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe("INVALID_GENDER");

    const invalid = await saveProfile(person.token, { gender: "alien", interestedIn: ["woman"] });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe("INVALID_GENDER");

    const emptyPrefs = await saveProfile(person.token, { gender: "man", interestedIn: [] });
    expect(emptyPrefs.status).toBe(400);
    expect(emptyPrefs.body.code).toBe("INTERESTED_IN_REQUIRED");

    const badPref = await saveProfile(person.token, { gender: "man", interestedIn: ["everyone"] });
    expect(badPref.status).toBe(400);
    expect(badPref.body.code).toBe("INVALID_INTERESTED_IN");

    const saved = await saveProfile(person.token, { gender: "Man", interestedIn: ["Women"] });
    expect(saved.status).toBe(200);
    expect(saved.body.profile.gender).toBe("man");
    expect(saved.body.profile.interestedIn).toEqual(["woman"]);
    expect(saved.body.profile.needsGenderSetup).toBe(false);
  });

  it("prompts existing profiles that have not chosen gender or preferences yet", async () => {
    const legacy = await signup("legacy-looking-for@example.com", "Legacy Looking");
    await prisma.datingProfile.create({
      data: {
        userId: legacy.user.id,
        bio: "Looking for coffee and easy conversation nearby.",
        age: 32,
        dateOfBirth: "1994-06-15",
        ageVerifiedAt: new Date(),
        lookingFor: "Women",
        gender: "",
        interestedIn: "[]",
        country: "US",
        city: "Austin",
        county: "Travis County",
        active: true,
        lastActiveAt: new Date(),
      },
    });

    const me = await request(app).get("/api/dating/me").set("Authorization", `Bearer ${legacy.token}`);
    expect(me.status).toBe(200);
    expect(me.body.needsGenderSetup).toBe(true);
    expect(me.body.profile.needsGenderSetup).toBe(true);
    expect(me.body.profile.lookingFor).toBe("Women");

    const feed = await browse(legacy.token);
    expect(feed.status).toBe(200);
    expect(feed.body.needsGenderSetup).toBe(true);
    expect(feed.body.profiles).toEqual([]);

    const like = await request(app)
      .post(`/api/dating/${legacy.user.id}/interested`)
      .set("Authorization", `Bearer ${legacy.token}`)
      .send({});
    expect(like.status).toBe(400);
  });

  it("shows a Man interested in Women only mutually compatible Women", async () => {
    const man = await signup("match-man@example.com", "Match Man");
    const womanYes = await signup("match-woman-yes@example.com", "Woman Yes");
    const womanNo = await signup("match-woman-no@example.com", "Woman No");
    const otherMan = await signup("match-other-man@example.com", "Other Man");
    expect((await saveProfile(man.token, { gender: "man", interestedIn: ["woman"] })).status).toBe(200);
    expect((await saveProfile(womanYes.token, { gender: "woman", interestedIn: ["man"] })).status).toBe(200);
    expect((await saveProfile(womanNo.token, { gender: "woman", interestedIn: ["woman"] })).status).toBe(200);
    expect((await saveProfile(otherMan.token, { gender: "man", interestedIn: ["woman"] })).status).toBe(200);

    const feed = await browse(man.token);
    expect(feed.body.needsGenderSetup).toBe(false);
    const ids = feed.body.profiles.map((item: { userId: string }) => item.userId);
    expect(ids).toContain(womanYes.user.id);
    expect(ids).not.toContain(womanNo.user.id);
    expect(ids).not.toContain(otherMan.user.id);
    expect(ids).not.toContain(man.user.id);

    const likeOk = await request(app)
      .post(`/api/dating/${womanYes.user.id}/interested`)
      .set("Authorization", `Bearer ${man.token}`)
      .send({});
    expect(likeOk.status).toBe(200);

    const likeBlocked = await request(app)
      .post(`/api/dating/${womanNo.user.id}/interested`)
      .set("Authorization", `Bearer ${man.token}`)
      .send({});
    expect(likeBlocked.status).toBe(404);
  });

  it("shows a Woman interested in Men only mutually compatible Men", async () => {
    const woman = await signup("match-woman@example.com", "Match Woman");
    const manYes = await signup("match-man-yes@example.com", "Man Yes");
    const manNo = await signup("match-man-no@example.com", "Man No");
    expect((await saveProfile(woman.token, { gender: "woman", interestedIn: ["man"] })).status).toBe(200);
    expect((await saveProfile(manYes.token, { gender: "man", interestedIn: ["woman", "non_binary"] })).status).toBe(200);
    expect((await saveProfile(manNo.token, { gender: "man", interestedIn: ["man"] })).status).toBe(200);

    const feed = await browse(woman.token);
    const ids = feed.body.profiles.map((item: { userId: string }) => item.userId);
    expect(ids).toContain(manYes.user.id);
    expect(ids).not.toContain(manNo.user.id);
  });

  it("supports same-gender matching only when both people opted in", async () => {
    const alex = await signup("same-alex@example.com", "Same Alex");
    const riley = await signup("same-riley@example.com", "Same Riley");
    const jordan = await signup("same-jordan@example.com", "Same Jordan");
    expect((await saveProfile(alex.token, { gender: "woman", interestedIn: ["woman"] })).status).toBe(200);
    expect((await saveProfile(riley.token, { gender: "woman", interestedIn: ["woman"] })).status).toBe(200);
    expect((await saveProfile(jordan.token, { gender: "woman", interestedIn: ["man"] })).status).toBe(200);

    const feed = await browse(alex.token);
    const ids = feed.body.profiles.map((item: { userId: string }) => item.userId);
    expect(ids).toContain(riley.user.id);
    expect(ids).not.toContain(jordan.user.id);
  });

  it("lets multi-gender interest see every mutually compatible gender", async () => {
    const viewer = await signup("multi-viewer@example.com", "Multi Viewer");
    const man = await signup("multi-man@example.com", "Multi Man");
    const woman = await signup("multi-woman@example.com", "Multi Woman");
    const nonBinary = await signup("multi-nb@example.com", "Multi Nonbinary");
    const closed = await signup("multi-closed@example.com", "Multi Closed");
    expect((await saveProfile(viewer.token, { gender: "non_binary", interestedIn: ["man", "woman", "non_binary"] })).status).toBe(200);
    expect((await saveProfile(man.token, { gender: "man", interestedIn: ["non_binary"] })).status).toBe(200);
    expect((await saveProfile(woman.token, { gender: "woman", interestedIn: ["non_binary", "woman"] })).status).toBe(200);
    expect((await saveProfile(nonBinary.token, { gender: "non_binary", interestedIn: ["non_binary"] })).status).toBe(200);
    expect((await saveProfile(closed.token, { gender: "man", interestedIn: ["woman"] })).status).toBe(200);

    const feed = await browse(viewer.token);
    const ids = feed.body.profiles.map((item: { userId: string }) => item.userId);
    expect(ids).toContain(man.user.id);
    expect(ids).toContain(woman.user.id);
    expect(ids).toContain(nonBinary.user.id);
    expect(ids).not.toContain(closed.user.id);
  });

  it("hides candidates who have not completed gender setup", async () => {
    const viewer = await signup("setup-viewer@example.com", "Setup Viewer");
    const incomplete = await signup("setup-incomplete@example.com", "Setup Incomplete");
    expect((await saveProfile(viewer.token, { gender: "man", interestedIn: ["woman"] })).status).toBe(200);
    await prisma.datingProfile.create({
      data: {
        userId: incomplete.user.id,
        bio: "Looking for coffee and easy conversation nearby.",
        age: 30,
        dateOfBirth: "1994-06-15",
        ageVerifiedAt: new Date(),
        lookingFor: "Women",
        gender: "",
        interestedIn: "[]",
        country: "US",
        city: "Austin",
        active: true,
        lastActiveAt: new Date(),
      },
    });

    const feed = await browse(viewer.token);
    expect(feed.body.profiles.some((item: { userId: string }) => item.userId === incomplete.user.id)).toBe(false);

    const like = await request(app)
      .post(`/api/dating/${incomplete.user.id}/interested`)
      .set("Authorization", `Bearer ${viewer.token}`)
      .send({});
    expect(like.status).toBe(404);
  });
});
