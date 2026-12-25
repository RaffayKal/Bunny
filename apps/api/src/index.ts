import { createApp } from "./app.js";
import { env } from "./env.js";
import { prisma } from "./db.js";
import { bootstrapProductionAdmin } from "./lib/bootstrap.js";
import { ensurePlatformDefaults } from "./lib/settings.js";

const app = createApp();

async function start() {
  await prisma.$connect();
  await ensurePlatformDefaults();
  await bootstrapProductionAdmin();
  app.listen(env.port, "0.0.0.0", () => {
    console.log(`Bunny API listening on http://localhost:${env.port}`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
