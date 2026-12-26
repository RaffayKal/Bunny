import { MEMBERSHIP_DAYS } from "@bunny/shared";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { writeAuditLog } from "./audit.js";
import { deleteDatingProfileAsAdmin } from "./adminCommunity.js";
import { permanentlyDeleteJob, permanentlyDeleteMarketplaceListing } from "./adminDeletion.js";
import { sendOwnerBroadcast, type BroadcastAudience } from "./broadcast.js";
import { HttpError } from "./http.js";
import { listOpsEscalations, replyOpsEscalation, type OpsStatus } from "./ops.js";
import { refundJobPayment, releaseJobPayment } from "./payments.js";
import { releaseDisputeLegalHolds } from "./photos.js";
import {
  SETTING_KEYS,
  getAllowNewSignups,
  getAnnouncementBanner,
  getDatingActive,
  getDatingEnabled,
  getJobsEnabled,
  getMaintenanceMode,
  getMarketplaceEnabled,
  getMembershipPriceCents,
  getPhotoRetentionDays,
  getSignOffWindowHours,
  writeSetting,
} from "./settings.js";
import { runAssist } from "./ai/router.js";
import { isMembershipActive } from "./users.js";

export const OWNER_HELPERS = [
  "chief",
  "ops",
  "moderation",
  "members",
  "broadcast",
] as const;

export type OwnerHelperId = (typeof OWNER_HELPERS)[number];

export const OWNER_HELPER_LABELS: Record<OwnerHelperId, string> = {
  chief: "All-in-One Chief of Staff",
  ops: "Ops & Escalations Helper",
  moderation: "Moderation & Safety Helper",
  members: "Members & Payments Helper",
  broadcast: "Broadcast & Growth Helper",
};

export type OwnerActionPlan = {
  action: string;
  summary: string;
  params: Record<string, unknown>;
  requiresApproval: true;
};

export type OwnerAssistantResult = {
  helper: OwnerHelperId;
  helperLabel: string;
  reply: string;
  kind: "read" | "write_plan" | "chat";
  provider: "grok" | "parser";
  results?: unknown;
  plan?: OwnerActionPlan;
};

const READ_ACTIONS = new Set([
  "overview",
  "recent_signups",
  "search_user",
  "list_escalations",
  "list_disputes",
  "list_jobs",
  "list_listings",
  "list_dating_reports",
  "read_settings",
  "read_audit",
]);

const WRITE_ACTIONS = new Set([
  "grant_membership",
  "revoke_membership",
  "verify_user",
  "unverify_user",
  "suspend_user",
  "ban_user",
  "unsuspend_user",
  "unban_user",
  "promote_admin",
  "demote_admin",
  "reply_escalation",
  "toggle_setting",
  "update_setting",
  "remove_listing",
  "remove_job",
  "remove_dating_profile",
  "cancel_booking",
  "refund_booking",
  "release_booking",
  "resolve_dispute",
  "preview_broadcast",
  "send_broadcast",
]);

type ParsedIntent = {
  kind: "read" | "write" | "chat";
  action: string;
  params: Record<string, unknown>;
  reply?: string;
};

function asHelper(value: unknown): OwnerHelperId {
  return OWNER_HELPERS.find((helper) => helper === value) || "chief";
}

function extractEmail(text: string) {
  return text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]?.toLowerCase() || "";
}

function extractId(text: string) {
  return text.match(/\b(c[a-z0-9]{20,}|[a-z0-9]{16,})\b/i)?.[1] || "";
}

function extractQuoted(text: string) {
  return text.match(/["“](.+?)["”]/)?.[1]?.trim() || "";
}

async function findUser(query: string) {
  const q = query.trim();
  if (!q) return null;
  const byId = await prisma.user.findUnique({ where: { id: q } });
  if (byId) return byId;
  const byEmail = await prisma.user.findUnique({ where: { email: q.toLowerCase() } });
  if (byEmail) return byEmail;
  return prisma.user.findFirst({
    where: { OR: [{ email: { contains: q } }, { name: { contains: q } }] },
    orderBy: { createdAt: "desc" },
  });
}

