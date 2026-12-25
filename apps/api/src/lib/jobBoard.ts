import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { serializeJob } from "./jobs.js";

const jobInclude = {
  poster: true,
  hiredHelper: true,
  _count: { select: { offers: { where: { status: "pending" } } } },
} as const;

export type JobBoardFilters = {
  county?: string;
  country?: string;
  city?: string;
  category?: string;
  q?: string;
};

function containsInsensitive(value: string) {
  return { contains: value };
}

export async function listJobBoard(filters: JobBoardFilters, viewerId?: string | null) {
  const county = filters.county?.trim() || "";
  const country = filters.country?.trim().toUpperCase() || "";
  const city = filters.city?.trim() || "";
  const category = filters.category?.trim() || "";
  const q = filters.q?.trim() || "";

  const where: Prisma.JobWhereInput = {
    isCustomRequest: true,
    status: "open",
    country: country || undefined,
    city: city ? containsInsensitive(city) : undefined,
    county: county ? containsInsensitive(county) : undefined,
    AND: [
      category
        ? {
            OR: [{ category: containsInsensitive(category) }, { categoryGroup: containsInsensitive(category) }],
          }
        : {},
      q
        ? {
            OR: [
              { title: containsInsensitive(q) },
              { description: containsInsensitive(q) },
              { category: containsInsensitive(q) },
              { categoryGroup: containsInsensitive(q) },
              { city: containsInsensitive(q) },
              { county: containsInsensitive(q) },
            ],
          }
        : {},
    ],
  };

  const [jobs, countyRows] = await Promise.all([
    prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: { createdAt: "desc" },
    }),
    prisma.job.findMany({
      where: { isCustomRequest: true, status: "open", county: { not: "" } },
      select: { county: true },
      distinct: ["county"],
      orderBy: { county: "asc" },
    }),
  ]);

  const needle = county.toLowerCase();
  const matched = needle
    ? jobs.filter((job) => job.county.toLowerCase().includes(needle))
    : jobs;

  return {
    jobs: await Promise.all(matched.map((job) => serializeJob(job, viewerId))),
    counties: countyRows.map((row) => row.county).filter(Boolean),
  };
}
