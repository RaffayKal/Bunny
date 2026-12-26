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

  it("still lists a saved service when Offer Services was left off, and keeps job filters working", async () => {
    const helper = await signup("board-flag-helper@example.com", "Flag Helper", "Kenner");
    const saved = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: false,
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
});
