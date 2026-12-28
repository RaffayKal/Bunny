import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = path.dirname(fileURLToPath(import.meta.url));
const center = readFileSync(path.join(dir, "AdminControlCenter.tsx"), "utf8");
const nav = readFileSync(path.join(dir, "../components/AdminSectionNav.tsx"), "utf8");
const html = readFileSync(path.join(dir, "../../index.html"), "utf8");
const css = readFileSync(path.join(dir, "../styles.css"), "utf8");
const page = readFileSync(path.join(dir, "AdminPage.tsx"), "utf8");
const memberActions = readFileSync(path.join(dir, "../components/AdminMemberActions.tsx"), "utf8");

describe("Control Center QA polish", () => {
  it("keeps the desktop sidebar independently scrollable", () => {
    expect(css).toMatch(/\.admin-nav \{[^}]*max-height: calc\(100vh - 24px\);[^}]*overflow-y: auto;/);
    expect(css).toMatch(/@media \(max-width: 900px\) \{[\s\S]*\.admin-nav \{[^}]*max-height: none;[^}]*overflow-y: visible;/);
  });

  it("scrolls the content panel to the top when switching tabs", () => {
    expect(center).toContain('window.scrollTo({ top: 0, behavior: "smooth" })');
    expect(center).toContain('document.querySelector(".admin-main")?.scrollTo({ top: 0, behavior: "smooth" })');
  });

  it("applies dark mode on the unified Control Center shell", () => {
    expect(center).toContain('className={`admin-shell${dark ? " admin-dark" : ""}`}');
    expect(center).toContain("readStoredTheme");
    expect(html).toContain('src="/theme-init.js"');
    expect(html).not.toContain("<script>\n      (function ()");
  });

  it("uses a grouped dropdown navigator with Overview pinned", () => {
    expect(center).toContain("AdminSectionNav");
    expect(center).toContain('label: "People"');
    expect(center).toContain('label: "Trust & Safety"');
    expect(center).toContain('label: "Commerce"');
    expect(center).toContain('label: "Money"');
    expect(center).toContain('label: "Content"');
    expect(center).toContain('label: "Growth"');
    expect(center).toContain('label: "System"');
    expect(nav).toContain("Filter Control Center sections");
    expect(nav).toContain("pinned");
    expect(center).toContain("bunny_admin_section");
    expect(center).toContain('event.key.toLowerCase() === "k"');
  });

  it("restores Command Center management tabs and actionable overview cards", () => {
    expect(center).toContain('initialTab="overview"');
    expect(center).toContain('id: "users", label: "Users & Members"');
    expect(center).toContain('id: "photos", label: "Photos"');
    expect(center).toContain('id: "disputes", label: "Disputes"');
    expect(center).toContain('id: "escalations", label: "Escalations"');
    expect(center).toContain('id: "helpers", label: "AI Helpers"');
    expect(center).toContain('id: "moderation", label: "Moderation"');
    expect(center).toContain("Resolve");
    expect(center).toContain("Suspend member");
    expect(page).toContain("Grant / Extend Membership (30d)");
    expect(page).toContain("Platform Kill Switches");
    expect(page).toContain("Owner Payout Bank Accounts");
  });

  it("restores the owner shortcuts dock at the bottom for admins", () => {
    expect(center).toContain('aria-label="Owner shortcuts"');
    expect(center).toContain('{ id: "overview" as const, label: "Home" }');
    expect(center).toContain('{ id: "helpers" as const, label: "Helpers" }');
    expect(center).toContain('{ id: "escalations" as const, label: "Tickets" }');
    expect(center).toContain('{ id: "users" as const, label: "Members" }');
    expect(center).toContain('{ id: "settings" as const, label: "Controls" }');
    expect(css).toContain(".admin-shell .owner-os-dock");
    expect(page).toContain('aria-label="Owner shortcuts"');
  });

  it("adds per-member and bulk member actions", () => {
    expect(center).toContain("AdminMemberActions");
    expect(center).toContain("Apply bulk action");
    expect(memberActions).toContain("View profile");
    expect(memberActions).toContain("Preview as user");
    expect(memberActions).toContain("Delete account");
    expect(memberActions).toContain("createPortal");
    expect(memberActions).toContain("menuRef.current?.contains(event.target as Node)");
    expect(memberActions).toContain("preventScroll: true");
    expect(memberActions).toContain("placeMenu()");
    expect(center).toContain("banned={Boolean(selected.banned)}");
    expect(center).toContain('action === "unban"');
    expect(center).toContain("AdminMemberStatus");
    expect(center).toContain("banned={member.banned}");
    expect(page).toContain("AdminMemberStatus");
    expect(page).toContain("banned={item.banned}");
    expect(css).toContain(".admin-member-status.banned");
    expect(css).toContain("html.admin-dark .admin-member-status.banned");
    expect(css).toContain("#fecaca");
    expect(page).toContain("AdminMemberActions");
    expect(css).toContain("position: fixed");
    expect(css).toContain("z-index: 120");
  });
});
