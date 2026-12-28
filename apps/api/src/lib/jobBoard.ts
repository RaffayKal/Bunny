import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { serializeJob } from "./jobs.js";
import { sortJobsByBudget } from "./budgetSort.js";
import { applyDistance, parseViewerGeo, pointFromRecord } from "./geo.js";
import { listBoardServices } from "./helpers.js";

const jobInclude = {
  poster: true,
  hiredHelper: true,
  _count: { select: { offers: { where: { status: "pending" } } } },
} as const;

export type JobBoardSort = "newest" | "highest_budget" | "lowest_budget";

export type JobBoardFilters = {
  county?: string;
  country?: string;
  city?: string;
  category?: string;
  q?: string;
  sort?: string;
  lat?: string;
  lng?: string;
  radiusMiles?: string;
};

export function normalizeJobSort(value?: string): JobBoardSort {
  if (value === "highest_budget" || value === "lowest_budget" || value === "newest") return value;
  return "newest";
}

function containsInsensitive(value: string) {
  return { contains: value };
}

export async function listJobBoard(
  filters: JobBoardFilters,
  viewerId?: string | null,
  opts?: { isAdmin?: boolean },
) {
  const county = filters.county?.trim() || "";
  const country = filters.country?.trim().toUpperCase() || "";
  const city = filters.city?.trim() || "";
  const category = filters.category?.trim() || "";
  const q = filters.q?.trim() || "";
  const sort = normalizeJobSort(filters.sort);

  const where: Prisma.JobWhereInput = {
    isCustomRequest: true,
    status: "open",
    hiddenFromPublic: false,
    country: country || undefined,
    city: city ? containsInsensitive(city) : undefined,
    county: county ? containsInsensitive(county) : undefined,
    NOT: [{ category: "Dating" }],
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

  const [jobs, countyRows, services] = await Promise.all([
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
    listBoardServices({
      country,
      city,
      category,
      q,
      sort,
      lat: filters.lat,
      lng: filters.lng,
      radiusMiles: filters.radiusMiles,
    }),
  ]);

  const needle = county.toLowerCase();
  const matched = needle
    ? jobs.filter((job) => job.county.toLowerCase().includes(needle))
    : jobs;
  const ordered =
    sort === "highest_budget"
      ? sortJobsByBudget(matched, "desc")
      : sort === "lowest_budget"
        ? sortJobsByBudget(matched, "asc")
        : matched;
  const viewerGeo = parseViewerGeo({ lat: filters.lat, lng: filters.lng, radiusMiles: filters.radiusMiles });
  const serialized = await Promise.all(ordered.map((job) => serializeJob(job, viewerId, opts)));
  const jobsWithDistance = applyDistance(
    serialized.map((job, index) => ({ job, record: ordered[index]! })),
    viewerGeo,
    (item) => pointFromRecord(item.record) || pointFromRecord(item.record.poster),
  );

  return {
    jobs: jobsWithDistance.map((item) => ({ ...item.job, distanceMiles: item.distanceMiles })),
    counties: countyRows.map((row) => row.county).filter(Boolean),
    services,
  };
}
