import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { JobCard } from "../components/JobCard";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function MyJobsPage() {
  const { user } = useAuth();
  const { items: alerts, dismiss, dismissAll } = useAvailabilityAlerts();
  const [jobs, setJobs] = useState<JobSummary[]>([]);

  useEffect(() => {
    if (!user) return;
    api<{ jobs: JobSummary[] }>("/api/jobs/mine").then((data) => setJobs(data.jobs));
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
      <AvailabilityAlerts
        items={alerts.filter((item) => item.type !== "dating_interest" && item.type !== "dating_match")}
        membershipActive={user.membershipActive}
        onDismiss={(id) => void dismiss(id)}
        onDismissAll={() => void dismissAll()}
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
