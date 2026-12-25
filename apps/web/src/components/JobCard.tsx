import { Link } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type JobSummary } from "@bunny/shared";

export function JobCard({ job }: { job: JobSummary }) {
  return (
    <Link to={`/jobs/${job.id}`} className="card">
      <div className="spread">
        <span className="badge">{job.category}</span>
        <strong>
          {formatMoney(job.agreedAmount || job.budgetAmount, job.currency, localeForCountry(job.country))}
        </strong>
      </div>
      <h3 style={{ marginTop: 12 }}>{job.title}</h3>
      <p className="muted">{locationLabel(job)}</p>
      <p>{job.description.slice(0, 110)}{job.description.length > 110 ? "…" : ""}</p>
      <div className="row">
        <span className="badge">{job.status.replaceAll("_", " ")}</span>
        <span className="muted">{job.hiredHelper?.name || job.poster.name}</span>
      </div>
    </Link>
  );
}