function serializeUserLite(user: {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  suspended: boolean;
  membershipStatus: string;
  membershipExpiresAt: Date | null;
  verifiedBadge: boolean;
  city: string;
  country: string;
  createdAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isAdmin: user.isAdmin,
    suspended: user.suspended,
    membershipStatus: user.membershipStatus,
    membershipActive: isMembershipActive(user),
    verifiedBadge: user.verifiedBadge,
    city: user.city,
    country: user.country,
    createdAt: user.createdAt.toISOString(),
  };
}

export function parseOwnerCommand(message: string, helper: OwnerHelperId = "chief"): ParsedIntent {
  const text = message.trim();
  const lower = text.toLowerCase();
  const email = extractEmail(text);
  const id = extractId(text);
  const quoted = extractQuoted(text);

  if (/\b(overview|metrics|dashboard|platform stats|how many users)\b/.test(lower)) {
    return { kind: "read", action: "overview", params: {} };
  }
  if (/\b(recent signups?|new users|latest members)\b/.test(lower)) {
    return { kind: "read", action: "recent_signups", params: {} };
  }
  if (/\b(open escalations?|list tickets|escalation queue)\b/.test(lower) || (helper === "ops" && /\bescalat/.test(lower) && !/\breply\b/.test(lower))) {
    return { kind: "read", action: "list_escalations", params: {} };
  }
  if (/\b(open disputes?|list disputes)\b/.test(lower)) {
    return { kind: "read", action: "list_disputes", params: {} };
  }
  if (/\b(recent jobs|list jobs|recent bookings)\b/.test(lower)) {
    return { kind: "read", action: "list_jobs", params: {} };
  }
  if (/\b(marketplace listings|recent listings|list listings)\b/.test(lower)) {
    return { kind: "read", action: "list_listings", params: {} };
  }
  if (/\b(dating reports|list dating reports)\b/.test(lower)) {
    return { kind: "read", action: "list_dating_reports", params: {} };
  }
  if (/\b(kill switches?|platform settings|current settings|read settings)\b/.test(lower)) {
    return { kind: "read", action: "read_settings", params: {} };
  }
  if (/\b(audit log|recent audit)\b/.test(lower)) {
    return { kind: "read", action: "read_audit", params: {} };
  }
  if (/\b(find|search|inspect|lookup|look up)\b/.test(lower) && (email || id || /\buser\b/.test(lower))) {
    const query = email || id || text.replace(/.*\b(?:user|member)\b/i, "").trim();
    return { kind: "read", action: "search_user", params: { query } };
  }
  if (email && /\b(who is|show user|inspect)\b/.test(lower)) {
    return { kind: "read", action: "search_user", params: { query: email } };
  }

  if (/\bgrant membership\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "grant_membership", params: { user: email || id } };
  }
  if (/\brevoke membership\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "revoke_membership", params: { user: email || id } };
  }
  if (/\bunverify\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "unverify_user", params: { user: email || id } };
  }
  if (/\bverify\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "verify_user", params: { user: email || id } };
  }
  if (/\bunban\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "unban_user", params: { user: email || id } };
  }
  if (/\bunsuspend\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "unsuspend_user", params: { user: email || id } };
  }
  if (/\bban\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "ban_user", params: { user: email || id, reason: quoted || "Banned by owner" } };
  }
  if (/\bsuspend\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "suspend_user", params: { user: email || id, reason: quoted || "Suspended by owner" } };
  }
  if (/\b(promote|make).{0,20}\badmin\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "promote_admin", params: { user: email || id } };
  }
  if (/\b(demote|remove).{0,20}\badmin\b/.test(lower) && (email || id)) {
    return { kind: "write", action: "demote_admin", params: { user: email || id } };
  }

  if (/\breply\b/.test(lower) && (id || /\bticket\b/.test(lower))) {
    const ticketId = id || text.match(/ticket\s+#?([a-z0-9]+)/i)?.[1] || "";
    const replyText = quoted || text.split(/reply(?:\s+to)?(?:\s+ticket)?\s+#?[a-z0-9]+\s*[:\-]?\s*/i)[1]?.trim() || "";
    return {
      kind: "write",
      action: "reply_escalation",
      params: { ticketId, message: replyText, status: /\bresolve\b/.test(lower) ? "resolved" : undefined },
    };
  }

  if (/\bmaintenance\b/.test(lower)) {
    const on = !/\b(off|disable|end|stop)\b/.test(lower);
    return { kind: "write", action: "toggle_setting", params: { key: "maintenanceMode", value: on } };
  }
  if (/\b(pause|disable|stop)\b.{0,16}\bjobs?\b/.test(lower) || /\bjobs? (off|paused)\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "jobsEnabled", value: false } };
  }
  if (/\b(resume|enable|unpause)\b.{0,16}\bjobs?\b/.test(lower) || /\bjobs? (on|live)\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "jobsEnabled", value: true } };
  }
  if (/\b(pause|disable)\b.{0,20}\bmarketplace\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "marketplaceEnabled", value: false } };
  }
  if (/\b(resume|enable)\b.{0,20}\bmarketplace\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "marketplaceEnabled", value: true } };
  }
  if (/\b(hide|conceal)\b.{0,16}\bdating\b/.test(lower) || /\bdating (hidden|off|phase 1)\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "datingEnabled", value: false } };
  }
  if (/\b(show|unhide)\b.{0,16}\bdating\b/.test(lower) || /\bdating (shown|visible|phase 3)\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "datingEnabled", value: true } };
  }
  if (/\b(pause|disable|stop)\b.{0,16}\bdating\b/.test(lower) || /\bdating (paused)\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "datingActive", value: false } };
  }
  if (/\b(resume|enable|unpause)\b.{0,16}\bdating\b/.test(lower) || /\bdating (live|on)\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "datingActive", value: true } };
  }
  if (/\b(block|stop|disable).{0,16}signups?\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "allowNewSignups", value: false } };
  }
  if (/\b(allow|enable).{0,16}signups?\b/.test(lower)) {
    return { kind: "write", action: "toggle_setting", params: { key: "allowNewSignups", value: true } };
  }
  if (/\b(announcement|banner)\b/.test(lower)) {
    const banner = quoted || text.replace(/.*\b(?:announcement|banner)\b[:\s]*/i, "").trim();
    return { kind: "write", action: "update_setting", params: { key: "announcementBanner", value: banner } };
  }
  const priceMatch = lower.match(/membership price(?:\s+to)?\s+(\d+)/);
  if (priceMatch) {
    return { kind: "write", action: "update_setting", params: { key: "membershipPriceCents", value: Number(priceMatch[1]) } };
  }

  if (/\b(remove|delete)\b.{0,20}\b(listing|marketplace)\b/.test(lower) && id) {
    return { kind: "write", action: "remove_listing", params: { listingId: id } };
  }
  if (/\b(remove|delete)\b.{0,16}\bjob\b/.test(lower) && id) {
    return { kind: "write", action: "remove_job", params: { jobId: id } };
  }
  if (/\b(remove|delete|hide)\b.{0,24}\bdating\b/.test(lower) && id) {
    return { kind: "write", action: "remove_dating_profile", params: { profileId: id } };
  }
  if (/\b(cancel|refund)\b.{0,16}\b(booking|payment|job)\b/.test(lower) && id) {
    return { kind: "write", action: /\brefund\b/.test(lower) ? "refund_booking" : "cancel_booking", params: { bookingId: id } };
  }
  if (/\brelease\b.{0,16}\b(booking|payment)\b/.test(lower) && id) {
    return { kind: "write", action: "release_booking", params: { bookingId: id } };
  }
  if (/\bresolve dispute\b/.test(lower) && id) {
    const disputeAction = /\brefund\b/.test(lower) ? "full_refund" : "release";
    return { kind: "write", action: "resolve_dispute", params: { disputeId: id, action: disputeAction } };
  }

  if (/\b(preview|count).{0,20}\bbroadcast\b/.test(lower) || /\bbroadcast preview\b/.test(lower)) {
    return {
      kind: "write",
      action: "preview_broadcast",
      params: {
        audience: /\bactive members?\b/.test(lower) ? "active_members" : "all_users",
        subject: quoted || "Bunny update",
        message: text,
      },
    };
  }
  if (/\b(send|broadcast)\b/.test(lower) && /\b(all users|active members|broadcast)\b/.test(lower)) {
    const subject = quoted || "Bunny update";
    const body = text.includes(":") ? text.split(":").slice(1).join(":").trim() : text;
    return {
      kind: "write",
      action: "send_broadcast",
      params: {
        audience: /\bactive members?\b/.test(lower) ? "active_members" : "all_users",
        subject,
        message: body || text,
      },
    };
  }

  return {
    kind: "chat",
    action: "help",
    params: {},
    reply:
      "I can show overview metrics, search members, list escalations or disputes, and prepare write actions such as granting membership, pausing jobs, or sending a broadcast. Write actions always wait for Approve & Run.",
  };
}

