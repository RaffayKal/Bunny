import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-job-address-visibility.db";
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
const STREET = "100 Congress Ave";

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
}

async function listHelper(token: string) {
  const listed = await request(app)
    .patch("/api/users/me/services")
    .set("Authorization", `Bearer ${token}`)
    .send({
      offerServices: true,
      availability: "Weekends",
      services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40 }],
    });
  expect(listed.status).toBe(200);
}

async function addPaymentMethod(token: string) {
  const res = await request(app)
    .post("/api/payments/methods/demo")
    .set("Authorization", `Bearer ${token}`)
    .send({ type: "card" });
  expect(res.status).toBe(201);
}

async function bookHelper(hirerToken: string, helperId: string) {
  const booking = await request(app)
    .post("/api/bookings")
    .set("Authorization", `Bearer ${hirerToken}`)
    .send({
      helperId,
      category: "Moving & Heavy Lifting",
      description: "Need two hours of help moving a sofa and boxes.",
      city: "Austin",
      postalCode: "78704",
      neighborhood: "Zilker",
      address: STREET,
      hours: 2,
      agreedAmount: 80,
    });
  expect(booking.status).toBe(201);
  return booking.body.job as { id: string; address: string; status: string };
}

describe("job street address visibility", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-job-address-visibility.db" },
      stdio: "pipe",
    });
    await prisma.jobPayment.deleteMany();
    await prisma.offer.deleteMany();
    await prisma.job.deleteMany();
    await prisma.helperService.deleteMany();
    await prisma.savedPaymentMethod.deleteMany();
    await prisma.membershipPayment.deleteMany();
    await prisma.user.deleteMany();
    await enableDatingForTests();
  });

  it("shows the street address to the hirer, admins, and booked workers with active membership", async () => {
    const hirer = await signup("address-hirer@example.com", "Address Hirer");
    const helper = await signup("address-member-helper@example.com", "Member Helper");
    const admin = await signup("address-admin@example.com", "Address Admin");
    await activate(hirer.token);
    await activate(helper.token);
    await listHelper(helper.token);
    await addPaymentMethod(hirer.token);
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });

    const job = await bookHelper(hirer.token, helper.user.id);
    expect(job.address).toBe(STREET);

    const hirerDetail = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(hirerDetail.status).toBe(200);
    expect(hirerDetail.body.job.address).toBe(STREET);

    const hirerMine = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${hirer.token}`);
    expect(hirerMine.status).toBe(200);
    expect(hirerMine.body.jobs.find((item: { id: string }) => item.id === job.id)?.address).toBe(STREET);

    const helperPending = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperPending.status).toBe(200);
    expect(helperPending.body.job.address).toBe(STREET);

    const accept = await request(app)
      .post(`/api/jobs/${job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(accept.status).toBe(200);
    expect(accept.body.job.address).toBe(STREET);

    const helperHired = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperHired.body.job.address).toBe(STREET);

    const helperMine = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${helper.token}`);
    expect(helperMine.body.jobs.find((item: { id: string }) => item.id === job.id)?.address).toBe(STREET);

    const adminDetail = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.job.address).toBe(STREET);
  });

  it("hides the street address from booked workers without active membership on list and detail", async () => {
    const hirer = await signup("address-hirer-free-helper@example.com", "Free Helper Hirer");
    const helper = await signup("address-free-helper@example.com", "Free Helper");
    await activate(hirer.token);
    await listHelper(helper.token);
    await addPaymentMethod(hirer.token);

    const job = await bookHelper(hirer.token, helper.user.id);
    expect(job.status).toBe("pending_acceptance");

    const helperDetail = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperDetail.status).toBe(200);
    expect(helperDetail.body.job.address).toBe("");
    expect(helperDetail.body.job.neighborhood).toBe("");

    const helperMine = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${helper.token}`);
    expect(helperMine.status).toBe(200);
    expect(helperMine.body.jobs.find((item: { id: string }) => item.id === job.id)?.address).toBe("");

    const hirerDetail = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(hirerDetail.body.job.address).toBe(STREET);

    await prisma.job.update({ where: { id: job.id }, data: { status: "hired" } });
    const helperHired = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(helperHired.status).toBe(200);
    expect(helperHired.body.job.status).toBe("hired");
    expect(helperHired.body.job.address).toBe("");

    const helperHiredMine = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${helper.token}`);
    expect(helperHiredMine.body.jobs.find((item: { id: string }) => item.id === job.id)?.address).toBe("");
  });

  it("hides the street address from public viewers and other signed-in users", async () => {
    const hirer = await signup("address-hirer-public@example.com", "Public Hirer");
    const helper = await signup("address-helper-public@example.com", "Public Helper");
    const stranger = await signup("address-stranger@example.com", "Address Stranger");
    await activate(hirer.token);
    await activate(helper.token);
    await listHelper(helper.token);
    await addPaymentMethod(hirer.token);

    const job = await bookHelper(hirer.token, helper.user.id);

    const publicDetail = await request(app).get(`/api/jobs/${job.id}`);
    expect(publicDetail.status).toBe(403);

    const strangerDetail = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(strangerDetail.status).toBe(403);

    const created = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Need a piano moved",
        description: "Need help moving an upright piano up one flight of stairs.",
        category: "Custom / Anything Else",
        categoryGroup: "Custom / Anything Else",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 120,
      });
    expect(created.status).toBe(201);
    await prisma.job.update({
      where: { id: created.body.job.id },
      data: { address: STREET },
    });

    const publicRequest = await request(app).get(`/api/custom-requests/${created.body.job.id}`);
    expect(publicRequest.status).toBe(200);
    expect(publicRequest.body.request.address).toBe("");

    const strangerRequest = await request(app)
      .get(`/api/custom-requests/${created.body.job.id}`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(strangerRequest.status).toBe(200);
    expect(strangerRequest.body.request.address).toBe("");

    const board = await request(app).get("/api/jobs/board");
    expect(board.status).toBe(200);
    const listed = board.body.jobs.find((item: { id: string }) => item.id === created.body.job.id);
    expect(listed?.address).toBe("");

    const posterRequest = await request(app)
      .get(`/api/custom-requests/${created.body.job.id}`)
      .set("Authorization", `Bearer ${hirer.token}`);
    expect(posterRequest.body.request.address).toBe(STREET);
  });
});
