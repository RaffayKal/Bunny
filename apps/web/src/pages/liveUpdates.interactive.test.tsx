/** @vitest-environment jsdom */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@bunny/shared";
import { AuthProvider } from "../lib/auth";
import { LocationProvider } from "../lib/location";
import { PlatformControlsProvider, usePlatformControls } from "../lib/platformControls";
import { ToastProvider } from "../lib/toast";
import { ProfilePage } from "./ProfilePage";
import { JobBoardPage } from "./JobBoardPage";
import { AdminPage } from "./AdminPage";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
}

function helperUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: "helper-1",
    name: "Maya Chen",
    country: "US",
    city: "Austin",
    postalCode: "78704",
    bio: "Local helper",
    skills: ["Lawn Care"],
    membershipActive: true,
    averageRating: 5,
    reviewCount: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
    offerServices: true,
    availability: "Weekends",
    serviceExperience: "Yard work",
    currency: "USD",
    availableToday: false,
    bringsOwnTools: false,
    hasTruckVan: false,
    reliabilityPercent: 100,
    completedJobsCount: 2,
    avgResponseMinutes: 12,
    topBunny: false,
    noShowCount: 0,
    helperCancelCount: 0,
    email: "maya@bunny.app",
    isAdmin: false,
    membershipStatus: "active",
    membershipExpiresAt: null,
    membershipSource: "demo",
    hasPaymentMethod: true,
    payoutAccountStatus: "none",
    payoutCashtag: "",
    payoutBankNickname: "",
    payoutBankName: "",
    payoutAccountType: "",
    payoutLast4: "",
    payoutCountry: "",
    payoutRail: "",
    emailVerified: true,
    verifiedBadge: false,
    backgroundCheckedBadge: false,
    backgroundCheckStatus: "none",
    notifyEmail: true,
    notifyInApp: true,
    services: [
      {
        id: "svc-1",
        category: "Lawn Care",
        title: "Lawn Care",
        description: "",
        isCustom: false,
        categoryGroup: "Home & Repairs",
        rateType: "hourly",
        rateAmount: 30,
        currency: "USD",
        experience: "",
      },
    ],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function walkFiles(dir: string, files: string[] = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walkFiles(full, files);
    else if (/\.(ts|tsx)$/.test(entry)) files.push(full);
  }
  return files;
}

