import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { JobCard } from "../components/JobCard";
import { RoyalPageCrest } from "../components/RoyalChrome";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

type BookingTab = "posts" | "active" | "completed" | "canceled";

const ACTIVE_STATUSES = new Set(["pending_acceptance", "hired", "in_progress", "awaiting_signoff", "disputed"]);
const CANCELED_STATUSES = new Set(["cancelled", "declined", "no_show"]);

export function MyJobsPage() {
  const { user, loading: authLoading } = useAuth();
  const [openPosts, setOpenPosts] = useState<JobSummary[]>([]);
  const [bookings, setBookings] = useState<JobSummary[]>([]);
  const [tab, setTab] = useState<BookingTab>("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadSeqRef = useRef(0);

  async function load() {
    if (!user) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ jobs: JobSummary[]; bookings?: JobSummary[]; openPosts?: JobSummary[] }>("/api/jobs/mine");
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setOpenPosts(data.openPosts || data.jobs.filter((job) => job.isCustomRequest && job.status === "open" && job.poster.id === user.id));
      setBookings(data.bookings || data.jobs.filter((job) => !(job.isCustomRequest && job.status === "open")));
    } catch (err) {
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setError(err instanceof Error ? err.message : "Could not load your bookings");
    } finally {
      if (isCurrentLoad(loadSeqRef, seq)) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [user?.id]);

  useLiveReload(() => {
    void load();
  });

  const active = useMemo(() => bookings.filter((job) => ACTIVE_STATUSES.has(job.status)), [bookings]);
  const completed = useMemo(() => bookings.filter((job) => job.status === "completed"), [bookings]);
  const canceled = useMemo(() => bookings.filter((job) => CANCELED_STATUSES.has(job.status)), [bookings]);

  if (authLoading) {
    return (
      <div className="card">
        <h1>My bookings</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>My bookings</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  const visible = tab === "posts" ? openPosts : tab === "active" ? active : tab === "completed" ? completed : canceled;
  const emptyCopy = {
    posts: { title: "No open posts yet", body: "Post a job for free, or browse the Job Board to find work nearby." },
    active: { title: "No upcoming or active bookings", body: "When you hire or get hired, the next step shows up here." },
    completed: { title: "No completed bookings yet", body: "Finished jobs stay here so you can book the same helper again." },
    canceled: { title: "No canceled bookings", body: "Canceled, declined, and no-show jobs are listed here." },
  }[tab];

  return (
    <div className="stack">
      <RoyalPageCrest
        crest="/ornaments/crest-jobs.png"
        title="My bookings"
        subtitle="Open posts, upcoming work, completed jobs, and canceled bookings stay in one place. $0 lead fees and no minimum hours."
      />
      {error ? <div className="error">{error}</div> : null}
      {loading ? <div className="skeleton" style={{ minHeight: 120 }} /> : null}
      <div className="mode-switch booking-tabs" role="tablist" aria-label="My bookings sections">
        <button type="button" className={tab === "posts" ? "active" : ""} onClick={() => setTab("posts")}>Open Posts{openPosts.length ? ` · ${openPosts.length}` : ""}</button>
        <button type="button" className={tab === "active" ? "active" : ""} onClick={() => setTab("active")}>Upcoming / Active{active.length ? ` · ${active.length}` : ""}</button>
        <button type="button" className={tab === "completed" ? "active" : ""} onClick={() => setTab("completed")}>Completed{completed.length ? ` · ${completed.length}` : ""}</button>
        <button type="button" className={tab === "canceled" ? "active" : ""} onClick={() => setTab("canceled")}>Canceled{canceled.length ? ` · ${canceled.length}` : ""}</button>
      </div>
      <div className="grid jobs">
        {visible.map((job) => (
          <div key={job.id} className="stack">
            <JobCard job={job} />
            {job.status === "completed" && job.hiredHelper && user.id === job.poster.id && (
              <Link className="btn" to={`/helpers/${job.hiredHelper.id}?category=${job.category}`}>Book Again</Link>
            )}
          </div>
        ))}
      </div>
      {!loading && visible.length === 0 ? (
        <div className="empty-state">
          <h2>{emptyCopy.title}</h2>
          <p className="muted">{emptyCopy.body}</p>
          <div className="row">
            <Link className="btn" to="/custom-requests/new">Post a job</Link>
            <Link className="btn secondary" to="/job-board">Browse Job Board</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
