import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { JobSummary, OfferDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { JobCard } from "../components/JobCard";
import { OfferInterestBanner } from "../components/OfferInterestBanner";

export function MyJobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [openRequests, setOpenRequests] = useState<JobSummary[]>([]);
  const [offersByRequest, setOffersByRequest] = useState<Record<string, OfferDto[]>>({});

  useEffect(() => {
    if (!user) return;
    api<{ jobs: JobSummary[] }>("/api/jobs/mine").then((data) => setJobs(data.jobs));
    api<{ requests: JobSummary[] }>("/api/custom-requests/mine")
      .then(async (data) => {
        const pending = data.requests.filter((request) => request.status === "open" && request.offerCount > 0);
        setOpenRequests(pending);
        const details = await Promise.all(
          pending.map((request) => api<{ request: JobSummary; offers: OfferDto[] }>(`/api/custom-requests/${request.id}`)),
        );
        setOffersByRequest(Object.fromEntries(details.map((detail) => [detail.request.id, detail.offers])));
      })
      .catch(() => {
        setOpenRequests([]);
        setOffersByRequest({});
      });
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
      {!user.membershipActive && openRequests.map((request) => (
        <OfferInterestBanner
          key={request.id}
          request={request}
          offers={offersByRequest[request.id] || []}
          membershipActive={user.membershipActive}
        />
      ))}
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