function parseJsonIntent(raw: string): ParsedIntent | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as Partial<ParsedIntent>;
    if (!parsed.action || !parsed.kind) return null;
    if (parsed.kind !== "read" && parsed.kind !== "write" && parsed.kind !== "chat") return null;
    return {
      kind: parsed.kind,
      action: String(parsed.action),
      params: parsed.params && typeof parsed.params === "object" ? parsed.params as Record<string, unknown> : {},
      reply: parsed.reply ? String(parsed.reply) : undefined,
    };
  } catch {
    return null;
  }
}

async function classifyWithGrok(message: string, helper: OwnerHelperId): Promise<ParsedIntent | null> {
  if (!env.xaiApiKey) return null;
  const result = await runAssist({
    mode: "chat",
    prompt: message,
    allowGrok: true,
    forceProvider: "grok",
    fallbackReply: "",
    systemPrompt: `You are the Bunny Owner Command Center assistant (${OWNER_HELPER_LABELS[helper]}).
Return ONLY JSON with keys kind, action, params, reply.
kind is read, write, or chat.
Read actions: overview, recent_signups, search_user, list_escalations, list_disputes, list_jobs, list_listings, list_dating_reports, read_settings, read_audit.
Write actions: grant_membership, revoke_membership, verify_user, unverify_user, suspend_user, ban_user, unsuspend_user, unban_user, promote_admin, demote_admin, reply_escalation, toggle_setting, update_setting, remove_listing, remove_job, remove_dating_profile, cancel_booking, refund_booking, release_booking, resolve_dispute, preview_broadcast, send_broadcast.
Never execute writes yourself. Keep reply short.`,
  });
  if (result.provider !== "grok") return null;
  return parseJsonIntent(result.reply);
}

