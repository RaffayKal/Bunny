import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { AuthImage, PhotoLightbox } from "../components/AuthImage";

export type AdminVerificationFilter = "pending" | "approved" | "rejected" | "all";

export type AdminVerificationSubmission = {
  id: string;
  userId: string;
  selfieUrl: string;
  status: "pending" | "approved" | "rejected" | "revoked" | string;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    city: string;
    country: string;
    verifiedBadge: boolean;
  };
  reviewedBy: { id: string; name: string; email: string } | null;
  profilePhotos: Array<{ id: string; url: string; isPrimary: boolean }>;
};

export type AdminVerificationQueueData = {
  submissions: AdminVerificationSubmission[];
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
};

export function isRejectedVerificationStatus(status: string) {
  return status === "rejected" || status === "revoked";
}

export function matchesVerificationFilter(status: string, filter: AdminVerificationFilter) {
  if (filter === "all") return true;
  if (filter === "rejected") return isRejectedVerificationStatus(status);
  return status === filter;
}

export function verificationQueueActions(status: string) {
  if (status === "pending") {
    return { showReason: true, approveLabel: "Approve", rejectLabel: "Reject" };
  }
  if (status === "approved") {
    return { showReason: true, approveLabel: null, rejectLabel: "Reject / Revoke" };
  }
  if (isRejectedVerificationStatus(status)) {
    return { showReason: false, approveLabel: "Approve instead", rejectLabel: null };
  }
  return { showReason: false, approveLabel: null, rejectLabel: null };
}

export function AdminVerificationQueue({
  data,
  onChanged,
  compact = false,
  initialFilter = "pending",
}: {
  data: AdminVerificationQueueData | null;
  onChanged: () => Promise<void> | void;
  compact?: boolean;
  initialFilter?: AdminVerificationFilter;
}) {
  const [filter, setFilter] = useState<AdminVerificationFilter>(initialFilter);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [liveData, setLiveData] = useState(data);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  const visible = useMemo(() => {
    const items = liveData?.submissions || [];
    return items.filter((item) => matchesVerificationFilter(item.status, filter));
  }, [liveData, filter]);

  async function review(id: string, action: "approve" | "reject") {
    setError("");
    setBusyId(id);
    try {
      await api(`/api/admin/verifications/${id}/${action}`, {
        method: "POST",
        body: JSON.stringify(action === "reject" ? { reason: reasons[id] || "" } : {}),
      });
      setReasons((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setLiveData((current) => {
        if (!current) return current;
        const nextStatus = action === "approve" ? "approved" : "rejected";
        const submissions = current.submissions.map((item) => (
          item.id === id
            ? {
                ...item,
                status: nextStatus,
                rejectionReason: action === "reject" ? reasons[id] || item.rejectionReason : null,
                user: { ...item.user, verifiedBadge: action === "approve" },
              }
            : item
        ));
        return {
          submissions,
          pendingCount: submissions.filter((item) => item.status === "pending").length,
          approvedCount: submissions.filter((item) => item.status === "approved").length,
          rejectedCount: submissions.filter((item) => item.status === "rejected" || item.status === "revoked").length,
        };
      });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update that verification");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className={`card verification-queue ${compact ? "compact" : ""}`}>
      <div className="spread">
        <div>
          <h2>Pending Verifications</h2>
          <p className="muted">Review each submitted selfie against the member’s profile photos before granting a Verified badge. You can reverse an approval or rejection later.</p>
        </div>
        <span className="badge warn verification-pending-count">{liveData?.pendingCount || 0} waiting</span>
      </div>
      <div className="row verification-queue-filters">
        {(["pending", "approved", "rejected", "all"] as const).map((item) => (
          <button key={item} className={`btn ${filter === item ? "" : "secondary"}`} type="button" onClick={() => setFilter(item)}>
            {item === "pending" ? `Pending (${liveData?.pendingCount || 0})` : item === "approved" ? `Approved (${liveData?.approvedCount || 0})` : item === "rejected" ? `Rejected (${liveData?.rejectedCount || 0})` : "All"}
          </button>
        ))}
      </div>
      {error && <div className="error">{error}</div>}
      {!visible.length ? <p className="muted">No {filter === "all" ? "" : `${filter} `}verification submissions.</p> : null}
      <div className="verification-queue-list">
        {visible.map((item) => {
          const actions = verificationQueueActions(item.status);
          return (
            <article key={item.id} className="verification-review-card">
              <div className="verification-review-photos">
                <figure>
                  <AuthImage
                    src={item.selfieUrl}
                    alt={`${item.user.name} verification selfie`}
                    onClick={(src) => setLightbox({ src, alt: `${item.user.name} verification selfie` })}
                  />
                  <figcaption>Submitted selfie</figcaption>
                </figure>
                {item.profilePhotos.length ? (
                  item.profilePhotos.map((photo) => (
                    <figure key={photo.id}>
                      <AuthImage
                        src={photo.url}
                        alt={`${item.user.name} profile photo`}
                        onClick={(src) => setLightbox({ src, alt: `${item.user.name} profile photo` })}
                      />
                      <figcaption>{photo.isPrimary ? "Primary profile photo" : "Profile photo"}</figcaption>
                    </figure>
                  ))
                ) : (
                  <p className="muted">No profile or Dating photos on file.</p>
                )}
              </div>
              <div className="verification-review-meta">
                <h3>{item.user.name}</h3>
                <p>{item.user.email}</p>
                <p className="muted">{item.user.city || "No city"}, {item.user.country}</p>
                <p className="muted">Submitted {new Date(item.createdAt).toLocaleString()}</p>
                <p>
                  Status: <strong>{item.status}</strong>
                  {item.user.verifiedBadge ? " · Verified badge on" : ""}
                </p>
                {item.reviewedAt ? (
                  <p className="muted">
                    Reviewed {new Date(item.reviewedAt).toLocaleString()}
                    {item.reviewedBy ? ` by ${item.reviewedBy.name}` : ""}
                  </p>
                ) : null}
                {item.rejectionReason ? <p className="error">Reason: {item.rejectionReason}</p> : null}
                {actions.showReason ? (
                  <label className="field">
                    Rejection reason (optional)
                    <input
                      value={reasons[item.id] || ""}
                      onChange={(e) => setReasons((current) => ({ ...current, [item.id]: e.target.value }))}
                      placeholder="Photo does not match profile"
                    />
                  </label>
                ) : null}
                {actions.approveLabel || actions.rejectLabel ? (
                  <div className="row verification-review-actions">
                    {actions.approveLabel ? (
                      <button className="btn" type="button" disabled={busyId === item.id} onClick={() => void review(item.id, "approve")}>
                        {busyId === item.id ? "Saving…" : actions.approveLabel}
                      </button>
                    ) : null}
                    {actions.rejectLabel ? (
                      <button className="btn danger" type="button" disabled={busyId === item.id} onClick={() => void review(item.id, "reject")}>
                        {item.status === "pending" ? actions.rejectLabel : busyId === item.id ? "Saving…" : actions.rejectLabel}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {lightbox ? <PhotoLightbox src={lightbox.src} alt={lightbox.alt} onClose={() => setLightbox(null)} /> : null}
    </div>
  );
}
