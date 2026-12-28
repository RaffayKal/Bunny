import type { User } from "@prisma/client";
import { HttpError } from "./http.js";

export const STAFF_ROLES = ["owner", "admin", "moderator", "support", "finance", "readonly"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const PERMISSIONS = [
  "overview",
  "reports",
  "members",
  "members.write",
  "bookings",
  "bookings.write",
  "services",
  "marketplace",
  "payments",
  "payments.write",
  "messages",
  "dating",
  "settings",
  "audit",
  "staff",
  "support",
  "appeals",
  "broadcast",
  "verification",
  "fraud",
  "automod",
  "reviews",
  "catalog",
  "cms",
  "promos",
  "analytics",
  "health",
  "privacy",
  "alerts",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<StaffRole, Permission[] | "*"> = {
  owner: "*",
  admin: "*",
  moderator: ["overview", "reports", "members", "members.write", "bookings", "bookings.write", "services", "marketplace", "messages", "dating", "appeals", "verification", "fraud", "automod", "reviews", "audit", "alerts"],
  support: ["overview", "members", "support", "appeals", "broadcast", "messages", "audit", "alerts"],
  finance: ["overview", "members", "payments", "payments.write", "promos", "analytics", "health", "audit"],
  readonly: ["overview", "reports", "members", "bookings", "services", "marketplace", "payments", "messages", "dating", "settings", "audit", "support", "appeals", "verification", "fraud", "reviews", "catalog", "cms", "analytics", "health", "privacy", "alerts"],
};

export function staffRoleOf(user: Pick<User, "isAdmin" | "staffRole">): StaffRole | "" {
  if (!user.isAdmin) return "";
  if ((STAFF_ROLES as readonly string[]).includes(user.staffRole)) return user.staffRole as StaffRole;
  return "owner";
}

export function hasPermission(user: Pick<User, "isAdmin" | "staffRole">, permission: Permission) {
  const role = staffRoleOf(user);
  if (!role) return false;
  const allowed = ROLE_PERMISSIONS[role];
  return allowed === "*" || allowed.includes(permission);
}

export function assertPermission(user: Pick<User, "isAdmin" | "staffRole">, permission: Permission) {
  if (!hasPermission(user, permission)) {
    throw new HttpError(403, "Your staff role cannot perform this action", "STAFF_FORBIDDEN");
  }
}

export function isReadOnlyStaff(user: Pick<User, "isAdmin" | "staffRole">) {
  return staffRoleOf(user) === "readonly";
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function permissionForAdminRequest(method: string, path: string): Permission {
  const write = WRITE_METHODS.has(method.toUpperCase());
  if (path.startsWith("/staff")) return "staff";
  if (path.startsWith("/tickets") || path.startsWith("/canned")) return "support";
  if (path.startsWith("/appeals")) return "appeals";
  if (path.startsWith("/notify") || path.startsWith("/broadcasts")) return "broadcast";
  if (path.startsWith("/reviews")) return "reviews";
  if (path.startsWith("/fraud") || path.includes("/watchlist") || path.includes("/tags")) return "fraud";
  if (path.startsWith("/automod")) return "automod";
  if (path.startsWith("/catalog") || path.startsWith("/categories")) return "catalog";
  if (path.startsWith("/cms") || path.startsWith("/email-templates")) return "cms";
  if (path.startsWith("/promos") || path.includes("/membership/")) return "promos";
  if (path.startsWith("/analytics") || path.startsWith("/export")) return "analytics";
  if (path.startsWith("/health")) return "health";
  if (path.startsWith("/privacy") || path.includes("/legal-hold") || path.endsWith("/export")) return "privacy";
  if (path.startsWith("/alerts") || path.startsWith("/views") || path.startsWith("/undo")) return "alerts";
  if (path.startsWith("/handoffs")) return write ? "bookings.write" : "bookings";
  if (path.startsWith("/payouts") || path.startsWith("/chargebacks") || path.startsWith("/finance") || path.startsWith("/payments")) {
    return write ? "payments.write" : "payments";
  }
  if (path.startsWith("/safety") || path.startsWith("/legal") || path.startsWith("/media") || path.startsWith("/sla")) return "reports";
  if (path.startsWith("/growth")) return "catalog";
  if (path.startsWith("/geo") || path.startsWith("/mobile") || path.startsWith("/settings")) return "settings";
  if (path.startsWith("/data-ops") || path.startsWith("/integrations")) return "health";
  if (path.startsWith("/feedback")) return "support";
  if (path.startsWith("/reports")) return "reports";
  if (path.startsWith("/messages")) return "messages";
  if (path.startsWith("/dating")) return "dating";
  if (path.startsWith("/audit")) return "audit";
  if (path.startsWith("/marketplace") || path.startsWith("/listings")) return "marketplace";
  if (path.startsWith("/services")) return "services";
  if (path.startsWith("/bookings") || path.startsWith("/jobs") || path.startsWith("/disputes")) return write ? "bookings.write" : "bookings";
  if (path.startsWith("/members") || path.startsWith("/users") || path.includes("/preview") || path.startsWith("/verifications")) {
    if (path.startsWith("/verifications")) return "verification";
    return write ? "members.write" : "members";
  }
  if (path.startsWith("/timeline") || path.startsWith("/search") || path.startsWith("/control") || path.startsWith("/overview") || path.startsWith("/metrics")) {
    return "overview";
  }
  return write ? "settings" : "overview";
}

export function enforceStaffAccess(user: Pick<User, "isAdmin" | "staffRole">, method: string, path: string) {
  if (WRITE_METHODS.has(method.toUpperCase()) && isReadOnlyStaff(user)) {
    throw new HttpError(403, "Read-only staff cannot change records", "STAFF_FORBIDDEN");
  }
  assertPermission(user, permissionForAdminRequest(method, path));
}
