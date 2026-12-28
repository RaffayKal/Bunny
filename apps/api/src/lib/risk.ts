import type { Request } from "express";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export function clientIp(req: Request) {
  const cfIp = req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0]!.trim();
  return req.ip || "";
}

export async function assertNotBlocked(opts: { ip?: string; email?: string; userAgent?: string }) {
  const domain = opts.email?.split("@")[1]?.toLowerCase() || "";
  const checks = [
    opts.ip ? { kind: "ip", value: opts.ip } : null,
    opts.email ? { kind: "email", value: opts.email.toLowerCase() } : null,
    domain ? { kind: "email_domain", value: domain } : null,
    opts.userAgent ? { kind: "device", value: opts.userAgent.slice(0, 180) } : null,
  ].filter(Boolean) as Array<{ kind: string; value: string }>;
  for (const check of checks) {
    const hit = await prisma.blocklistEntry.findUnique({ where: { kind_value: { kind: check.kind, value: check.value } } });
    if (hit) throw new HttpError(403, "This signup or sign-in is blocked. Contact support if you think this is a mistake.", "BLOCKLISTED");
  }
}

export async function recordSignupRisk(userId: string, ip: string, userAgent: string, email: string) {
  if (ip) {
    const sameIp = await prisma.user.count({ where: { signupIp: ip, id: { not: userId } } });
    if (sameIp >= 2) {
      await prisma.riskSignal.create({
        data: { userId, kind: "multi_account_ip", severity: "high", detail: `${sameIp + 1} accounts share signup IP ${ip}` },
      });
    }
  }
  const domain = email.split("@")[1] || "";
  if (domain) {
    const recent = await prisma.user.count({
      where: { email: { endsWith: `@${domain}` }, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
    });
    if (recent >= 5) {
      await prisma.riskSignal.create({
        data: { userId, kind: "signup_velocity", severity: "medium", detail: `${recent} signups from ${domain} in the last hour` },
      });
    }
  }
  if (userAgent) {
    const sameDevice = await prisma.user.count({ where: { signupUserAgent: userAgent, id: { not: userId } } });
    if (sameDevice >= 3) {
      await prisma.riskSignal.create({
        data: { userId, kind: "multi_account_device", severity: "medium", detail: "Several accounts share the same device signature" },
      });
    }
  }
}

export async function applyModerationRules(text: string, targetType: string, targetId: string, userId: string) {
  const rules = await prisma.moderationRule.findMany({ where: { active: true } });
  const haystack = text.toLowerCase();
  for (const rule of rules) {
    if (!rule.pattern.trim()) continue;
    if (!haystack.includes(rule.pattern.trim().toLowerCase())) continue;
    await prisma.riskSignal.create({
      data: {
        userId,
        kind: "automod",
        severity: rule.action === "block" ? "high" : "medium",
        detail: `Rule "${rule.pattern}" matched ${targetType} ${targetId}`,
      },
    });
    if (rule.action === "block") {
      throw new HttpError(400, "This content matches a blocked phrase and cannot be posted.", "AUTOMOD_BLOCKED");
    }
    await prisma.platformReport.create({
      data: {
        reporterId: userId,
        reportedUserId: userId,
        targetType,
        targetId,
        reason: "prohibited",
        details: `Auto-flagged by rule: ${rule.pattern}`,
        severity: "medium",
        status: "open",
        source: "automod",
      },
    }).catch(() => undefined);
  }
}

export async function emitOwnerAlert(event: string, title: string, detail: string) {
  const rule = await prisma.ownerAlertRule.findUnique({ where: { event } });
  if (rule && !rule.active) return;
  await prisma.ownerAlert.create({ data: { event, title, detail } });
}
