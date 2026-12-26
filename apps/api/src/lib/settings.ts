import { JOB_CATEGORY_CATALOG, categoryByName, categoryBySlug, paidJobCategories } from "@bunny/shared";
import { prisma } from "../db.js";
import { env } from "../env.js";

export const SETTING_KEYS = {
  membershipPriceCents: "membershipPriceCents",
  signOffWindowHours: "signOffWindowHours",
  allowNewSignups: "allowNewSignups",
  announcementBanner: "announcementBanner",
  holdPayoutsInVault: "holdPayoutsInVault",
  photoRetentionDays: "photoRetentionDays",
  maintenanceMode: "maintenanceMode",
  jobsEnabled: "jobsEnabled",
  marketplaceEnabled: "marketplaceEnabled",
  datingEnabled: "datingEnabled",
  datingActive: "datingActive",
} as const;

export const DEFAULT_PHOTO_RETENTION_DAYS = 180;

export type LiveCategory = {
  id?: string;
  slug: string;
  name: string;
  icon: string;
  group: string;
  description: string;
  active: boolean;
  sortOrder: number;
};

async function readSetting(key: string) {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function writeSetting(key: string, value: string) {
  return prisma.appSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export async function getMembershipPriceCents() {
  const raw = await readSetting(SETTING_KEYS.membershipPriceCents);
  const parsed = raw == null ? NaN : Number(raw);
  if (Number.isInteger(parsed) && parsed > 0) return parsed;
  return env.membershipPriceCents;
}

export async function getMembershipPriceMajor() {
  return (await getMembershipPriceCents()) / 100;
}

export async function getSignOffWindowHours() {
  const raw = await readSetting(SETTING_KEYS.signOffWindowHours);
  const parsed = raw == null ? NaN : Number(raw);
  if (Number.isInteger(parsed) && parsed > 0) return parsed;
  return 48;
}

export async function getAllowNewSignups() {
  const raw = await readSetting(SETTING_KEYS.allowNewSignups);
  if (raw == null) return true;
  return raw !== "false";
}

export async function getAnnouncementBanner() {
  return (await readSetting(SETTING_KEYS.announcementBanner)) || "";
}

export async function getHoldPayoutsInVaultSetting() {
  const raw = await readSetting(SETTING_KEYS.holdPayoutsInVault);
  if (raw == null) return true;
  return raw !== "false";
}

export async function getPhotoRetentionDays() {
  const raw = await readSetting(SETTING_KEYS.photoRetentionDays);
  const parsed = raw == null ? NaN : Number(raw);
  if (Number.isInteger(parsed) && parsed > 0) return parsed;
  return DEFAULT_PHOTO_RETENTION_DAYS;
}

async function readBooleanSetting(key: string, fallback: boolean) {
  const raw = await readSetting(key);
  if (raw == null) return fallback;
  return raw !== "false";
}

export async function getMaintenanceMode() {
  const raw = await readSetting(SETTING_KEYS.maintenanceMode);
  if (raw == null) return false;
  return raw === "true";
}

export async function getJobsEnabled() {
  return readBooleanSetting(SETTING_KEYS.jobsEnabled, true);
}

export async function getMarketplaceEnabled() {
  return readBooleanSetting(SETTING_KEYS.marketplaceEnabled, true);
}

export async function getDatingEnabled() {
  return readBooleanSetting(SETTING_KEYS.datingEnabled, true);
}

export async function getDatingActive() {
  return readBooleanSetting(SETTING_KEYS.datingActive, true);
}

export async function getPlatformControls() {
  return {
    maintenanceMode: await getMaintenanceMode(),
    jobsEnabled: await getJobsEnabled(),
    marketplaceEnabled: await getMarketplaceEnabled(),
    datingEnabled: await getDatingEnabled(),
    datingActive: await getDatingActive(),
  };
}

export async function ensurePlatformDefaults() {
  const existing = await prisma.platformCategory.findMany({
    select: { id: true, slug: true, name: true, icon: true, group: true, description: true, sortOrder: true },
  });
  const bySlug = new Map(existing.map((row) => [row.slug, row]));
  const missing = JOB_CATEGORY_CATALOG.flatMap((category, index) =>
    bySlug.has(category.slug)
      ? []
      : [{
          slug: category.slug,
          name: category.name,
          icon: category.icon,
          group: category.group,
          description: category.description,
          active: true,
          sortOrder: index,
        }],
  );
  if (missing.length) {
    await prisma.platformCategory.createMany({ data: missing });
  }
  for (const [index, category] of JOB_CATEGORY_CATALOG.entries()) {
    const row = bySlug.get(category.slug);
    if (!row) continue;
    if (
      row.name !== category.name ||
      row.icon !== category.icon ||
      row.group !== category.group ||
      row.description !== category.description ||
      row.sortOrder !== index
    ) {
      await prisma.platformCategory.update({
        where: { id: row.id },
        data: {
          name: category.name,
          icon: category.icon,
          group: category.group,
          description: category.description,
          sortOrder: index,
        },
      });
    }
  }
  await prisma.platformCategory.deleteMany({
    where: { slug: { in: ["massage", "chiropractor", "companion"] } },
  });
  const defaults: Array<[string, string]> = [
    [SETTING_KEYS.membershipPriceCents, String(env.membershipPriceCents)],
    [SETTING_KEYS.signOffWindowHours, "48"],
    [SETTING_KEYS.allowNewSignups, "true"],
    [SETTING_KEYS.announcementBanner, ""],
    [SETTING_KEYS.holdPayoutsInVault, "true"],
    [SETTING_KEYS.photoRetentionDays, String(DEFAULT_PHOTO_RETENTION_DAYS)],
    [SETTING_KEYS.maintenanceMode, "false"],
    [SETTING_KEYS.jobsEnabled, "true"],
    [SETTING_KEYS.marketplaceEnabled, "true"],
    [SETTING_KEYS.datingEnabled, "true"],
    [SETTING_KEYS.datingActive, "true"],
  ];
  for (const [key, value] of defaults) {
    const existing = await prisma.appSetting.findUnique({ where: { key } });
    if (!existing) await prisma.appSetting.create({ data: { key, value } });
  }
  // Phase 3: Dating is live by default. Apply once so existing Phase 1 databases
  // turn Dating on. After that, Admin Controls remain authoritative.
  const phase3Live = await prisma.appSetting.findUnique({ where: { key: "datingPhase3Live" } });
  if (!phase3Live) {
    await writeSetting(SETTING_KEYS.datingEnabled, "true");
    await writeSetting(SETTING_KEYS.datingActive, "true");
    await writeSetting("datingPhase3Live", "true");
  }
  const retention = await prisma.appSetting.findUnique({ where: { key: SETTING_KEYS.photoRetentionDays } });
  if (retention?.value === "2555") {
    await prisma.appSetting.update({
      where: { key: SETTING_KEYS.photoRetentionDays },
      data: { value: String(DEFAULT_PHOTO_RETENTION_DAYS) },
    });
  }
}

export async function listPlatformCategories(opts?: { includeHidden?: boolean; paidJobsOnly?: boolean }) {
  await ensurePlatformDefaults();
  const rows = await prisma.platformCategory.findMany({
    where: opts?.includeHidden ? undefined : { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const categories = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    icon: row.icon,
    group: row.group,
    description: row.description,
    active: row.active,
    sortOrder: row.sortOrder,
  }));
  return opts?.paidJobsOnly ? paidJobCategories(categories) : categories;
}

export async function resolveLiveCategory(value: string) {
  await ensurePlatformDefaults();
  const decoded = decodeURIComponent(value);
  const row =
    (await prisma.platformCategory.findFirst({
      where: { OR: [{ slug: value }, { slug: decoded }, { name: value }, { name: decoded }] },
    })) || null;
  if (row) {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      icon: row.icon,
      group: row.group,
      description: row.description,
      active: row.active,
      sortOrder: row.sortOrder,
    } satisfies LiveCategory;
  }
  const fallback = categoryBySlug(value) || categoryByName(value) || categoryByName(decoded);
  if (!fallback) return null;
  return { ...fallback, active: true, sortOrder: 0 };
}

export async function getPublicSettings() {
  await ensurePlatformDefaults();
  const membershipPriceCents = await getMembershipPriceCents();
  return {
    membershipPriceCents,
    membershipPrice: membershipPriceCents / 100,
    signOffWindowHours: await getSignOffWindowHours(),
    allowNewSignups: await getAllowNewSignups(),
    announcementBanner: await getAnnouncementBanner(),
    categories: await listPlatformCategories({ paidJobsOnly: true }),
    ...(await getPlatformControls()),
  };
}

export function slugifyCategory(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || `category-${Date.now()}`;
}
