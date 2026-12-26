import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AdminVerificationQueue,
  matchesVerificationFilter,
  verificationQueueActions,
  type AdminVerificationQueueData,
  type AdminVerificationSubmission,
} from "./AdminVerificationQueue";

function submission(overrides: Partial<AdminVerificationSubmission> & Pick<AdminVerificationSubmission, "id" | "status">): AdminVerificationSubmission {
  return {
    userId: `user-${overrides.id}`,
    selfieUrl: `/api/admin/verifications/${overrides.id}/selfie`,
    reviewedByUserId: overrides.status === "pending" ? null : "admin-1",
    reviewedAt: overrides.status === "pending" ? null : "2026-12-26T12:00:00.000Z",
    rejectionReason: overrides.status === "rejected" || overrides.status === "revoked" ? "Photo does not match profile" : null,
    createdAt: "2026-12-26T11:00:00.000Z",
    updatedAt: "2026-12-26T12:00:00.000Z",
    user: {
      id: `user-${overrides.id}`,
      name: overrides.user?.name || "Quinton Hale",
      email: overrides.user?.email || "quinton@bunny.app",
      city: "Austin",
      country: "US",
      verifiedBadge: overrides.status === "approved",
    },
    reviewedBy: overrides.status === "pending" ? null : { id: "admin-1", name: "Bunny Admin", email: "admin@bunny.app" },
    profilePhotos: [],
    ...overrides,
  };
}

function queueData(submissions: AdminVerificationSubmission[]): AdminVerificationQueueData {
  return {
    submissions,
    pendingCount: submissions.filter((item) => item.status === "pending").length,
    approvedCount: submissions.filter((item) => item.status === "approved").length,
    rejectedCount: submissions.filter((item) => item.status === "rejected" || item.status === "revoked").length,
  };
}

describe("admin verification reverse decisions", () => {
  it("keeps pending approve and reject actions", () => {
    expect(verificationQueueActions("pending")).toEqual({
      showReason: true,
      approveLabel: "Approve",
      rejectLabel: "Reject",
    });
  });

  it("lets an admin approve a rejected or revoked selfie", () => {
    expect(verificationQueueActions("rejected")).toEqual({
      showReason: false,
      approveLabel: "Approve instead",
      rejectLabel: null,
    });
    expect(verificationQueueActions("revoked")).toEqual({
      showReason: false,
      approveLabel: "Approve instead",
      rejectLabel: null,
    });
    expect(matchesVerificationFilter("revoked", "rejected")).toBe(true);
  });

  it("lets an admin reject or revoke an approved selfie", () => {
    expect(verificationQueueActions("approved")).toEqual({
      showReason: true,
      approveLabel: null,
      rejectLabel: "Reject / Revoke",
    });
  });

  it("renders reverse actions on the rejected and approved tabs", () => {
    const rejectedHtml = renderToStaticMarkup(
      createElement(AdminVerificationQueue, {
        data: queueData([
          submission({ id: "rej-1", status: "rejected" }),
          submission({ id: "rev-1", status: "revoked", user: { id: "user-rev-1", name: "Revoked Member", email: "revoked@bunny.app", city: "Austin", country: "US", verifiedBadge: false } }),
        ]),
        onChanged: () => undefined,
        initialFilter: "rejected",
      }),
    );
    expect(rejectedHtml).toContain("Quinton Hale");
    expect(rejectedHtml).toContain("Revoked Member");
    expect(rejectedHtml).toContain("Approve instead");
    expect(rejectedHtml).not.toContain("Reject / Revoke");

    const approvedHtml = renderToStaticMarkup(
      createElement(AdminVerificationQueue, {
        data: queueData([submission({ id: "ok-1", status: "approved" })]),
        onChanged: () => undefined,
        initialFilter: "approved",
      }),
    );
    expect(approvedHtml).toContain("Reject / Revoke");
    expect(approvedHtml).toContain("Rejection reason (optional)");
    expect(approvedHtml).not.toContain("Approve instead");
  });
});
