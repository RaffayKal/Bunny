import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { JobCard } from "../components/JobCard";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function MyJobsPage() {
  const { user } = useAuth();
  const { items: alerts, error: alertError, dismiss, dismissAll } = useAvailabilityAlerts();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setError("");
    api<{ jobs: JobSummary[] }>("/api/jobs/mine")
      .then((data) => setJobs(data.jobs))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load your bookings"))
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (!user) {
    return (
      <div className="card">
        <h1>My bookings</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  return (
    <div>
      <h1>My bookings</h1>
      {error ? <div className="error">{error}</div> : null}
      {loading ? <p>Loading bookings…</p> : null}
      <AvailabilityAlerts
        items={alerts.filter((item) => item.type !== "dating_interest" && item.type !== "dating_match")}
        membershipActive={user.membershipActive}
        onDismiss={(id) => void dismiss(id)}
        onDismissAll={() => void dismissAll()}
        error={alertError}
      />
      <div className="grid jobs">
        {jobs.map((job) => (
          <div key={job.id} className="stack">
            <JobCard job={job} />
            {job.status === "completed" && job.hiredHelper && user.id === job.poster.id && (
              <Link className="btn" to={`/helpers/${job.hiredHelper.id}?category=${job.category}`}>Book Again</Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
