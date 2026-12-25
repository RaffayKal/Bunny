import bcrypt from "bcryptjs";
import { prisma } from "../db.js";
import { env, isProduction } from "../env.js";
import { ensurePlatformDefaults } from "./settings.js";

export async function bootstrapProductionAdmin() {
  await ensurePlatformDefaults();
  if (!isProduction()) return null;
  if (!env.adminEmail || !env.adminPassword) return null;
  const email = env.adminEmail.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (!existing.isAdmin) {
      return prisma.user.update({ where: { id: existing.id }, data: { isAdmin: true } });
    }
    return existing;
  }
  return prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(env.adminPassword, 10),
      name: "Bunny Owner",
      isAdmin: true,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      membershipStatus: "active",
    },
  });
}
