import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { JOB_CATEGORY_CATALOG, MARKETPLACE_CATEGORIES } from "@bunny/shared";
import {
  JOB_EDITORIAL_CATEGORIES,
  MARKETPLACE_EDITORIAL_CATEGORIES,
  MARKETPLACE_FALLBACK_IMAGE,
  PET_CARE_EDITORIAL_IMAGE,
  SERVICE_FALLBACK_IMAGE,
  editorialAltForKind,
  editorialForKind,
} from "./editorialCategories";

const editorialDir = join(dirname(fileURLToPath(import.meta.url)), "../../public/editorial");

function editorialFileExists(src: string) {
  return existsSync(join(editorialDir, src.replace("/editorial/", "")));
}

const JOB_IMAGE_BY_SLUG: Record<string, string> = {
  handyman: "/editorial/handyman-repairs.jpg",
  plumbing: "/editorial/plumbing-basics.jpg",
  electrical: "/editorial/electrical-basics.jpg",
  painting: "/editorial/painting-drywall.jpg",
  furniture: "/editorial/furniture-assembly.jpg",
  mounting: "/editorial/mounting-tv.jpg",
  appliance: "/editorial/appliance-setup.jpg",
  "smart-home": "/editorial/smart-home.jpg",
  moving: "/editorial/moving-heavy-lifting.jpg",
  cleaning: "/editorial/home-services.jpg",
  "deep-cleaning": "/editorial/deep-cleaning.jpg",
  organizing: "/editorial/organizing.jpg",
  yard: "/editorial/yard-lawn.jpg",
  junk: "/editorial/snow-junk.jpg",
  "pressure-washing": "/editorial/pressure-washing.jpg",
  "car-wash": "/editorial/car-wash.jpg",
  roadside: "/editorial/roadside-tire.jpg",
  courier: "/editorial/delivery-courier.jpg",
  grocery: "/editorial/groceries-errands.jpg",
  waiting: "/editorial/waiting-line.jpg",
  rides: "/editorial/airport-rides.jpg",
  tech: "/editorial/computer-phone-tech.jpg",
  web: "/editorial/website-social.jpg",
  assistant: "/editorial/virtual-assistant.jpg",
  translation: "/editorial/translation.jpg",
  bookkeeping: "/editorial/bookkeeping.jpg",
  "pet-care": "/editorial/care-lifestyle.jpg",
  babysitting: "/editorial/babysitting.jpg",
  senior: "/editorial/senior-companion.jpg",
  tutoring: "/editorial/tutoring-homework.jpg",
  fitness: "/editorial/fitness.jpg",
  "meal-prep": "/editorial/meal-prep.jpg",
  events: "/editorial/events-creative.jpg",
  photo: "/editorial/camera-tech.jpg",
  music: "/editorial/music-dj.jpg",
  grooming: "/editorial/hair-makeup.jpg",
  dating: "/editorial/dating.jpg",
  other: "/editorial/custom-anything.jpg",
};

const MARKETPLACE_IMAGE_BY_NAME: Record<string, string> = {
  Electronics: "/editorial/marketplace-electronics.jpg",
  Furniture: "/editorial/marketplace.jpg",
  "Vehicles & Parts": "/editorial/marketplace-vehicles-and-parts.jpg",
  "Clothing & Shoes": "/editorial/marketplace-clothing-and-shoes.jpg",
  "Home & Garden": "/editorial/outdoor.jpg",
  "Toys & Games": "/editorial/marketplace-toys-and-games.jpg",
  Collectibles: "/editorial/marketplace-collectibles.jpg",
  "Sports & Outdoors": "/editorial/marketplace-sports-and-outdoors.jpg",
  "Tools & Hardware": "/editorial/marketplace-tools-and-hardware.jpg",
  "Free Stuff": "/editorial/marketplace-free-stuff.jpg",
  Other: "/editorial/marketplace-other.jpg",
};