async function runRead(action: string, params: Record<string, unknown>) {
  if (action === "overview") {
    const [totalUsers, activeMembers, openDisputes, openEscalations, openJobs] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { membershipStatus: "active" } }),
      prisma.dispute.count({ where: { status: "open" } }),
      prisma.opsEscalation.count({ where: { status: "open" } }),
      prisma.job.count({ where: { status: { in: ["open", "pending_acceptance", "hired", "in_progress"] } } }),
    ]);
    return { totalUsers, activeMembers, openDisputes, openEscalations, openJobs };
  }
  if (action === "recent_signups") {
    const users = await prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 8 });
    return { users: users.map(serializeUserLite) };
  }
  if (action === "search_user") {
    const user = await findUser(String(params.query || params.user || ""));
    if (!user) throw new HttpError(404, "No matching member found");
    return { user: serializeUserLite(user) };
  }
  if (action === "list_escalations") {
    return listOpsEscalations({ status: "open" });
  }
  if (action === "list_disputes") {
    const disputes = await prisma.dispute.findMany({
      where: { status: "open" },
      include: { job: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return {
      disputes: disputes.map((item) => ({
        id: item.id,
        jobId: item.jobId,
        jobTitle: item.job.title,
        reason: item.reason,
        status: item.status,
      })),
    };
  }
  if (action === "list_jobs") {
    const jobs = await prisma.job.findMany({ orderBy: { createdAt: "desc" }, take: 12 });
    return { jobs: jobs.map((job) => ({ id: job.id, title: job.title, status: job.status, city: job.city })) };
  }
  if (action === "list_listings") {
    const listings = await prisma.marketplaceListing.findMany({ orderBy: { createdAt: "desc" }, take: 12 });
    return { listings: listings.map((item) => ({ id: item.id, title: item.title, status: item.status, city: item.city })) };
  }
  if (action === "list_dating_reports") {
    const reports = await prisma.datingReport.findMany({
      where: { status: "open" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return { reports };
  }
  if (action === "read_settings") {
    return {
      settings: {
        membershipPriceCents: await getMembershipPriceCents(),
        signOffWindowHours: await getSignOffWindowHours(),
        allowNewSignups: await getAllowNewSignups(),
        announcementBanner: await getAnnouncementBanner(),
        photoRetentionDays: await getPhotoRetentionDays(),
        maintenanceMode: await getMaintenanceMode(),
        jobsEnabled: await getJobsEnabled(),
        marketplaceEnabled: await getMarketplaceEnabled(),
        datingEnabled: await getDatingEnabled(),
        datingActive: await getDatingActive(),
      },
    };
  }
  if (action === "read_audit") {
    const logs = await prisma.adminAuditLog.findMany({
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      take: 12,
    });
    return {
      logs: logs.map((log) => ({
        id: log.id,
        action: log.action,
        details: log.details,
        createdAt: log.createdAt.toISOString(),
        actor: log.actor.email,
      })),
    };
  }
  throw new HttpError(400, "Unknown read action");
}

function planSummary(action: string, params: Record<string, unknown>) {
  const target = String(params.user || params.ticketId || params.listingId || params.jobId || params.bookingId || params.disputeId || params.profileId || params.key || "");
  return `${action.replaceAll("_", " ")}${target ? ` · ${target}` : ""}`;
}

async function requireUser(params: Record<string, unknown>) {
  const user = await findUser(String(params.user || params.query || params.email || params.userId || ""));
  if (!user) throw new HttpError(404, "User not found");
  return user;
}

export async function executeOwnerWrite(opts: {
  adminId: string;
  action: string;
  params: Record<string, unknown>;
}) {
  const { adminId, action, params } = opts;
  if (!WRITE_ACTIONS.has(action) && action !== "preview_broadcast") {
    throw new HttpError(400, "Unknown write action");
  }

  if (action === "grant_membership") {
    const user = await requireUser(params);
    const from = user.membershipExpiresAt && user.membershipExpiresAt.getTime() > Date.now() ? user.membershipExpiresAt : new Date();
    const expires = new Date(from);
    expires.setDate(expires.getDate() + MEMBERSHIP_DAYS);
    await prisma.user.update({
      where: { id: user.id },
      data: { membershipStatus: "active", membershipExpiresAt: expires, membershipSource: "admin" },
    });
    await writeAuditLog({ actorId: adminId, action: "grant_membership", targetType: "user", targetId: user.id, details: `Granted membership to ${user.email}` });
    return { ok: true, user: serializeUserLite({ ...user, membershipStatus: "active", membershipExpiresAt: expires }) };
  }
  if (action === "revoke_membership") {
    const user = await requireUser(params);
    await prisma.user.update({
      where: { id: user.id },
      data: { membershipStatus: "canceled", membershipExpiresAt: new Date() },
    });
    await writeAuditLog({ actorId: adminId, action: "revoke_membership", targetType: "user", targetId: user.id, details: `Revoked membership for ${user.email}` });
    return { ok: true };
  }
  if (action === "verify_user" || action === "unverify_user") {
    const user = await requireUser(params);
    const verifiedBadge = action === "verify_user";
    await prisma.user.update({ where: { id: user.id }, data: { verifiedBadge } });
    await writeAuditLog({
      actorId: adminId,
      action: verifiedBadge ? "grant_verified_badge" : "remove_verified_badge",
      targetType: "user",
      targetId: user.id,
      details: `${verifiedBadge ? "Verified" : "Unverified"} ${user.email}`,
    });
    return { ok: true, verifiedBadge };
  }
  if (action === "suspend_user" || action === "ban_user") {
    const user = await requireUser(params);
    if (user.id === adminId) throw new HttpError(400, "You cannot suspend your own owner account");
    const reason = String(params.reason || (action === "ban_user" ? "Banned by owner" : "Suspended by owner"));
    await prisma.user.update({
      where: { id: user.id },
      data: { suspended: true, suspendedAt: new Date(), suspendedReason: reason },
    });
    await writeAuditLog({
      actorId: adminId,
      action: action === "ban_user" ? "ban_user" : "suspend_user",
      targetType: "user",
      targetId: user.id,
      details: reason,
    });
    return { ok: true };
  }
  if (action === "unsuspend_user" || action === "unban_user") {
    const user = await requireUser(params);
    await prisma.user.update({
      where: { id: user.id },
      data: { suspended: false, suspendedAt: null, suspendedReason: "" },
    });
    await writeAuditLog({ actorId: adminId, action: "unsuspend_user", targetType: "user", targetId: user.id, details: `Restored ${user.email}` });
    return { ok: true };
  }
  if (action === "promote_admin" || action === "demote_admin") {
    const user = await requireUser(params);
    const isAdmin = action === "promote_admin";
    if (user.id === adminId && !isAdmin) throw new HttpError(400, "You cannot remove your own admin role");
    await prisma.user.update({ where: { id: user.id }, data: { isAdmin } });
    await writeAuditLog({
      actorId: adminId,
      action: isAdmin ? "grant_admin" : "revoke_admin",
      targetType: "user",
      targetId: user.id,
      details: `${isAdmin ? "Promoted" : "Demoted"} ${user.email}`,
    });
    return { ok: true, isAdmin };
  }
  if (action === "reply_escalation") {
    const ticketId = String(params.ticketId || params.id || "");
    const message = String(params.message || "").trim();
    if (!ticketId || !message) throw new HttpError(400, "Ticket id and reply message are required");
    const status = params.status === "resolved" || params.status === "in_review" || params.status === "open" ? params.status as OpsStatus : undefined;
    const updated = await replyOpsEscalation(ticketId, { message, status });
    if (!updated) throw new HttpError(404, "Escalation not found");
    await writeAuditLog({
      actorId: adminId,
      action: "reply_ops_escalation",
      targetType: "ops_escalation",
      targetId: updated.id,
      details: `Replied to Bunny Desk escalation ${updated.id} (${updated.status})`,
    });
    return { ok: true, escalation: updated };
  }
  if (action === "toggle_setting" || action === "update_setting") {
    const key = String(params.key || "");
    const value = params.value;
    if (key === "maintenanceMode" || key === "jobsEnabled" || key === "marketplaceEnabled" || key === "datingEnabled" || key === "datingActive" || key === "allowNewSignups") {
      await writeSetting(key, value ? "true" : "false");
    } else if (key === "announcementBanner") {
      await writeSetting(SETTING_KEYS.announcementBanner, String(value || "").slice(0, 280));
    } else if (key === "membershipPriceCents") {
      const cents = Number(value);
      if (!Number.isInteger(cents) || cents <= 0) throw new HttpError(400, "Membership price must be a positive number of cents");
      await writeSetting(SETTING_KEYS.membershipPriceCents, String(cents));
    } else {
      throw new HttpError(400, "Unknown setting");
    }
    await writeAuditLog({ actorId: adminId, action: "update_settings", targetType: "settings", details: JSON.stringify({ [key]: value }) });
    return { ok: true, key, value };
  }
  if (action === "remove_listing") {
    await permanentlyDeleteMarketplaceListing(adminId, String(params.listingId || params.id || ""));
    return { ok: true };
  }
  if (action === "remove_job") {
    await permanentlyDeleteJob(adminId, String(params.jobId || params.id || ""));
    return { ok: true };
  }
  if (action === "remove_dating_profile") {
    await deleteDatingProfileAsAdmin(adminId, String(params.profileId || params.id || ""));
    return { ok: true };
  }
  if (action === "cancel_booking" || action === "refund_booking") {
    const job = await prisma.job.findUnique({ where: { id: String(params.bookingId || params.jobId || params.id || "") }, include: { payment: true } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.payment && !["released", "refunded"].includes(job.payment.status)) {
      await refundJobPayment(job.id);
    }
    await prisma.job.update({ where: { id: job.id }, data: { status: "cancelled", cancelledBy: "admin" } });
    await writeAuditLog({
      actorId: adminId,
      action: action === "refund_booking" ? "full_refund" : "cancel_booking",
      targetType: "booking",
      targetId: job.id,
      details: `${action === "refund_booking" ? "Refunded" : "Cancelled"} ${job.title}`,
    });
    return { ok: true };
  }
  if (action === "release_booking") {
    const job = await prisma.job.findUnique({ where: { id: String(params.bookingId || params.jobId || params.id || "") } });
    if (!job) throw new HttpError(404, "Booking not found");
    await releaseJobPayment(job.id, { allowDisputed: true });
    await prisma.job.update({ where: { id: job.id }, data: { status: "completed" } });
    await writeAuditLog({ actorId: adminId, action: "force_release_payment", targetType: "booking", targetId: job.id, details: `Force-released payment for ${job.title}` });
    return { ok: true };
  }
  if (action === "resolve_dispute") {
    const dispute = await prisma.dispute.findUnique({
      where: { id: String(params.disputeId || params.id || "") },
      include: { job: { include: { payment: true } } },
    });
    if (!dispute) throw new HttpError(404, "Dispute not found");
    if (dispute.status !== "open") throw new HttpError(400, "This dispute is already resolved");
    const disputeAction = params.action === "full_refund" ? "full_refund" : "release";
    if (!dispute.job.payment) throw new HttpError(400, "No payment found for this booking");
    if (disputeAction === "release") {
      await releaseJobPayment(dispute.jobId, { allowDisputed: true });
      await prisma.job.update({ where: { id: dispute.jobId }, data: { status: "completed" } });
    } else {
      await refundJobPayment(dispute.jobId);
      await prisma.job.update({ where: { id: dispute.jobId }, data: { status: "cancelled", cancelledBy: "admin" } });
    }
    await prisma.dispute.update({
      where: { id: dispute.id },
      data: {
        status: "resolved",
        resolution: disputeAction,
        resolutionNote: String(params.resolutionNote || ""),
        resolvedAt: new Date(),
        resolvedById: adminId,
      },
    });
    await releaseDisputeLegalHolds(dispute.jobId);
    await writeAuditLog({
      actorId: adminId,
      action: `resolve_dispute_${disputeAction}`,
      targetType: "dispute",
      targetId: dispute.id,
      details: `Resolved dispute on ${dispute.job.title}`,
    });
    return { ok: true };
  }
  if (action === "preview_broadcast" || action === "send_broadcast") {
    const audience = (params.audience === "active_members" ? "active_members" : "all_users") as BroadcastAudience;
    const subject = String(params.subject || "Bunny update").trim();
    const message = String(params.message || "").trim();
    if (!subject || !message) throw new HttpError(400, "Broadcast subject and message are required");
    const result = await sendOwnerBroadcast({
      audience,
      subject,
      message,
      dryRun: action === "preview_broadcast",
    });
    if (action === "send_broadcast") {
      await writeAuditLog({
        actorId: adminId,
        action: "owner_broadcast",
        targetType: "broadcast",
        details: JSON.stringify({ audience, subject, recipientCount: result.recipientCount, sentCount: result.sentCount }),
      });
    }
    return result;
  }
  throw new HttpError(400, "Unknown write action");
}

export async function runOwnerAssistant(opts: {
  helper?: string;
  message: string;
  action?: string;
  params?: Record<string, unknown>;
}): Promise<OwnerAssistantResult> {
  const helper = asHelper(opts.helper);
  const parsedFromBody =
    opts.action && (READ_ACTIONS.has(opts.action) || WRITE_ACTIONS.has(opts.action))
      ? {
          kind: READ_ACTIONS.has(opts.action) ? "read" as const : "write" as const,
          action: opts.action,
          params: opts.params || {},
        }
      : null;
  const parsed: ParsedIntent = parsedFromBody || parseOwnerCommand(opts.message, helper);
  const grokIntent = !parsedFromBody && parsed.kind === "chat" ? await classifyWithGrok(opts.message, helper) : null;
  const intent: ParsedIntent = grokIntent || parsed;
  const provider = grokIntent ? "grok" as const : "parser" as const;

  if (intent.kind === "read" && READ_ACTIONS.has(intent.action)) {
    const results = await runRead(intent.action, intent.params);
    return {
      helper,
      helperLabel: OWNER_HELPER_LABELS[helper],
      reply: intent.reply || `Here is the live ${intent.action.replaceAll("_", " ")}.`,
      kind: "read",
      provider,
      results,
    };
  }

  if (intent.kind === "write" && WRITE_ACTIONS.has(intent.action)) {
    if (intent.action === "preview_broadcast") {
      const results = await executeOwnerWrite({ adminId: "preview", action: "preview_broadcast", params: intent.params });
      return {
        helper,
        helperLabel: OWNER_HELPER_LABELS[helper],
        reply: `This broadcast would reach ${(results as { recipientCount: number }).recipientCount} recipients.`,
        kind: "read",
        provider,
        results,
      };
    }
    return {
      helper,
      helperLabel: OWNER_HELPER_LABELS[helper],
      reply: intent.reply || "Review this action, then tap Approve & Run.",
      kind: "write_plan",
      provider,
      plan: {
        action: intent.action,
        summary: planSummary(intent.action, intent.params),
        params: intent.params,
        requiresApproval: true,
      },
    };
  }

  return {
    helper,
    helperLabel: OWNER_HELPER_LABELS[helper],
    reply: intent.reply || parseOwnerCommand("help", helper).reply || "Tell me what you want to inspect or change.",
    kind: "chat",
    provider,
  };
}
