import { Link } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type JobSummary } from "@bunny/shared";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "./EditorialPhoto";
import { RoyalMember } from "./RoyalChrome";

export function JobCard({ job }: { job: JobSummary }) {
  const href = job.isCustomRequest && job.status === "open" ? `/custom-requests/${job.id}` : `/jobs/${job.id}`;
  return (
    <Link to={href} className="card royal-job-card">
      <div className="royal-listing-photo">
        <EditorialPhoto
          fallback={editorialForKind("job", job.category, job.title)}
          alt={editorialAltForKind("job", job.category, job.title)}
        />
      </div>
      <div className="spread">
        <span className="badge">{job.category}</span>
        <strong className="job-price">
          {formatMoney(job.agreedAmount || job.budgetAmount, job.currency, localeForCountry(job.country))}
        </strong>
      </div>
      <h3 style={{ marginTop: 12 }}>{job.title}</h3>
      <p className="muted">{locationLabel(job)}</p>
      <p>{job.description.slice(0, 110)}{job.description.length > 110 ? "…" : ""}</p>
      <div className="trust-pills">
        <span className="badge trust">$0 lead fees</span>
        <span className="badge trust">$0 hidden fees</span>
        <span className="badge trust">No minimum hours</span>
      </div>
      <div className="row">
        <span className="badge">{job.status.replaceAll("_", " ")}</span>
        <RoyalMember name={job.hiredHelper?.name || job.poster.name} />
      </div>
    </Link>
  );
}
