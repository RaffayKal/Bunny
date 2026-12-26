import { backgroundCheckSimulationEnabled, checkrApiKey, checkrEnabled, checkrPackage, env, isProduction } from "../env.js";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { timingSafeEqualString } from "./security.js";

type CheckrCandidate = { id: string };
type CheckrInvitation = { id: string; invitation_url?: string; status?: string };
type CheckrReport = { id: string; status?: string; result?: string | null; candidate_id?: string };

async function checkrRequest<T>(path: string, init?: { method?: string; body?: unknown }) {
  const key = checkrApiKey();
  if (!key) throw new HttpError(400, "Checkr is not configured");
  const response = await fetch(`https://api.checkr.com/v1${path}`, {
    method: init?.method || (init?.body ? "POST" : "GET"),
    headers: {
      Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new HttpError(502, payload.error || "Checkr request failed");
  }
  return payload;
}

function splitName(name: string) {
  const parts = name.trim().split(/\s+/);
  return {
    firstName: parts[0] || "Bunny",
    lastName: parts.slice(1).join(" ") || "Helper",
  };
}

export async function startBackgroundCheck(user: {
  id: string;
  name: string;
  email: string;
  checkrCandidateId: string | null;
}) {
  if (!checkrEnabled()) {
    if (!backgroundCheckSimulationEnabled()) {
      throw new HttpError(400, "Background checks are not enabled yet.");
    }
    return prisma.user.update({
      where: { id: user.id },
      data: {
        backgroundCheckedBadge: true,
        backgroundCheckStatus: "clear",
        checkrCandidateId: user.checkrCandidateId || `sim_candidate_${user.id}`,
        checkrReportId: `sim_report_${user.id}`,
      },
    });
  }

  const { firstName, lastName } = splitName(user.name);
  const candidate = user.checkrCandidateId
    ? { id: user.checkrCandidateId }
    : await checkrRequest<CheckrCandidate>("/candidates", {
        body: {
          first_name: firstName,
          last_name: lastName,
          email: user.email,
          custom_id: user.id,
        },
      });
  const invitation = await checkrRequest<CheckrInvitation>("/invitations", {
    body: {
      candidate_id: candidate.id,
      package: checkrPackage(),
    },
  });
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      checkrCandidateId: candidate.id,
      backgroundCheckStatus: invitation.status || "pending",
      backgroundCheckedBadge: false,
    },
  });
  return { user: updated, invitationUrl: invitation.invitation_url || null, invitationId: invitation.id };
}

export async function syncBackgroundCheck(user: {
  id: string;
  checkrCandidateId: string | null;
  checkrReportId: string | null;
  backgroundCheckedBadge: boolean;
  backgroundCheckStatus: string;
}) {
  if (!checkrEnabled() || user.checkrReportId?.startsWith("sim_") || user.checkrCandidateId?.startsWith("sim_")) {
    return prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  }
  if (!user.checkrCandidateId) throw new HttpError(400, "Start a background check first");
  const reports = await checkrRequest<{ data?: CheckrReport[] }>(`/candidates/${user.checkrCandidateId}/reports`);
  const report = reports.data?.[0];
  if (!report) return prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  return applyCheckrReport(user.id, report);
}

export async function applyCheckrReport(userId: string, report: CheckrReport) {
  const clear = report.result === "clear" || report.status === "clear";
  return prisma.user.update({
    where: { id: userId },
    data: {
      checkrReportId: report.id,
      backgroundCheckStatus: report.result || report.status || "pending",
      backgroundCheckedBadge: clear,
    },
  });
}

export function assertCheckrWebhookAuth(headerValue: string | undefined) {
  const secret = process.env.CHECKR_WEBHOOK_SECRET || env.checkrWebhookSecret;
  if (!secret) {
    if (isProduction()) throw new HttpError(401, "Checkr webhook secret is not configured");
    return;
  }
  const token = (headerValue || "").replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqualString(token, secret)) throw new HttpError(401, "Invalid Checkr webhook secret");
}
