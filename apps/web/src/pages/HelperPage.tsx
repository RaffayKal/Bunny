import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  NO_MINIMUM_HOURS_NOTE,
  categoryByName,
  contactInfoError,
  prohibitedServicesError,
  formatMoney,
  localeForCountry,
  locationLabel,
  paidJobCategories,
  type CategorySummary,
  type HelperListing,
  type ReviewDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { clearDraft, loadDraft, saveDraft, withReturnTo } from "../lib/drafts";
import { useMembershipPrice } from "../lib/membershipPrice";
import { usePlatformControls } from "../lib/platformControls";
import { CountrySelect } from "../components/CountrySelect";
import { HelperBadges } from "../components/HelperBadges";
import { ProtectedPaymentStrip } from "../components/ProtectedPaymentStrip";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { ProhibitedServicesWarning } from "../components/ProhibitedServicesWarning";
import { useLiveReload } from "../lib/liveSync";

type BookingDraft = {
  description: string;
  preferredDate: string;
  preferredTime: string;
  address: string;
  neighborhood: string;
  city: string;
  postalCode: string;
  country: string;
  hours: string;
  agreedAmount: string;
  customOffer: boolean;
};

export function HelperPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const { user } = useAuth();
  const { datingEnabled } = usePlatformControls();
  const { priceLabel, priceMo, priceUsdWithTax } = useMembershipPrice();
  const navigate = useNavigate();
  const [helper, setHelper] = useState<HelperListing | null>(null);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [category, setCategory] = useState<CategorySummary | undefined>();
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const serviceId = params.get("service") || "";
  const datingCategory = (params.get("category") || "").toLowerCase() === "dating";
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [favorited, setFavorited] = useState(false);
  const [loadingHelper, setLoadingHelper] = useState(true);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const draftKey = `bunny_booking_draft_${id || "helper"}`;
  const returnTo = `${location.pathname}${location.search}`;
  const [form, setForm] = useState<BookingDraft>(() => {
    const draft = loadDraft<BookingDraft>(draftKey);
    if (!draft) {
      return {
        description: "",
        preferredDate: "",
        preferredTime: "",
        address: "",
        neighborhood: "",
        city: user?.city || "",
        postalCode: user?.postalCode || "",
        country: user?.country || "US",
        hours: "",
        agreedAmount: "",
        customOffer: false,
      };
    }
    return {
      ...draft,
      hours: draft.hours == null || draft.hours === "" ? "" : String(draft.hours),
      agreedAmount: draft.agreedAmount == null || draft.agreedAmount === "" ? "" : String(draft.agreedAmount),
    };
  });

  useEffect(() => {
    saveDraft(draftKey, form);
  }, [draftKey, form]);

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta")
      .then((data) => {
        const categories = paidJobCategories(data.categories);
        setCatalog(categories);
        const slug = params.get("category") || "";
        setCategory(slug ? categories.find((item) => item.slug === slug || item.name === slug) : undefined);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load categories"));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    setLoadingHelper(true);
    setError("");
    api<{ helper: HelperListing; reviews: ReviewDto[] }>(`/api/helpers/${id}`)
      .then((data) => {
        setHelper(data.helper);
        setReviews(data.reviews);
        const service =
          data.helper.services.find((item) => item.id === serviceId) ||
          data.helper.services.find((item) => item.category === category?.name) ||
          data.helper.matchedService;
        if (service) {
          setForm((current) => ({
            ...current,
            city: current.city || data.helper.city,
            postalCode: current.postalCode || data.helper.postalCode,
            country: current.country || data.helper.country,
            agreedAmount: current.customOffer
              ? current.agreedAmount
              : String(
                  service.rateType === "hourly" && Number(current.hours) > 0
                    ? service.rateAmount * Number(current.hours)
                    : service.rateAmount,
                ),
          }));
        }
      })
      .catch((err) => {
        setHelper(null);
        setError(err instanceof Error ? err.message : "Could not load this helper");
      })
      .finally(() => setLoadingHelper(false));
  }, [id, category?.name, serviceId]);

  useEffect(() => {
    if (!user || !id) return;
    api<{ favorites: HelperListing[] }>("/api/favorites")
      .then((data) => setFavorited(data.favorites.some((item) => item.id === id)))
      .catch(() => setFavorited(false));
  }, [user?.id, id]);

  useLiveReload(() => {
    if (!id) return;
    api<{ helper: HelperListing; reviews: ReviewDto[] }>(`/api/helpers/${id}`)
      .then((data) => {
        setHelper(data.helper);
        setReviews(data.reviews);
      })
      .catch((err) => {
        setHelper(null);
        setError(err instanceof Error ? err.message : "Could not load this helper");
      });
    if (!user) return;
    api<{ favorites: HelperListing[] }>("/api/favorites")
      .then((data) => setFavorited(data.favorites.some((item) => item.id === id)))
      .catch(() => setFavorited(false));
  });

  const service = useMemo(() => {
    if (!helper) return undefined;
    return (
      helper.services.find((item) => item.id === serviceId) ||
      helper.services.find((item) => item.category === category?.name) ||
      helper.matchedService
    );
  }, [helper, serviceId, category?.name]);

  const lockedAmount = service
    ? service.rateType === "hourly" && Number(form.hours) > 0
      ? service.rateAmount * Number(form.hours)
      : service.rateAmount
    : Number(form.agreedAmount) || 0;
  const parsedAmount = Number(form.agreedAmount);
  const displayAmount = form.customOffer
    ? form.agreedAmount !== "" && Number.isFinite(parsedAmount) && parsedAmount > 0
      ? parsedAmount
      : 0
    : lockedAmount;

  if (datingCategory) {
    if (!datingEnabled) {
      return (
        <div className="card">
          <h1>Dating is not currently available</h1>
          <p className="muted">Bunny is focused on Jobs and Marketplace for now.</p>
          <Link className="btn" to="/">Back home</Link>
        </div>
      );
    }
    return (
      <div className="card">
        <h1>Dating matches use a private chat</h1>
        <p className="muted">Dating is not a job booking. Open Dating to like profiles and chat with matches.</p>
        <Link className="btn" to="/dating">Open Dating</Link>
      </div>
    );
  }

  if (loadingHelper && !helper) return <p>Loading helper…</p>;
  if (!helper) return <div className="error">{error || "Could not load this helper"}</div>;

  function goAuth(path: string) {
    saveDraft(draftKey, form);
    navigate(withReturnTo(path, returnTo));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      goAuth("/login");
      return;
    }
    if (!helper) return;
    const blocked = contactInfoError(form.description, form.neighborhood) || prohibitedServicesError(form.description, form.neighborhood);
    if (blocked) {
      setError(blocked);
      return;
    }
    if (!(displayAmount > 0)) {
      setError("Enter an agreed job price");
      return;
    }
    setError("");
    setNotice("");
    try {
      const data = await api<{ job: { id: string } }>("/api/bookings", {
        method: "POST",
        body: JSON.stringify({
          helperId: helper.id,
          category: category?.name || service?.category,
          serviceId: service?.id,
          ...form,
          hours: Number(form.hours) > 0 ? Number(form.hours) : undefined,
          agreedAmount: displayAmount,
        }),
      });
      clearDraft(draftKey);
      navigate(`/jobs/${data.job.id}`);
    } catch (err) {
      saveDraft(draftKey, form);
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        setNotice(err.message);
      }
      else if (err instanceof ApiError && err.code === "PAYMENT_METHOD_REQUIRED") goAuth("/wallet");
      else setError(err instanceof Error ? err.message : "Could not book helper");
    }
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="spread">
          <h1>{helper.name}</h1>
          <span className="badge">{helper.averageRating ? `${helper.averageRating}★ · ${helper.reviewCount} reviews` : "New helper"}</span>
        </div>
        <p className="muted">{locationLabel(helper)}</p>
        <HelperBadges helper={helper} />
        <p>{helper.serviceExperience || helper.bio}</p>
        <p className="muted">{helper.availability || "Availability on request"}</p>
        {user && user.id !== helper.id && (
          <button
            className="btn secondary"
            type="button"
            disabled={favoriteBusy}
            onClick={async () => {
              setError("");
              setFavoriteBusy(true);
              try {
                if (favorited) await api(`/api/favorites/${helper.id}`, { method: "DELETE" });
                else await api(`/api/favorites/${helper.id}`, { method: "POST" });
                setFavorited(!favorited);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not update favorite");
              } finally {
                setFavoriteBusy(false);
              }
            }}
          >
            {favoriteBusy ? "Saving…" : favorited ? "Remove favorite" : "Favorite helper"}
          </button>
        )}
        <div className="row">
          {helper.services.map((item) => (
            <Link
              key={item.id}
              className="badge"
              to={`/helpers/${helper.id}?service=${item.id}&category=${item.isCustom ? "other" : catalog.find((entry) => entry.name === item.category)?.slug || categoryByName(item.category)?.slug || ""}`}
            >
              {item.isCustom ? item.title : item.category}: {formatMoney(item.rateAmount, item.currency, localeForCountry(helper.country))}
              {item.rateType === "hourly" ? "/hr" : " flat"}
            </Link>
          ))}
        </div>
      </div>

      <form className="card" onSubmit={onSubmit}>
        <h2>Book Helper</h2>
        {!user && <p className="notice">Sign in and start a {priceLabel} membership to book. <Link to={withReturnTo("/login", returnTo)}>Sign in</Link></p>}
        {user && !user.membershipActive && <p className="notice">You can notify this helper that you want to hire them. Activate a {priceUsdWithTax} membership to message and complete hiring. <Link to={withReturnTo("/membership", returnTo)}>See membership</Link></p>}
        {notice ? (
          <div className="notice">
            <p>{notice}</p>
            <Link className="btn" to={withReturnTo("/membership", returnTo)}>Activate membership ({priceUsdWithTax}) to message and hire</Link>
          </div>
        ) : null}
        {error && <div className="error">{error}</div>}
        <p className="muted">
          {service?.isCustom ? `Custom service: ${service.title}` : `Category: ${category?.name || service?.category}`}
        </p>
        {service?.isCustom && <p>{service.description}</p>}
        <label className="field">What do you need done?<textarea required minLength={10} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <p className="muted">See the <Link to="/guidelines">Community Guidelines</Link> for posting rules.</p>
        <ContactInfoWarning values={[form.description, form.neighborhood]} />
        <ProhibitedServicesWarning values={[form.description, form.neighborhood]} />
        <div className="filters">
          <label className="field">Date<input type="date" value={form.preferredDate} onChange={(e) => setForm({ ...form, preferredDate: e.target.value })} /></label>
          <label className="field">Time<input type="time" value={form.preferredTime} onChange={(e) => setForm({ ...form, preferredTime: e.target.value })} /></label>
          <label className="field">Address<input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
          <label className="field">Neighborhood<input value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} /></label>
          <div className="field">
            <span id="helper-country-label">Country</span>
            <CountrySelect labelledBy="helper-country-label" value={form.country} onChange={(country) => setForm({ ...form, country })} />
          </div>
          <label className="field">City<input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
          <label className="field">Postal code<input required value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></label>
          {service?.rateType === "hourly" && (
            <label className="field">Hours (optional)<input type="number" min={0} step="any" value={form.hours} onChange={(e) => {
              const hours = e.target.value;
              const nextHours = Number(hours);
              setForm({
                ...form,
                hours,
                agreedAmount: form.customOffer
                  ? form.agreedAmount
                  : String(nextHours > 0 ? service.rateAmount * nextHours : service.rateAmount),
              });
            }} /></label>
          )}
          <label className="field">
            Agreed job price
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.customOffer ? form.agreedAmount : form.agreedAmount || String(lockedAmount)}
              onChange={(e) => setForm({ ...form, customOffer: true, agreedAmount: e.target.value })}
            />
          </label>
        </div>
        <p className="muted">{NO_MINIMUM_HOURS_NOTE}. You can agree on a flat job price or any flexible duration.</p>
        <div className="checkout-summary">
          <div>Agreed job price: {formatMoney(displayAmount, service?.currency || helper.currency, localeForCountry(helper.country))}</div>
          <div>$0 Bunny service fee — covered by your {priceMo} membership</div>
          <div className="muted">Protected Payment: payment held until you approve after PIN check-in, proof photos, and sign-off.</div>
        </div>
        <ProtectedPaymentStrip />
        <button className="btn" type="submit">{user && !user.membershipActive ? "Notify helper I want to hire" : "Book and authorize payment"}</button>
      </form>

      {reviews.length > 0 && (
        <div className="card">
          <h2>Reviews</h2>
          {reviews.map((review) => (
            <p key={review.id}><span className="stars">{"★".repeat(review.rating)}</span> {review.comment}</p>
          ))}
        </div>
      )}
    </div>
  );
}
