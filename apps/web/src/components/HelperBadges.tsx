import type { PublicUser } from "@bunny/shared";

export function HelperBadges({ helper }: { helper: PublicUser }) {
  return (
    <div className="row">
      {helper.topBunny && <span className="badge">Top Bunny</span>}
      {helper.verifiedBadge && <span className="badge trust">ID Verified (Stripe Identity)</span>}
      {helper.backgroundCheckedBadge && helper.offerServices && (
        <span className="badge trust-checkr">Background Checked (Checkr, worker-only)</span>
      )}
      <span className="badge">{helper.reliabilityPercent}% reliable</span>
      {helper.completedJobsCount > 0 && (
        <span className="badge">{helper.completedJobsCount} {helper.completedJobsCount === 1 ? "job" : "jobs"}</span>
      )}
      {helper.avgResponseMinutes != null && <span className="badge">~{helper.avgResponseMinutes} min reply</span>}
      {helper.availableToday && <span className="badge">Available Today</span>}
      {helper.bringsOwnTools && <span className="badge">Brings own tools</span>}
      {helper.hasTruckVan && <span className="badge">Has truck/van</span>}
    </div>
  );
}
