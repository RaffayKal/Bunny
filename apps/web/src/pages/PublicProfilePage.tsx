import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type HelperListing, type PublicUser, type ReviewDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useLiveReload } from "../lib/liveSync";
import { ReportContentForm } from "../components/ReportContentForm";

export function PublicProfilePage() {
  const { id } = useParams();
  const [user, setUser] = useState<(PublicUser & Partial<HelperListing>) | null>(null);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError("");
    api<{ user: PublicUser; helper: HelperListing; reviews: ReviewDto[] }>(`/api/users/${id}`)
      .then((data) => {
        setUser(data.helper || data.user);
        setReviews(data.reviews);
      })
      .catch((err) => {
        setUser(null);
        setError(err instanceof Error ? err.message : "Could not load this profile");
      })
      .finally(() => setLoading(false));
  }, [id]);

  useLiveReload(() => {
    if (!id) return;
    api<{ user: PublicUser; helper: HelperListing; reviews: ReviewDto[] }>(`/api/users/${id}`)
      .then((data) => {
        setUser(data.helper || data.user);
        setReviews(data.reviews);
      })
      .catch((err) => {
        setUser(null);
        setError(err instanceof Error ? err.message : "Could not load this profile");
      });
  });

  if (loading) return <p>Loading profile…</p>;
  if (error || !user) return <div className="error">{error || "Could not load this profile"}</div>;

  return (
    <div className="stack">
      <div className="card">
        <div className="spread">
          <h1>{user.name}</h1>
          {user.membershipActive && <span className="badge">Active member</span>}
        </div>
        <p className="muted">{locationLabel(user)}</p>
        <p>{user.bio || "No bio yet."}</p>
        <p>{user.skills.join(" · ")}</p>
        {user.offerServices && <Link className="btn" to={`/helpers/${user.id}`}>Book Helper</Link>}
        <ReportContentForm targetType="user" targetId={user.id} label="Report this member" />
        <p>{user.averageRating ? `${user.averageRating}★ from ${user.reviewCount} reviews` : "No reviews yet"}</p>
        {user.offerServices && (
          <p className="muted">
            {user.reliabilityPercent}% reliable · {user.completedJobsCount} jobs
            {user.avgResponseMinutes != null ? ` · ~${user.avgResponseMinutes} min reply` : ""}
            {user.topBunny ? " · Top Bunny" : ""}
            {user.verifiedBadge ? " · Verified" : ""}
            {user.backgroundCheckedBadge ? " · Background Checked" : ""}
          </p>
        )}
      </div>
      {user.offerServices && user.services && user.services.length > 0 && (
        <div className="card">
          <h2>Services</h2>
          {user.services.map((service) => (
            <div key={service.id} className="spread" style={{ marginBottom: 10 }}>
              <div>
                <strong>{service.isCustom ? service.title : service.category}</strong>
                <p className="muted">{service.isCustom ? service.description : service.experience}</p>
                <p>
                  {formatMoney(service.rateAmount, service.currency, localeForCountry(user.country))}
                  {service.rateType === "hourly" ? "/hr" : " flat"}
                </p>
              </div>
              <Link
                className="btn"
                to={`/helpers/${user.id}?service=${service.id}&category=${service.isCustom ? "other" : ""}`}
              >
                Book Helper
              </Link>
            </div>
          ))}
        </div>
      )}
      <div className="card">
        <h2>Reviews</h2>
        {reviews.map((review) => (
          <p key={review.id}><span className="stars">{"★".repeat(review.rating)}</span> {review.comment}</p>
        ))}
      </div>
    </div>
  );
}
