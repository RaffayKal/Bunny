import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-job-board-services.db";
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

async function signup(email: string, name: string, city = "Austin") {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city,
    country: "US",
    postalCode: city ? "78704" : "",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as { token: string; user: { id: string; membershipStatus: string } };
}

async function activate(token: string) {
  const res = await request(app)
    .post("/api/membership/pay")
    .set("Authorization", `Bearer ${token}`)
    .send({ type: "card" });
  expect(res.status).toBe(200);
}

describe("Job Board offered services", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-job-board-services.db" },
      stdio: "pipe",
    });
    await prisma.helperService.deleteMany();
    await prisma.job.deleteMany();
    await prisma.user.deleteMany();
    await enableDatingForTests();
  });

  it("lists free and paid helper services on the Job Board when there are 0 open jobs", async () => {
    const freeHelper = await signup("board-free-helper@example.com", "Free Board Helper", "");
    const paidHelper = await signup("board-paid-helper@example.com", "Paid Board Helper", "Catonsville");
    await activate(paidHelper.token);

    const freeListed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${freeHelper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "hourly", rateAmount: 30 }],
      });
    expect(freeListed.status).toBe(200);
    expect(freeListed.body.user.membershipStatus).not.toBe("active");

    const paidListed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${paidHelper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 30 }],
      });
    expect(paidListed.status).toBe(200);

    const board = await request(app).get("/api/jobs/board");
    expect(board.status).toBe(200);
    expect(board.body.jobs).toEqual([]);
    expect(board.body.services).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: "Handyman & Repairs",
          rateAmount: 30,
          helper: expect.objectContaining({
            id: freeHelper.user.id,
            city: "",
            membershipActive: false,
          }),
        }),
        expect.objectContaining({
          category: "Tutoring & Homework Help",
          helper: expect.objectContaining({
            id: paidHelper.user.id,
            city: "Catonsville",
            membershipActive: true,
          }),
        }),
      ]),
    );
  });

  it("keeps job filters working for listed helper services", async () => {
    const helper = await signup("board-flag-helper@example.com", "Flag Helper", "Kenner");
    const saved = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "hourly", rateAmount: 30 }],
      });
    expect(saved.status).toBe(200);
    expect(saved.body.user.offerServices).toBe(true);

    const hirer = await signup("board-service-hirer@example.com", "Service Hirer", "Towson");
    const posted = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Need a tutor in Towson",
        description: "Need homework help for algebra this weekend.",
        category: "Tutoring & Homework Help",
        country: "US",
        city: "Towson",
        county: "Baltimore County",
        postalCode: "21204",
        budgetType: "hourly",
        budgetAmount: 28,
      });
    expect(posted.status).toBe(201);

    const unfiltered = await request(app).get("/api/jobs/board");
    expect(unfiltered.body.services.some((item: { helper: { id: string } }) => item.helper.id === helper.user.id)).toBe(true);

    const filteredJobs = await request(app).get("/api/jobs/board?county=baltimore&country=US&city=Towson");
    expect(filteredJobs.status).toBe(200);
    expect(filteredJobs.body.jobs).toHaveLength(1);
    expect(filteredJobs.body.jobs[0].id).toBe(posted.body.job.id);
    expect(filteredJobs.body.services.some((item: { helper: { city: string } }) => item.helper.city === "")).toBe(true);
    expect(filteredJobs.body.services.some((item: { helper: { id: string } }) => item.helper.id === helper.user.id)).toBe(false);

    const categoryBoard = await request(app).get("/api/jobs/board?category=Handyman%20%26%20Repairs");
    expect(categoryBoard.body.jobs).toHaveLength(0);
    expect(categoryBoard.body.services.some((item: { category: string }) => item.category === "Handyman & Repairs")).toBe(true);
    expect(categoryBoard.body.services.some((item: { category: string }) => item.category === "Tutoring & Homework Help")).toBe(false);

    const helpers = await request(app).get("/api/helpers?category=handyman&city=Kenner");
    expect(helpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(true);
  });

  it("removes a standard service from the Job Board and helper listings as soon as it is unchecked", async () => {
    const helper = await signup("board-remove-standard@example.com", "Remove Standard", "Austin");
    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "hourly", rateAmount: 30 }],
      });
    expect(listed.status).toBe(200);

    const beforeBoard = await request(app).get("/api/jobs/board");
    expect(beforeBoard.body.services.some((item: { helper: { id: string }; category: string }) => item.helper.id === helper.user.id && item.category === "Handyman & Repairs")).toBe(true);
    const beforeHelpers = await request(app).get("/api/helpers");
    expect(beforeHelpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(true);

    const removed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ offerServices: false, services: [] });
    expect(removed.status).toBe(200);
    expect(removed.body.user.offerServices).toBe(false);
    expect(removed.body.user.services).toEqual([]);

    const afterBoard = await request(app).get("/api/jobs/board");
    expect(afterBoard.body.services.some((item: { helper: { id: string } }) => item.helper.id === helper.user.id)).toBe(false);
    const afterHelpers = await request(app).get("/api/helpers");
    expect(afterHelpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(false);
  });

  it("removes a custom service from the Job Board as soon as it is deleted", async () => {
    const helper = await signup("board-remove-custom@example.com", "Remove Custom", "Austin");
    const created = await request(app)
      .post("/api/users/me/custom-services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Closet organizing",
        description: "I can sort closets, label bins, and donate extras.",
        rateType: "hourly",
        rateAmount: 28,
        categoryGroup: "Home & Repairs",
      });
    expect(created.status).toBe(201);
    const custom = (created.body.user.services as Array<{ id: string; isCustom: boolean; title: string }>).find((item) => item.isCustom);
    expect(custom?.title).toBe("Closet organizing");

    const beforeBoard = await request(app).get("/api/jobs/board");
    expect(beforeBoard.body.services.some((item: { id: string; title: string }) => item.id === custom?.id && item.title === "Closet organizing")).toBe(true);

    const deleted = await request(app)
      .delete(`/api/users/me/custom-services/${custom?.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.user.offerServices).toBe(false);

    const afterBoard = await request(app).get("/api/jobs/board");
    expect(afterBoard.body.services.some((item: { id: string }) => item.id === custom?.id)).toBe(false);
    expect(afterBoard.body.services.some((item: { helper: { id: string } }) => item.helper.id === helper.user.id)).toBe(false);
  });

  it("hides every service immediately when Offer Services is turned off", async () => {
    const helper = await signup("board-toggle-off@example.com", "Toggle Off Helper", "Austin");
    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 32 }],
      });
    expect(listed.status).toBe(200);

    const custom = await request(app)
      .post("/api/users/me/custom-services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Exam week coaching",
        description: "I can quiz students and review notes before finals.",
        rateType: "hourly",
        rateAmount: 35,
        categoryGroup: "Care, Learning & Lifestyle",
      });
    expect(custom.status).toBe(201);

    const beforeBoard = await request(app).get("/api/jobs/board");
    expect(beforeBoard.body.services.filter((item: { helper: { id: string } }) => item.helper.id === helper.user.id).length).toBeGreaterThanOrEqual(2);
    const beforeHelpers = await request(app).get("/api/helpers");
    expect(beforeHelpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(true);
    const beforeCustom = await request(app).get("/api/helpers?category=other");
    expect(beforeCustom.body.customServices.some((item: { helper: { id: string }; title: string }) => item.helper.id === helper.user.id && item.title === "Exam week coaching")).toBe(true);

    const turnedOff = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: false,
        services: [{ category: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 32 }],
      });
    expect(turnedOff.status).toBe(200);
    expect(turnedOff.body.user.offerServices).toBe(false);

    const afterBoard = await request(app).get("/api/jobs/board");
    expect(afterBoard.body.services.some((item: { helper: { id: string } }) => item.helper.id === helper.user.id)).toBe(false);
    const afterHelpers = await request(app).get("/api/helpers");
    expect(afterHelpers.body.helpers.some((item: { id: string }) => item.id === helper.user.id)).toBe(false);
    const afterCustom = await request(app).get("/api/custom-requests/help-offers");
    expect((afterCustom.body.offers || []).some((item: { title: string }) => item.title === "Exam week coaching")).toBe(false);
    const afterHelperCustom = await request(app).get("/api/helpers");
    expect((afterHelperCustom.body.customServices || []).some((item: { helper: { id: string } }) => item.helper.id === helper.user.id)).toBe(false);

    const settingsOff = await signup("board-settings-off@example.com", "Settings Off Helper", "Austin");
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${settingsOff.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "hourly", rateAmount: 30 }],
      });
    const settingsSaved = await request(app)
      .patch("/api/users/me/settings")
      .set("Authorization", `Bearer ${settingsOff.token}`)
      .send({ offerServices: false });
    expect(settingsSaved.status).toBe(200);
    expect(settingsSaved.body.user.offerServices).toBe(false);
    const settingsBoard = await request(app).get("/api/jobs/board");
    expect(settingsBoard.body.services.some((item: { helper: { id: string } }) => item.helper.id === settingsOff.user.id)).toBe(false);
  });
});