describe("editorial category photos", () => {
  it("covers every Bunny job and service category with a dedicated image on disk", () => {
    expect(JOB_CATEGORY_CATALOG).toHaveLength(38);
    expect(JOB_EDITORIAL_CATEGORIES).toHaveLength(38);

    for (const category of JOB_CATEGORY_CATALOG) {
      const expected = JOB_IMAGE_BY_SLUG[category.slug];
      expect(expected, `missing expected image for ${category.slug}`).toBeTruthy();
      expect(editorialForKind("job", category.slug)).toBe(expected);
      expect(editorialForKind("job", category.name)).toBe(expected);
      expect(editorialForKind("job", category.name.toUpperCase())).toBe(expected);
      expect(editorialForKind("job", `  ${category.name.toLowerCase()}  `)).toBe(expected);
      expect(editorialForKind("job", category.name, "Unrelated listing title")).toBe(expected);
      expect(editorialAltForKind("job", category.name).length).toBeGreaterThan(12);
      expect(editorialFileExists(expected)).toBe(true);
    }
  });

  it("covers every Bunny marketplace category with a dedicated image on disk", () => {
    expect(MARKETPLACE_CATEGORIES).toHaveLength(11);
    expect(MARKETPLACE_EDITORIAL_CATEGORIES).toHaveLength(11);

    for (const category of MARKETPLACE_CATEGORIES) {
      const expected = MARKETPLACE_IMAGE_BY_NAME[category];
      const mapped = MARKETPLACE_EDITORIAL_CATEGORIES.find((entry) => entry.name === category);
      expect(expected, `missing expected image for ${category}`).toBeTruthy();
      expect(mapped?.image).toBe(expected);
      expect(editorialForKind("listing", category)).toBe(expected);
      expect(editorialForKind("marketplace", category)).toBe(expected);
      expect(editorialForKind("listing", mapped?.slug || "")).toBe(expected);
      expect(editorialForKind("listing", category.toUpperCase())).toBe(expected);
      expect(editorialForKind("listing", category, "Oak dining table")).toBe(expected);
      expect(editorialAltForKind("listing", category).length).toBeGreaterThan(12);
      expect(editorialFileExists(expected)).toBe(true);
    }
  });

  it("keeps job Furniture Assembly distinct from marketplace Furniture", () => {
    expect(editorialForKind("job", "Furniture Assembly")).toBe("/editorial/furniture-assembly.jpg");
    expect(editorialForKind("job", "furniture")).toBe("/editorial/furniture-assembly.jpg");
    expect(editorialForKind("listing", "Furniture")).toBe("/editorial/marketplace.jpg");
    expect(editorialForKind("listing", "furniture")).toBe("/editorial/marketplace.jpg");
    expect(editorialForKind("listing", "Home & Garden")).toBe("/editorial/outdoor.jpg");
    expect(editorialForKind("job", "Home Cleaning")).toBe("/editorial/home-services.jpg");
    expect(editorialForKind("listing", "Other")).toBe("/editorial/marketplace-other.jpg");
    expect(editorialForKind("job", "Custom / Anything Else")).toBe("/editorial/custom-anything.jpg");
  });

  it("matches the reported Job Board regressions and never uses the dog photo as a generic fallback", () => {
    expect(editorialForKind("job", "Handyman & Repairs")).toBe("/editorial/handyman-repairs.jpg");
    expect(editorialForKind("job", "Tutoring & Homework Help")).toBe("/editorial/tutoring-homework.jpg");
    expect(editorialForKind("job", "Pet Care & Dog Walking")).toBe("/editorial/care-lifestyle.jpg");
    expect(editorialForKind("job", "Handyman & Repairs Home & Repairs")).toBe("/editorial/handyman-repairs.jpg");
    expect(editorialForKind("job", "Tutoring & Homework Help Care, Learning & Lifestyle")).toBe("/editorial/tutoring-homework.jpg");
    expect(editorialForKind("job", "Unknown neighborhood favor")).toBe(SERVICE_FALLBACK_IMAGE);
    expect(editorialForKind("job", "")).toBe(SERVICE_FALLBACK_IMAGE);
    expect(editorialForKind("listing", "Mystery crate")).toBe(MARKETPLACE_FALLBACK_IMAGE);
    expect(editorialForKind("listing", "")).toBe(MARKETPLACE_FALLBACK_IMAGE);
    expect(editorialFileExists(SERVICE_FALLBACK_IMAGE)).toBe(true);
    expect(editorialFileExists(MARKETPLACE_FALLBACK_IMAGE)).toBe(true);

    for (const category of JOB_CATEGORY_CATALOG) {
      if (category.slug === "pet-care") continue;
      expect(editorialForKind("job", category.name)).not.toBe(PET_CARE_EDITORIAL_IMAGE);
    }
    for (const category of MARKETPLACE_CATEGORIES) {
      expect(editorialForKind("listing", category)).not.toBe(PET_CARE_EDITORIAL_IMAGE);
    }
    expect(editorialForKind("job", "Unknown neighborhood favor")).not.toBe(PET_CARE_EDITORIAL_IMAGE);
    expect(editorialForKind("listing", "Mystery crate")).not.toBe(PET_CARE_EDITORIAL_IMAGE);
    expect(editorialForKind("job", "Care, Learning & Lifestyle")).not.toBe(PET_CARE_EDITORIAL_IMAGE);
    expect(editorialForKind("job", "Home & Repairs")).not.toBe("/editorial/home-services.jpg");
  });

  it("uses specific title keywords only when the category is unknown", () => {
    expect(editorialForKind("job", "Weekend help", "Need a tutor for algebra homework")).toBe("/editorial/tutoring-homework.jpg");
    expect(editorialForKind("job", "Weekend help", "Walk my dog after school")).toBe("/editorial/care-lifestyle.jpg");
    expect(editorialForKind("listing", "Misc", "Vintage vinyl records")).toBe("/editorial/marketplace-collectibles.jpg");
    expect(editorialForKind("dating")).toBe("/editorial/dating.jpg");
  });
});
