import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { OfferedServiceListing } from "@bunny/shared";
import { JobBoardServices } from "./JobBoardServices";

function listing(overrides: Omit<Partial<OfferedServiceListing>, "helper"> & { helper?: Partial<OfferedServiceListing["helper"]> } = {}): OfferedServiceListing {
  return {
    id: "svc-1",
    category: "Handyman & Repairs",
    title: "Handyman & Repairs",
    description: "",
    isCustom: false,
    categoryGroup: "Home & Repairs",
    rateType: "hourly",
    rateAmount: 30,
    currency: "USD",
    experience: "",
    distanceMiles: null,
    ...overrides,
    helper: {
      id: "helper-1",
      name: "Free Helper",
      country: "US",
      city: "",
      postalCode: "",
      bio: "",
      skills: ["Handyman & Repairs"],
      membershipActive: false,
      averageRating: null,
      reviewCount: 0,
      createdAt: "2026-12-26T00:00:00.000Z",
      offerServices: true,
      availability: "",
      serviceExperience: "",
      currency: "USD",
      availableToday: false,
      bringsOwnTools: false,
      hasTruckVan: false,
      reliabilityPercent: 100,
      completedJobsCount: 0,
      avgResponseMinutes: 12,
      topBunny: false,
      noShowCount: 0,
      helperCancelCount: 0,
      services: [],
      matchedService: null,
      ...overrides.helper,
    },
  };
}

function render(services: OfferedServiceListing[]) {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(JobBoardServices, { services, catalog: [{ slug: "handyman", name: "Handyman & Repairs", icon: "🛠️", group: "Home & Repairs", description: "" }] })),
  );
}

describe("Job Board offered services", () => {
  it("shows a free helper listing even when the helper has no city", () => {
    const html = render([listing()]);
    expect(html).toContain("Helper services");
    expect(html).toContain("Handyman &amp; Repairs");
    expect(html).toContain("Free Helper");
    expect(html).toContain("Offered service");
    expect(html).toContain("United States");
    expect(html).toContain("/helpers/helper-1?service=svc-1&amp;category=handyman");
    expect(html).toContain("View helper");
    expect(html).toContain("/editorial/handyman-repairs.jpg");
    expect(html).not.toContain("/editorial/home-services.jpg");
    expect(html).not.toContain("/editorial/care-lifestyle.jpg");
  });

  it("keeps helper services visible when there are no open jobs on the board", () => {
    const html = render([
      listing({
        id: "svc-2",
        category: "Tutoring & Homework Help",
        title: "Tutoring & Homework Help",
        helper: { id: "helper-2", name: "Paid Helper", city: "Catonsville", membershipActive: true },
      }),
    ]);
    expect(html).toContain("Tutoring &amp; Homework Help");
    expect(html).toContain("Paid Helper");
    expect(html).toContain("Catonsville");
    expect(html).not.toContain("No helper services match those filters");
    expect(html).toContain("/editorial/tutoring-homework.jpg");
    expect(html).not.toContain("/editorial/care-lifestyle.jpg");
  });
});
