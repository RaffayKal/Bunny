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
  moderator: ["overview", "reports", "members", "members.write", "bookings", "services", "marketplace", "messages", "dating", "appeals", "verification", "fraud", "automod", "reviews", "audit", "alerts"],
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
