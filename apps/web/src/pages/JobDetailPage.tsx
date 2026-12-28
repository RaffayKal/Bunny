import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  DISPUTE_REASONS,
  NO_MINIMUM_HOURS_NOTE,
  formatMoney,
  paymentStatusLabel,
  localeForCountry,
  locationLabel,
  type JobPaymentDto,
  type JobPhotoDto,
  type JobSummary,
  type MessageDto,
  type ReviewDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";
import { useMembershipPrice } from "../lib/membershipPrice";
import { AuthImage, filesToDataUrls } from "../components/AuthImage";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { ReportContentForm } from "../components/ReportContentForm";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "../components/EditorialPhoto";
import { RoyalMember } from "../components/RoyalChrome";
import { DividerGem } from "../components/Ornaments";
import { contactInfoError } from "@bunny/shared";
import { useLiveReload } from "../lib/liveSync";

type DisputeInfo = {
  id: string;
  reason: string;
  details: string;
  status: string;
  resolution: string;
};

export function JobDetailPage() {
  const { id } = useParams();
  const { user, loading: authLoading } = useAuth();
  const { priceMo, priceUsdWithTax } = useMembershipPrice();
  const navigate = useNavigate();
  const [job, setJob] = useState<JobSummary | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [payment, setPayment] = useState<JobPaymentDto | null>(null);
  const [photos, setPhotos] = useState<JobPhotoDto[]>([]);
  const [dispute, setDispute] = useState<DisputeInfo | null>(null);
  const [chat, setChat] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [pin, setPin] = useState("");
  const [note, setNote] = useState("");
  const [proofFiles, setProofFiles] = useState<FileList | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState<(typeof DISPUTE_REASONS)[number]>("incomplete_work");
  const [details, setDetails] = useState("");
  const [issueFiles, setIssueFiles] = useState<FileList | null>(null);

  async function load() {
    const data = await api<{
      job: JobSummary;
      reviews: ReviewDto[];
      payment: JobPaymentDto | null;
      photos: JobPhotoDto[];
      dispute: DisputeInfo | null;
      redirectTo?: string;
    }>(`/api/jobs/${id}`);
    if (data.redirectTo) {
      navigate(data.redirectTo, { replace: true });
      return;
    }
    if (!user) {
      setJob(null);
      setError("Sign in to view this booking");
      return;
    }
    setError("");
    setJob(data.job);
    setReviews(data.reviews);
    setPayment(data.payment);
    setPhotos(data.photos || []);
    setDispute(data.dispute);
    if (user.membershipActive) {
      try {
        const chatData = await api<{ messages: MessageDto[] }>(`/api/jobs/${id}/messages`);
        setMessages(chatData.messages);
      } catch {
        setMessages([]);
      }
    }
  }

  useEffect(() => {
    if (authLoading) return;
    void load().catch((err) => {
      if (!user) {
        setJob(null);
        setError("Sign in to view this booking");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load this booking");
    });
  }, [id, user?.id, authLoading]);

  useLiveReload(() => {
    void load().catch((err) => {
      if (!user) {
        setJob(null);
        setError("Sign in to view this booking");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load this booking");
    });
  });

  if (!job) {
    return (
      <div className="card">
        <p>{error || "Loading booking…"}</p>
        {!authLoading && !user ? <Link className="btn" to="/login">Sign in</Link> : null}
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="card">
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <p>Sign in to view this booking</p>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  const isPoster = user.id === job.poster.id;
  const isHelper = user.id === job.hiredHelper?.id;
  const preHire = !job.hiredHelper || job.status === "open" || job.status === "pending_acceptance";
  const completionPhotos = photos.filter((photo) => photo.kind === "completion");
  const disputePhotos = photos.filter((photo) => photo.kind === "dispute");

  async function guarded(action: () => Promise<void>) {
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate("/membership");
      else if (err instanceof ApiError && err.code === "PAYMENT_METHOD_REQUIRED") navigate(withReturnTo("/wallet", `/jobs/${id}`));
      else setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <div className="stack royal-detail">
      <div className="royal-hero-photo card">
        <EditorialPhoto
          fallback={editorialForKind("job", job.category, job.title)}
          alt={editorialAltForKind("job", job.category, job.title)}
        />
      </div>
      <div className="card">
        <div className="spread">
          <span className="badge">{job.category}</span>
          <strong className="royal-price">{formatMoney(job.agreedAmount || job.budgetAmount, job.currency, localeForCountry(job.country))}</strong>
        </div>
        <h1>{job.title}</h1>
        <ReportContentForm targetType="job" targetId={job.id} label="Report this job" />
        <p>{job.description}</p>
        <p className="muted">
          {job.address ? `${job.address}, ` : ""}{locationLabel(job)}
          {job.preferredDate ? ` · ${job.preferredDate}` : ""}
          {job.preferredTime ? ` ${job.preferredTime}` : ""}
        </p>
        {isHelper && !user.membershipActive && !job.address ? (
          <p className="muted">Activate membership to view the exact street address</p>
        ) : null}
        <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
        <div className="royal-seller-card">
          <RoyalMember name={job.poster.name} />
          <p>
            Hirer <Link to={`/people/${job.poster.id}`}>{job.poster.name}</Link>
            {job.hiredHelper ? <> · Helper <Link to={`/helpers/${job.hiredHelper.id}`}>{job.hiredHelper.name}</Link></> : null}
          </p>
        </div>
        <p className="muted">Status: {job.status.replaceAll("_", " ")}</p>
        {error && <div className="error">{error}</div>}
        {payment && (
          <div className="notice">
            {paymentStatusLabel(payment.status)}: {formatMoney(payment.amount, payment.currency)} · Receipt {payment.receiptNumber}
          </div>
        )}
        <div className="checkout-summary">
          <div>Agreed job price: {formatMoney(job.agreedAmount || job.budgetAmount, job.currency, localeForCountry(job.country))}</div>
          {job.hours ? <div className="muted">Duration: {job.hours} hour{job.hours === 1 ? "" : "s"}</div> : null}
          <div>$0 Bunny service fee — covered by your {priceMo} membership</div>
          <div className="muted">{NO_MINIMUM_HOURS_NOTE}</div>
        </div>
        {isHelper && job.status === "pending_acceptance" && !user?.membershipActive && (
          <p className="notice">
            A hirer wants to hire you. Activate a {priceUsdWithTax} membership to message and accept this job.{" "}
            <Link to="/membership">Activate membership</Link>
          </p>
        )}
        {isHelper && job.status === "pending_acceptance" && !user?.offerServices && (
          <p className="notice">
            Turn on Offer Services to accept this job.{" "}
            <Link to="/settings?offer=1">Open Account Settings</Link>
          </p>
        )}
        {isHelper && job.status === "pending_acceptance" && (
          <div className="row">
            {user?.membershipActive && user.offerServices ? (
              <button className="btn" onClick={() => guarded(async () => { await api(`/api/jobs/${job.id}/accept`, { method: "POST" }); })}>
                Accept booking
              </button>
            ) : user?.membershipActive ? (
              <Link className="btn" to="/settings?offer=1">Turn on Offer Services to accept</Link>
            ) : (
              <Link className="btn" to="/membership">Activate membership to accept</Link>
            )}
            <button className="btn danger" onClick={() => guarded(async () => { await api(`/api/jobs/${job.id}/decline`, { method: "POST" }); })}>
              Decline
            </button>
          </div>
        )}
        {isPoster && job.checkInPin && (job.status === "hired" || job.status === "in_progress") && (
          <div>
            <p>Arrival check-in PIN</p>
            <div className="pin">{job.checkInPin}</div>
            <p className="muted">Share this 4-digit PIN with the helper when they arrive.</p>
          </div>
        )}
        {isHelper && job.status === "hired" && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void guarded(async () => {
                await api(`/api/jobs/${job.id}/check-in`, { method: "POST", body: JSON.stringify({ pin }) });
              });
            }}
          >
            <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Enter 4-digit PIN" maxLength={4} />
            <button className="btn" type="submit">Check in on arrival</button>
          </form>
        )}
        {job.checkedInAt && <p className="muted">Checked in {new Date(job.checkedInAt).toLocaleString()}</p>}
        {isHelper && job.status === "in_progress" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void guarded(async () => {
                const photos = await filesToDataUrls(proofFiles);
                await api(`/api/jobs/${job.id}/proof`, { method: "POST", body: JSON.stringify({ note, photos }) });
              });
            }}
          >
            <h2>Completion proof</h2>
            <label className="field">Completion note<textarea required minLength={4} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <label className="field">Proof photos<input type="file" accept="image/*" multiple onChange={(e) => setProofFiles(e.target.files)} /></label>
            <button className="btn" type="submit">Upload proof and request sign-off</button>
          </form>
        )}
        {job.status === "awaiting_signoff" && job.signOffDeadline && (
          <p className="notice">Hirer sign-off window ends {new Date(job.signOffDeadline).toLocaleString()}.</p>
        )}
        {job.completionNote && <p>Helper note: {job.completionNote}</p>}
        {completionPhotos.length > 0 && (
          <div className="gallery">
            {completionPhotos.map((photo) => <AuthImage key={photo.id} src={photo.url} alt="Completion proof" />)}
          </div>
        )}
        {isPoster && job.status === "awaiting_signoff" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void guarded(async () => {
                await api(`/api/jobs/${job.id}/sign-off`, { method: "POST", body: JSON.stringify({ confirmed }) });
              });
            }}
          >
            <label className="row">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              I inspected the completed work and authorize releasing payment
            </label>
            <button className="btn" type="submit" disabled={!confirmed}>Approve & Release Payment</button>
          </form>
        )}
        {isPoster && ["hired", "in_progress", "awaiting_signoff"].includes(job.status) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void guarded(async () => {
                const photos = await filesToDataUrls(issueFiles);
                await api(`/api/jobs/${job.id}/dispute`, {
                  method: "POST",
                  body: JSON.stringify({ reason, details, photos }),
                });
              });
            }}
          >
            <h2>Report Issue & Freeze Payment</h2>
            <label className="field">Reason
              <select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
                {DISPUTE_REASONS.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
              </select>
            </label>
            <label className="field">Details<textarea required minLength={8} value={details} onChange={(e) => setDetails(e.target.value)} /></label>
            <label className="field">Issue photos<input type="file" accept="image/*" multiple onChange={(e) => setIssueFiles(e.target.files)} /></label>
            <button className="btn danger" type="submit">Report Issue & Freeze Payment</button>
          </form>
        )}
        {dispute && (
          <div className="notice">
            Dispute {dispute.status}: {dispute.reason.replaceAll("_", " ")}. {dispute.details}
            {dispute.resolution ? ` Resolution: ${dispute.resolution.replaceAll("_", " ")}.` : " Payment is frozen pending admin review."}
          </div>
        )}
        {disputePhotos.length > 0 && (
          <div className="gallery">
            {disputePhotos.map((photo) => <AuthImage key={photo.id} src={photo.url} alt="Issue photo" />)}
          </div>
        )}
        {isPoster && job.status === "hired" && (
          <button className="btn secondary" onClick={() => guarded(async () => { await api(`/api/jobs/${job.id}/no-show`, { method: "POST" }); })}>
            Report helper no-show
          </button>
        )}
        {isHelper && (job.status === "hired" || job.status === "in_progress") && (
          <button className="btn secondary" onClick={() => guarded(async () => { await api(`/api/jobs/${job.id}/helper-cancel`, { method: "POST" }); })}>
            Cancel booking
          </button>
        )}
        {isPoster && (job.status === "pending_acceptance" || job.status === "hired") && (
          <button className="btn secondary" onClick={() => guarded(async () => { await api(`/api/jobs/${job.id}/cancel`, { method: "POST" }); })}>
            Cancel booking
          </button>
        )}
        {isPoster && job.status === "completed" && job.hiredHelper && (
          <Link className="btn" to={`/helpers/${job.hiredHelper.id}?category=${job.category}`}>Book Again</Link>
        )}
      </div>

      {user && (
        <div className="card">
          <h2>Messages</h2>
          {!user.membershipActive ? (
            <p className="notice">Activate a {priceUsdWithTax} membership to message other users. <Link to="/membership">Upgrade</Link></p>
          ) : (
            <>
              <div className="chat">
                {messages.map((message) => (
                  <div key={message.id} className={`bubble ${message.sender.id === user.id ? "me" : ""}`}>
                    <strong>{message.sender.name}</strong>
                    <div>{message.body}</div>
                  </div>
                ))}
              </div>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (preHire) {
                    const blocked = contactInfoError(chat);
                    if (blocked) {
                      setError(blocked);
                      return;
                    }
                  }
                  void guarded(async () => {
                    await api(`/api/jobs/${job.id}/messages`, { method: "POST", body: JSON.stringify({ body: chat }) });
                    setChat("");
                  });
                }}
              >
                <input style={{ flex: 1 }} value={chat} onChange={(e) => setChat(e.target.value)} placeholder="Coordinate arrival details" />
                <button className="btn" type="submit">Send</button>
              </form>
              {preHire ? <ContactInfoWarning values={[chat]} /> : null}
            </>
          )}
        </div>
      )}

      {job.status === "completed" && (isPoster || isHelper) && (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            void guarded(async () => {
              await api(`/api/jobs/${job.id}/reviews`, {
                method: "POST",
                body: JSON.stringify({ rating, comment }),
              });
            });
          }}
        >
          <h2>Leave a review</h2>
          <label className="field">Rating
            <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}
            </select>
          </label>
          <label className="field">Comment<textarea value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <button className="btn" type="submit">Submit review</button>
        </form>
      )}

      {reviews.length > 0 && (
        <div className="card">
          <h2>Reviews</h2>
          {reviews.map((review) => (
            <p key={review.id}><span className="stars">{"★".repeat(review.rating)}</span> {review.reviewer.name}: {review.comment}</p>
          ))}
        </div>
      )}
    </div>
  );
}