describe("live no-refresh updates", () => {
  let container: HTMLDivElement;
  let root: Root;
  let currentUser: SessionUser;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: memoryStorage(), configurable: true });
    localStorage.setItem("bunny_token", "test-token");
    currentUser = helperUser();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function renderApp(page: ReturnType<typeof createElement>, route = "/") {
    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: [route] },
          createElement(
            AuthProvider,
            null,
            createElement(
              LocationProvider,
              null,
              createElement(PlatformControlsProvider, null, createElement(ToastProvider, null, page)),
            ),
          ),
        ),
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("does not call window.location.reload anywhere in the web app", () => {
    const offenders = walkFiles(rootDir)
      .filter((file) => !file.endsWith(".test.ts") && !file.endsWith(".test.tsx"))
      .filter((file) => readFileSync(file, "utf8").includes("location.reload"));
    expect(offenders).toEqual([]);
  });

  it("toggles Offer Services immediately and updates AuthContext without a reload", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/api/auth/me")) return jsonResponse({ user: currentUser });
      if (url.includes("/api/meta")) {
        return jsonResponse({
          categories: [{ slug: "lawn-care", name: "Lawn Care", icon: "🌿", group: "Home & Repairs", description: "Yard work" }],
          datingEnabled: true,
          datingActive: true,
        });
      }
      if (url.includes("/api/verification/status")) {
        return jsonResponse({ verified: false, status: "none", submissionId: null, rejectionReason: null });
      }
      if (url.includes("/api/users/me/settings") && method === "PATCH") {
        const body = JSON.parse(String(init?.body || "{}")) as { offerServices?: boolean };
        currentUser = { ...currentUser, offerServices: Boolean(body.offerServices) };
        return jsonResponse({ user: currentUser });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderApp(createElement(ProfilePage), "/profile");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const offerToggle = Array.from(container.querySelectorAll("label")).find((label) => label.textContent?.includes("Offer Services"))?.querySelector("input");
    expect(offerToggle).toBeTruthy();
    expect((offerToggle as HTMLInputElement).checked).toBe(true);

    await act(async () => {
      (offerToggle as HTMLInputElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock.mock.calls.some(([input, init]) => String(input).includes("/api/users/me/settings") && (init?.method || "GET").toUpperCase() === "PATCH")).toBe(true);
    expect(container.textContent).toContain("Offer Services is off");
    expect(currentUser.offerServices).toBe(false);
  });

  it("adds and deletes a custom service immediately from the profile", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/api/auth/me")) return jsonResponse({ user: currentUser });
      if (url.includes("/api/meta")) {
        return jsonResponse({ categories: [], datingEnabled: true, datingActive: true });
      }
      if (url.includes("/api/verification/status")) {
        return jsonResponse({ verified: false, status: "none", submissionId: null, rejectionReason: null });
      }
      if (url.includes("/api/users/me/custom-services") && method === "POST") {
        currentUser = {
          ...currentUser,
          offerServices: true,
          services: [
            ...currentUser.services,
            {
              id: "custom-1",
              category: "Other",
              title: "Piano moving",
              description: "I can move a piano carefully.",
              isCustom: true,
              categoryGroup: "Moving & Hauling",
              rateType: "flat",
              rateAmount: 80,
              currency: "USD",
              experience: "",
            },
          ],
        };
        return jsonResponse({ user: currentUser });
      }
      if (url.includes("/api/users/me/custom-services/custom-1") && method === "DELETE") {
        currentUser = { ...currentUser, services: currentUser.services.filter((service) => service.id !== "custom-1") };
        return jsonResponse({ user: currentUser });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderApp(createElement(ProfilePage), "/profile");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const title = container.querySelector('input[required][minlength="3"], input[minLength="3"]') as HTMLInputElement | null;
    const description = Array.from(container.querySelectorAll("textarea")).find((item) => item.required && Number(item.minLength) === 10) as HTMLTextAreaElement | undefined;
    expect(title).toBeTruthy();
    expect(description).toBeTruthy();

    await act(async () => {
      const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      const setArea = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setInput?.call(title, "Piano moving");
      title!.dispatchEvent(new Event("input", { bubbles: true }));
      setArea?.call(description, "I can move a piano carefully.");
      description!.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const addButton = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Add custom service");
    await act(async () => {
      addButton?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain("Piano moving");

    const deleteButton = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Delete");
    await act(async () => {
      deleteButton?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).not.toContain("I can move a piano carefully.");
  });

  it("applies Job Board filters immediately and ignores a slower stale response", async () => {
    let resolveSlow: ((value: Response) => void) | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) return jsonResponse({ user: currentUser });
      if (url.includes("/api/meta")) {
        return jsonResponse({
          categories: [
            { slug: "lawn-care", name: "Lawn Care", icon: "🌿", group: "Home & Repairs", description: "Yard work" },
            { slug: "moving-help", name: "Moving Help", icon: "📦", group: "Moving & Hauling", description: "Moves" },
          ],
          datingEnabled: true,
        });
      }
      if (url.includes("/api/jobs/board")) {
        if (url.includes("category=Lawn")) {
          return await new Promise<Response>((resolve) => {
            resolveSlow = resolve;
          });
        }
        if (url.includes("category=Moving")) {
          return jsonResponse({
            jobs: [{ id: "job-fast", title: "Fast moving job", category: "Moving Help", poster: { id: "other", name: "Alex" }, budgetAmount: 80, currency: "USD", country: "US", city: "Austin", budgetType: "flat" }],
            counties: [],
            services: [],
          });
        }
        return jsonResponse({ jobs: [], counties: [], services: [] });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderApp(createElement(JobBoardPage), "/job-board");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const lawn = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Lawn Care");
    const moving = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Moving Help");
    expect(lawn).toBeTruthy();
    expect(moving).toBeTruthy();

    await act(async () => {
      lawn?.click();
    });
    await act(async () => {
      moving?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("Fast moving job");

    await act(async () => {
      resolveSlow?.(jsonResponse({
        jobs: [{ id: "job-slow", title: "Stale lawn job", category: "Lawn Care", poster: { id: "other", name: "Alex" }, budgetAmount: 40, currency: "USD", country: "US", city: "Austin", budgetType: "flat" }],
        counties: [],
        services: [],
      }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("Fast moving job");
    expect(container.textContent).not.toContain("Stale lawn job");
  });

  it("propagates the admin Dating toggle into global app settings without a reload", async () => {
    currentUser = helperUser({ id: "admin-1", name: "Bunny Admin", email: "admin@bunny.app", isAdmin: true });
    let datingEnabled = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/api/auth/me")) return jsonResponse({ user: currentUser });
      if (url.includes("/api/meta")) {
        return jsonResponse({ datingEnabled, datingActive: true, jobsEnabled: true, marketplaceEnabled: true, maintenanceMode: false, categories: [] });
      }
      if (url.includes("/api/admin/overview")) {
        return jsonResponse({
          totals: { totalUsers: 1, activeMembers: 1, membershipRevenue: 0, escrowHeld: 0, pendingVerifications: 0, bookings: { open: 0, inProgress: 0, awaitingSignoff: 0, completed: 0, disputed: 0 } },
          activity: [],
        });
      }
      if (url.includes("/api/admin/verifications")) {
        return jsonResponse({ submissions: [], pendingCount: 0, approvedCount: 0, rejectedCount: 0 });
      }
      if (url.includes("/api/admin/settings") && method === "PUT") {
        const body = JSON.parse(String(init?.body || "{}")) as { datingEnabled?: boolean };
        if (typeof body.datingEnabled === "boolean") datingEnabled = body.datingEnabled;
        return jsonResponse({ ok: true });
      }
      if (url.includes("/api/admin/settings")) {
        return jsonResponse({
          settings: {
            membershipPriceCents: 99,
            signOffWindowHours: 48,
            allowNewSignups: true,
            announcementBanner: "",
            photoRetentionDays: 180,
            maintenanceMode: false,
            jobsEnabled: true,
            marketplaceEnabled: true,
            datingEnabled,
            datingActive: true,
          },
          categories: [],
          ownerPayouts: { banks: [], payouts: { availableBalance: 0, totalRevenue: 0, totalPaidOut: 0, history: [] }, stripeEnabled: false, demoEnabled: true, stripeDashboardUrl: null, vault: { heldInVault: 0, totalCollected: 0, totalWithdrawnToBank: 0, holdPayoutsInVault: false, holdLocked: false, hasPrimaryBank: false, ledger: [] } },
        });
      }
      if (url.includes("/api/notifications")) return jsonResponse({ count: 0, items: [] });
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    function DatingFlag() {
      const { datingEnabled: enabled } = usePlatformControls();
      return createElement("div", { "data-testid": "dating-flag" }, enabled ? "Dating shown" : "Dating hidden");
    }

    await renderApp(
      createElement("div", null, createElement(DatingFlag), createElement(AdminPage)),
      "/admin",
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const settingsTab = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Settings" || button.textContent?.includes("Settings"));
    await act(async () => {
      settingsTab?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("Dating shown");
    const toggle = container.querySelector('[aria-label="Hide Dating"]') as HTMLButtonElement | null;
    expect(toggle).toBeTruthy();
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    const confirm = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Confirm Dating change");
    expect(confirm).toBeTruthy();
    await act(async () => {
      confirm?.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain("Dating hidden");
    expect(datingEnabled).toBe(false);
  });
});
