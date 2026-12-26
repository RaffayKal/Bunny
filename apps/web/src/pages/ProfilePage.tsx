import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CATEGORY_GROUPS, CURRENCIES, CUSTOM_SERVICE_DEFAULT_GROUP, CUSTOM_SERVICE_GROUPS, MARKETPLACE_CONTENT_BLOCKED_MESSAGE, NO_MINIMUM_HOURS_NOTE, contactInfoError, datingContactInfoError, findAdvertisingSpam, currencyForCountry, formatMoney, paidJobCategories, prohibitedServicesError, type CategorySummary, type HelperServiceDto, type SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { usePlatformControls } from "../lib/platformControls";
import { compressSelfieFile } from "../lib/selfie";
import { CountrySelect } from "../components/CountrySelect";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { ProhibitedServicesWarning } from "../components/ProhibitedServicesWarning";
import { DeleteAccountCard } from "../components/DeleteAccountCard";
import { LocationDiscoverControls } from "../components/LocationDiscoverControls";
import { RoyalMember } from "../components/RoyalChrome";
import { DividerGem } from "../components/Ornaments";
import { clearDraft, consumeReturnTo, loadDraft, readReturnTo } from "../lib/drafts";
import { useLiveReload } from "../lib/liveSync";

export function ProfilePage() {
  const { user, loading, setUser } = useAuth();
  const { datingEnabled } = usePlatformControls();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = readReturnTo(location.search);
  const [form, setForm] = useState({
    name: user?.name || "",
    country: user?.country || "US",
    city: user?.city || "",
    postalCode: user?.postalCode || "",
    bio: user?.bio || "",
    availability: user?.availability || "",
    serviceExperience: user?.serviceExperience || "",
  });
  const [offerServices, setOfferServices] = useState(user?.offerServices || false);
  const [availableToday, setAvailableToday] = useState(user?.availableToday || false);
  const [bringsOwnTools, setBringsOwnTools] = useState(user?.bringsOwnTools || false);
  const [hasTruckVan, setHasTruckVan] = useState(user?.hasTruckVan || false);
  const [selected, setSelected] = useState<Record<string, { rateType: "hourly" | "flat"; rateAmount: number; experience: string }>>(
    Object.fromEntries(
      (user?.services || [])
        .filter((service) => !service.isCustom)
        .map((service) => [
          service.category,
          { rateType: service.rateType, rateAmount: service.rateAmount, experience: service.experience },
        ]),
    ),
  );
  const [customServices, setCustomServices] = useState<HelperServiceDto[]>(
    (user?.services || []).filter((service) => service.isCustom),
  );
  const [customForm, setCustomForm] = useState({
    id: "",
    title: "",
    description: "",
    rateType: "hourly" as "hourly" | "flat",
    rateAmount: 40,
    currency: user?.currency || "USD",
    categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
  });
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [contactMethod, setContactMethod] = useState<"email" | "phone">("email");
  const [resending, setResending] = useState(false);
  const [contactValue, setContactValue] = useState(user?.email || "");
  const [selfiePreview, setSelfiePreview] = useState("");
  const [selfieBusy, setSelfieBusy] = useState(false);
  const [stripeBusy, setStripeBusy] = useState(false);
  const [refreshingIdentity, setRefreshingIdentity] = useState(false);
  const [refreshingBackground, setRefreshingBackground] = useState(false);
  const [identitySaved, setIdentitySaved] = useState("");
  const [identityError, setIdentityError] = useState("");
  const [backgroundSaved, setBackgroundSaved] = useState("");
  const [backgroundError, setBackgroundError] = useState("");
  const [checkrEnabled, setCheckrEnabled] = useState(false);
  const [checkrReady, setCheckrReady] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<{
    verified: boolean;
    status: "none" | "pending" | "approved" | "rejected";
    submissionId: string | null;
    rejectionReason: string | null;
  } | null>(null);

  async function refreshVerificationStatus() {
    try {
      const data = await api<{
        verified: boolean;
        status: "none" | "pending" | "approved" | "rejected";
        submissionId: string | null;
        rejectionReason: string | null;
      }>("/api/verification/status");
      setVerificationStatus(data);
    } catch {
      setVerificationStatus(null);
    }
  }

  useEffect(() => {
    void api<{ categories: CategorySummary[]; checkrEnabled?: boolean }>("/api/meta").then((data) => {
      setCatalog(paidJobCategories(data.categories || []));
      setCheckrEnabled(Boolean(data.checkrEnabled));
      setCheckrReady(true);
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    void refreshVerificationStatus();
  }, [user?.id, user?.verifiedBadge]);

  useLiveReload(() => {
    if (!user) return;
    void refreshVerificationStatus();
  });

  useEffect(() => {
    const applyDraft = () => {
      const draft = loadDraft<{ title: string; description: string; rateAmount: number; categoryGroup: string }>("bunny_custom_service_draft");
      if (!draft) return;
      setCustomForm((current) => ({
        ...current,
        id: "",
        title: draft.title,
        description: draft.description,
        rateAmount: draft.rateAmount || current.rateAmount,
        categoryGroup: draft.categoryGroup || current.categoryGroup,
      }));
      clearDraft("bunny_custom_service_draft");
    };
    applyDraft();
    window.addEventListener("bunny-assistant-draft", applyDraft);
    return () => window.removeEventListener("bunny-assistant-draft", applyDraft);
  }, []);

  useEffect(() => {
    if (!user?.verifiedBadge) return;
    const next = readReturnTo(location.search);
    if (next !== "/dating" && location.hash !== "#verification") return;
    if (!next.startsWith("/")) return;
    consumeReturnTo(location.search);
    navigate(next);
  }, [user?.verifiedBadge, location.search, navigate]);

  useEffect(() => {
    if (location.hash !== "#verification") return;
    let tries = 0;
    const scrollToVerification = () => {
      const card = document.getElementById("verification");
      if (!card) return false;
      card.scrollIntoView({ behavior: tries < 2 ? "smooth" : "auto", block: "start" });
      return true;
    };
    scrollToVerification();
    const timer = window.setInterval(() => {
      tries += 1;
      scrollToVerification();
      if (tries >= 16) window.clearInterval(timer);
    }, 120);
    return () => window.clearInterval(timer);
  }, [location.hash, user?.id, loading]);

  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || "",
      country: user.country || "US",
      city: user.city || "",
      postalCode: user.postalCode || "",
      bio: user.bio || "",
      availability: user.availability || "",
      serviceExperience: user.serviceExperience || "",
    });
    setOfferServices(user.offerServices || false);
    setAvailableToday(user.availableToday || false);
    setBringsOwnTools(user.bringsOwnTools || false);
    setHasTruckVan(user.hasTruckVan || false);
    setSelected(
      Object.fromEntries(
        (user.services || [])
          .filter((service) => !service.isCustom)
          .map((service) => [
            service.category,
            { rateType: service.rateType, rateAmount: service.rateAmount, experience: service.experience },
          ]),
      ),
    );
    setCustomServices((user.services || []).filter((service) => service.isCustom));
    setCustomForm((current) => ({ ...current, currency: current.id ? current.currency : user.currency || "USD" }));
    setContactValue((current) => (contactMethod === "email" ? user.email || current : current));
  }, [user, contactMethod]);

  if (loading) {
    return (
      <div className="card">
        <h1>Profile</h1>
        <p>Loading profile…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Profile</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const blocked = contactInfoError(form.name, form.bio, form.serviceExperience) || (findAdvertisingSpam(form.bio).blocked ? MARKETPLACE_CONTENT_BLOCKED_MESSAGE : "") || datingContactInfoError(form.bio) || prohibitedServicesError(form.bio, form.serviceExperience);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      const data = await api<{ user: SessionUser }>("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          ...form,
          currency: currencyForCountry(form.country),
        }),
      });
      setUser(data.user);
      setSaved("Profile saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile");
    }
  }

  async function persistServices(
    nextSelected = selected,
    nextOffer = offerServices,
    extras: { availableToday?: boolean; bringsOwnTools?: boolean; hasTruckVan?: boolean } = {},
    message = "Services saved",
  ) {
    const blocked = contactInfoError(form.serviceExperience, ...Object.values(nextSelected).map((service) => service.experience))
      || prohibitedServicesError(form.serviceExperience, ...Object.values(nextSelected).map((service) => service.experience));
    if (blocked) {
      setError(blocked);
      return false;
    }
    setError("");
    try {
      const services = Object.entries(nextSelected).map(([category, service]) => ({ category, ...service }));
      const offering = nextOffer && (services.length > 0 || customServices.length > 0);
      const data = await api<{ user: SessionUser }>("/api/users/me/services", {
        method: "PATCH",
        body: JSON.stringify({
          offerServices: offering,
          availability: form.availability,
          serviceExperience: form.serviceExperience,
          availableToday: extras.availableToday ?? availableToday,
          bringsOwnTools: extras.bringsOwnTools ?? bringsOwnTools,
          hasTruckVan: extras.hasTruckVan ?? hasTruckVan,
          services,
        }),
      });
      setUser(data.user);
      setOfferServices(Boolean(data.user.offerServices));
      setCustomServices((data.user.services || []).filter((service) => service.isCustom));
      setSaved(message);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save services");
      return false;
    }
  }

  async function saveServices(e: FormEvent) {
    e.preventDefault();
    await persistServices();
  }

  async function saveCustomService(e: FormEvent) {
    e.preventDefault();
    const blocked = contactInfoError(customForm.title, customForm.description) || prohibitedServicesError(customForm.title, customForm.description);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      const payload = {
        title: customForm.title,
        description: customForm.description,
        rateType: customForm.rateType,
        rateAmount: Number(customForm.rateAmount),
        currency: customForm.currency,
        categoryGroup: customForm.categoryGroup,
      };
      const data = customForm.id
        ? await api<{ user: SessionUser }>(`/api/users/me/custom-services/${customForm.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await api<{ user: SessionUser }>("/api/users/me/custom-services", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      setUser(data.user);
      setOfferServices(Boolean(data.user.offerServices));
      setCustomServices((data.user.services || []).filter((service) => service.isCustom));
      setCustomForm({
        id: "",
        title: "",
        description: "",
        rateType: "hourly",
        rateAmount: 40,
        currency: data.user.currency,
        categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
      });
      setSaved(customForm.id ? "Custom service updated" : "Custom service added");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save custom service");
    }
  }

  async function deleteCustomService(id: string) {
    setError("");
    try {
      const data = await api<{ user: SessionUser }>(`/api/users/me/custom-services/${id}`, { method: "DELETE" });
      setUser(data.user);
      setOfferServices(Boolean(data.user.offerServices));
      setCustomServices((data.user.services || []).filter((service) => service.isCustom));
      if (customForm.id === id) {
        setCustomForm({
          id: "",
          title: "",
          description: "",
          rateType: "hourly",
          rateAmount: 40,
          currency: data.user.currency,
          categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
        });
      }
      setSaved("Custom service deleted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete custom service");
    }
  }

  return (
    <div className="stack">
      {user.isAdmin ? (
        <Link className="card royal-owner-command" to="/admin">
          <p className="royal-kicker">Owner access</p>
          <h2>Owner Command Center</h2>
          <p>Open live platform controls, escalations, kill switches, and owner broadcasts.</p>
          <span className="btn">Open Command Center</span>
        </Link>
      ) : null}
      <section className="card">
        <h2>Location</h2>
        <p className="muted">Use my location is a single on/off switch. Turn it on for nearby sorting, or click again to turn it off and clear saved GPS.</p>
        <LocationDiscoverControls />
      </section>
      <form className="card" onSubmit={onSubmit}>
        <div className="spread">
          <div className="royal-seller-card">
            <RoyalMember name={user.name} />
            <h1>{user.name}</h1>
          </div>
          {user.membershipActive && <span className="badge">Active member</span>}
        </div>
        <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
        <p><Link to="/settings">Account Settings</Link></p>
        <p className="muted">
          Email {user.emailVerified ? "verified" : "not verified yet"}
          {user.verifiedBadge ? " · Verified helper" : ""}
          {user.backgroundCheckedBadge ? " · Background Checked" : ""}
        </p>
        {!user.emailVerified && (
          <button
            className="btn secondary"
            type="button"
            disabled={resending}
            onClick={async () => {
              setError("");
              setSaved("");
              setResending(true);
              try {
                await api("/api/auth/resend-verification", { method: "POST" });
                setSaved("Verification email sent");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not resend the verification email");
              } finally {
                setResending(false);
              }
            }}
          >
            {resending ? "Sending…" : "Resend verification email"}
          </button>
        )}
        {saved && <div className="notice">{saved}</div>}
        {error && <div className="error">{error}</div>}
        <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <div className="field">
          <span id="profile-country-label">Country</span>
          <CountrySelect labelledBy="profile-country-label" value={form.country} onChange={(country) => setForm({ ...form, country })} />
        </div>
        <label className="field">City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
        <label className="field">Postal code<input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></label>
        <label className="field">Bio<textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></label>
        <ContactInfoWarning values={[form.bio, form.serviceExperience]} />
        <button className="btn" type="submit">Save profile</button>
      </form>

      <form className="card" onSubmit={saveServices}>
        <h2>Offer Services</h2>
        <p className="muted">Save a service to appear on the Job Board and in category listings. Rates use your local currency ({user.currency}). {NO_MINIMUM_HOURS_NOTE}.</p>
        <p className="muted">See the <Link to="/guidelines">Community Guidelines</Link> for posting rules.</p>
        {error && <div className="error">{error}</div>}
        {!user.membershipActive && <p className="notice">Listing services is free. An active membership is required to send offers or accept bookings.</p>}
        <label className="row">
          <input
            type="checkbox"
            checked={offerServices}
            onChange={(e) => {
              const next = e.target.checked;
              const previous = offerServices;
              setOfferServices(next);
              void api<{ user: SessionUser }>("/api/users/me/settings", {
                method: "PATCH",
                body: JSON.stringify({ offerServices: next }),
              })
                .then((data) => {
                  setUser(data.user);
                  setOfferServices(Boolean(data.user.offerServices));
                  setSaved(next ? "Offer Services is on." : "Offer Services is off.");
                })
                .catch((err) => {
                  setOfferServices(previous);
                  setError(err instanceof Error ? err.message : "Could not update Offer Services");
                });
            }}
          />
          Offer Services
        </label>
        <label className="field">Availability<input value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} placeholder="Weekends and evenings" /></label>
        <label className="row"><input type="checkbox" checked={availableToday} onChange={(e) => { const next = e.target.checked; setAvailableToday(next); void persistServices(selected, offerServices, { availableToday: next }, "Availability updated"); }} /> Available Today</label>
        <label className="row"><input type="checkbox" checked={bringsOwnTools} onChange={(e) => { const next = e.target.checked; setBringsOwnTools(next); void persistServices(selected, offerServices, { bringsOwnTools: next }, "Tools preference updated"); }} /> Brings own tools</label>
        <label className="row"><input type="checkbox" checked={hasTruckVan} onChange={(e) => { const next = e.target.checked; setHasTruckVan(next); void persistServices(selected, offerServices, { hasTruckVan: next }, "Vehicle preference updated"); }} /> Has truck/van</label>
        {user.offerServices && (
          <p className="muted">{user.reliabilityPercent}% reliable · {user.completedJobsCount} completed jobs{user.topBunny ? " · Top Bunny" : ""}</p>
        )}
        <label className="field">Experience<textarea value={form.serviceExperience} onChange={(e) => setForm({ ...form, serviceExperience: e.target.value })} /></label>
        {[...new Set([...CATEGORY_GROUPS, ...catalog.map((category) => category.group)])].map((group) => (
          <div key={group}>
            <h3>{group}</h3>
            {catalog.filter((category) => category.group === group).map((category) => {
              const current = selected[category.name];
              return (
                <div key={category.slug} className="card" style={{ marginTop: 10 }}>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={Boolean(current)}
                      onChange={(e) => {
                        const next = { ...selected };
                        let nextOffer = offerServices;
                        if (e.target.checked) {
                          next[category.name] = { rateType: "hourly", rateAmount: 30, experience: "" };
                          nextOffer = true;
                          setOfferServices(true);
                        } else {
                          delete next[category.name];
                          if (Object.keys(next).length === 0 && customServices.length === 0) {
                            nextOffer = false;
                            setOfferServices(false);
                          }
                        }
                        setSelected(next);
                        void persistServices(next, nextOffer, {}, e.target.checked ? "Service added" : "Service removed");
                      }}
                    />
                    {category.icon} {category.name}
                  </label>
                  {current && (
                    <div className="filters">
                      <label className="field">Rate type
                        <select value={current.rateType} onChange={(e) => setSelected({ ...selected, [category.name]: { ...current, rateType: e.target.value as "hourly" | "flat" } })}>
                          <option value="hourly">Hourly</option>
                          <option value="flat">Flat</option>
                        </select>
                      </label>
                      <label className="field">Rate
                        <input type="number" value={current.rateAmount} onChange={(e) => setSelected({ ...selected, [category.name]: { ...current, rateAmount: Number(e.target.value) } })} />
                      </label>
                      <p className="muted">{formatMoney(current.rateAmount, user.currency)} {current.rateType === "hourly" ? "/hr" : "flat"}</p>
                      <label className="field">Category experience
                        <input value={current.experience} onChange={(e) => setSelected({ ...selected, [category.name]: { ...current, experience: e.target.value } })} />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        <ContactInfoWarning values={[form.serviceExperience, ...Object.values(selected).map((service) => service.experience)]} />
        <ProhibitedServicesWarning values={[form.serviceExperience, ...Object.values(selected).map((service) => service.experience)]} />
        <button className="btn" type="submit">Save services</button>
      </form>

      <form className="card" onSubmit={saveCustomService}>
        <h2>Custom Services / Custom Jobs I Can Help With</h2>
        <p className="muted">Add a custom title, description, rate, and optional category group. These appear in search, on Custom / Anything Else, and on the group you pick. Dating is a separate social tab, not a paid custom service. {NO_MINIMUM_HOURS_NOTE}.</p>
        <p className="muted">See the <Link to="/guidelines">Community Guidelines</Link> for posting rules.</p>
        {!user.membershipActive && <p className="notice">Custom service listings are free. An active membership is required to send offers or accept bookings.</p>}
        {customServices.map((service) => (
          <div key={service.id} className="card" style={{ marginTop: 10 }}>
            <div className="spread">
              <strong>{service.title}</strong>
              <span className="badge">{service.categoryGroup || CUSTOM_SERVICE_DEFAULT_GROUP}</span>
            </div>
            <p>{service.description}</p>
            <p className="muted">
              {formatMoney(service.rateAmount, service.currency)} {service.rateType === "hourly" ? "/hr" : "flat"}
            </p>
            <div className="row">
              <button
                className="btn secondary"
                type="button"
                onClick={() =>
                  setCustomForm({
                    id: service.id,
                    title: service.title,
                    description: service.description,
                    rateType: service.rateType,
                    rateAmount: service.rateAmount,
                    currency: service.currency,
                    categoryGroup: service.categoryGroup || CUSTOM_SERVICE_DEFAULT_GROUP,
                  })
                }
              >
                Edit
              </button>
              <button className="btn danger" type="button" onClick={() => void deleteCustomService(service.id)}>
                Delete
              </button>
            </div>
          </div>
        ))}
        <label className="field">Custom title<input required minLength={3} value={customForm.title} onChange={(e) => setCustomForm({ ...customForm, title: e.target.value })} /></label>
        <label className="field">Description<textarea required minLength={10} value={customForm.description} onChange={(e) => setCustomForm({ ...customForm, description: e.target.value })} /></label>
        <ContactInfoWarning values={[customForm.title, customForm.description]} />
        <ProhibitedServicesWarning values={[customForm.title, customForm.description]} />
        <div className="filters">
          <label className="field">Rate type
            <select value={customForm.rateType} onChange={(e) => setCustomForm({ ...customForm, rateType: e.target.value as "hourly" | "flat" })}>
              <option value="hourly">Hourly</option>
              <option value="flat">Flat</option>
            </select>
          </label>
          <label className="field">Rate amount
            <input type="number" min={1} value={customForm.rateAmount} onChange={(e) => setCustomForm({ ...customForm, rateAmount: Number(e.target.value) })} />
          </label>
          <label className="field">Currency
            <select value={customForm.currency} onChange={(e) => setCustomForm({ ...customForm, currency: e.target.value })}>
              {CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>{currency}</option>
              ))}
            </select>
          </label>
          <label className="field">Category group
            <select value={customForm.categoryGroup} onChange={(e) => setCustomForm({ ...customForm, categoryGroup: e.target.value })}>
              {CUSTOM_SERVICE_GROUPS.map((group) => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <button className="btn" type="submit">{customForm.id ? "Update custom service" : "Add custom service"}</button>
          {customForm.id && (
            <button
              className="btn secondary"
              type="button"
              onClick={() =>
                setCustomForm({
                  id: "",
                  title: "",
                  description: "",
                  rateType: "hourly",
                  rateAmount: 40,
                  currency: user.currency,
                  categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
                })
              }
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>

      <div className="card verification-card" id="verification">
        <h2>Identity verification</h2>
        <p>Submit a free selfie for admin review, or use Stripe Identity. A Verified badge appears on your profile only after an admin approves your photo, or after Stripe Identity completes.</p>
        {returnTo.startsWith("/") ? (
          <p className="muted">After you are verified, Bunny will return you to {returnTo === "/dating" ? "Dating" : "where you left off"}.</p>
        ) : null}
        {identitySaved && <div className="notice">{identitySaved}</div>}
        {identityError && <div className="error">{identityError}</div>}
        {user.verifiedBadge || verificationStatus?.status === "approved" ? (
          <span className="badge verified">Verified</span>
        ) : verificationStatus?.status === "pending" ? (
          <div className="notice verification-pending">
            <span className="badge warn">Pending admin review</span>
            <p>Your verification photo was submitted and is pending admin review. A Verified badge appears only after an admin approves it.</p>
          </div>
        ) : (
          <div className="identity-methods">
            {verificationStatus?.status === "rejected" ? (
              <div className="error">
                Your verification photo was not approved.
                {verificationStatus.rejectionReason ? ` Reason: ${verificationStatus.rejectionReason}.` : ""}
                {" "}Submit a new photo to try again.
              </div>
            ) : null}
            <div className="identity-method">
              <h3>{verificationStatus?.status === "rejected" ? "Submit a new verification photo" : "Submit verification photo"}</h3>
              <p className="muted">Confirm an email or phone number, then take or upload a live selfie. An admin reviews the photo before a Verified badge is granted. No membership is required.</p>
              <div className="row">
                <button
                  className={`btn ${contactMethod === "email" ? "" : "secondary"}`}
                  type="button"
                  onClick={() => {
                    setContactMethod("email");
                    setContactValue(user.email || "");
                  }}
                >
                  Email
                </button>
                <button
                  className={`btn ${contactMethod === "phone" ? "" : "secondary"}`}
                  type="button"
                  onClick={() => {
                    setContactMethod("phone");
                    setContactValue("");
                  }}
                >
                  Phone
                </button>
              </div>
              <label className="field">
                {contactMethod === "email" ? "Email" : "Phone"}
                <input
                  type={contactMethod === "email" ? "email" : "tel"}
                  value={contactValue}
                  onChange={(e) => setContactValue(e.target.value)}
                  autoComplete={contactMethod === "email" ? "email" : "tel"}
                  placeholder={contactMethod === "email" ? "you@example.com" : "Phone number"}
                />
              </label>
              <label className="field">
                Live selfie
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setIdentityError("");
                    try {
                      const dataUrl = await compressSelfieFile(file);
                      setSelfiePreview(dataUrl);
                    } catch (err) {
                      setSelfiePreview("");
                      setIdentityError(err instanceof Error ? err.message : "Could not read that selfie photo");
                    }
                  }}
                />
              </label>
              {selfiePreview ? <img className="selfie-preview" src={selfiePreview} alt="Selfie preview" /> : null}
              <button
                className="btn"
                type="button"
                disabled={selfieBusy}
                onClick={async () => {
                  setIdentityError("");
                  setIdentitySaved("");
                  if (!selfiePreview) {
                    setIdentityError("Take or upload a live selfie to verify");
                    return;
                  }
                  setSelfieBusy(true);
                  try {
                    const data = await api<{ verified: boolean; status: string; message?: string; user: SessionUser }>("/api/verification/selfie", {
                      method: "POST",
                      body: JSON.stringify({
                        contactMethod,
                        contactValue,
                        selfieDataUrl: selfiePreview,
                      }),
                    });
                    setUser(data.user);
                    await refreshVerificationStatus();
                    setIdentitySaved(data.message || "Your verification photo was submitted and is pending admin review.");
                    setSelfiePreview("");
                  } catch (err) {
                    setIdentityError(err instanceof Error ? err.message : "Could not submit selfie verification");
                  } finally {
                    setSelfieBusy(false);
                  }
                }}
              >
                {selfieBusy ? "Submitting…" : verificationStatus?.status === "rejected" ? "Submit a new verification photo" : "Submit verification photo"}
              </button>
            </div>
            <div className="identity-method">
              <h3>Verify with Stripe Identity</h3>
              <p className="muted">Use Stripe Identity as an alternative document check.</p>
              <button
                className="btn secondary"
                type="button"
                disabled={stripeBusy}
                onClick={async () => {
                  setIdentityError("");
                  setIdentitySaved("");
                  setStripeBusy(true);
                  try {
                    const data = await api<{ simulated: boolean; url?: string; user?: SessionUser }>("/api/verification/stripe-identity", { method: "POST" });
                    if (data.url) {
                      window.location.href = data.url;
                      return;
                    }
                    if (data.user) {
                      setUser(data.user);
                      if (data.user.verifiedBadge) {
                        const next = consumeReturnTo(location.search);
                        if (next.startsWith("/")) navigate(next);
                      }
                    }
                    setIdentitySaved("Identity verification started");
                  } catch (err) {
                    setIdentityError(err instanceof Error ? err.message : "Could not start identity verification");
                  } finally {
                    setStripeBusy(false);
                  }
                }}
              >
                {stripeBusy ? "Starting Stripe Identity…" : "Verify with Stripe Identity"}
              </button>
            </div>
          </div>
        )}
        <button
          className="btn secondary"
          type="button"
          disabled={refreshingIdentity}
          onClick={async () => {
            setIdentityError("");
            setIdentitySaved("");
            setRefreshingIdentity(true);
            try {
              const data = await api<{ user: SessionUser; verified?: boolean }>("/api/verification/stripe-identity/sync", { method: "POST" });
              setUser(data.user);
              await refreshVerificationStatus();
              setIdentitySaved(data.user.verifiedBadge ? "Verification status refreshed" : "Verification is not complete yet");
            } catch (err) {
              setIdentityError(err instanceof Error ? err.message : "Could not refresh verification status");
            } finally {
              setRefreshingIdentity(false);
            }
          }}
        >
          {refreshingIdentity ? "Refreshing…" : "Refresh verification status"}
        </button>
      </div>
      {user.offerServices && checkrReady && (checkrEnabled || import.meta.env.DEV) ? (
      <div className="card">
        <h2>Background check</h2>
        <p>Workers can complete an optional Checkr background check to receive a Background Checked badge. This check is worker-only.</p>
        {backgroundSaved && <div className="notice">{backgroundSaved}</div>}
        {backgroundError && <div className="error">{backgroundError}</div>}
        {user.backgroundCheckedBadge ? (
          <span className="badge">Background Checked</span>
        ) : (
          <button
            className="btn"
            type="button"
            onClick={async () => {
              setBackgroundError("");
              setBackgroundSaved("");
              try {
                const data = await api<{ simulated: boolean; invitationUrl?: string; user?: SessionUser }>("/api/verification/background-check", { method: "POST" });
                if (data.invitationUrl) {
                  window.location.href = data.invitationUrl;
                  return;
                }
                if (data.user) setUser(data.user);
                setBackgroundSaved(data.simulated ? "Background check completed" : "Background check started");
              } catch (err) {
                setBackgroundError(err instanceof Error ? err.message : "Could not start background check");
              }
            }}
          >
            Start optional background check
          </button>
        )}
        <button
          className="btn secondary"
          type="button"
          disabled={refreshingBackground}
          onClick={async () => {
            setBackgroundError("");
            setBackgroundSaved("");
            setRefreshingBackground(true);
            try {
              const data = await api<{ user: SessionUser; backgroundChecked?: boolean }>("/api/verification/background-check/sync", { method: "POST" });
              setUser(data.user);
              setBackgroundSaved(data.user.backgroundCheckedBadge ? "Background check status refreshed" : "Background check is not complete yet");
            } catch (err) {
              setBackgroundError(err instanceof Error ? err.message : "Could not refresh background check status");
            } finally {
              setRefreshingBackground(false);
            }
          }}
        >
          {refreshingBackground ? "Refreshing…" : "Refresh background check status"}
        </button>
      </div>
      ) : null}
      <div className="card">
        <h2>Legal</h2>
        <div className="row">
          {datingEnabled ? <Link className="btn secondary" to="/dating">Dating profile</Link> : null}
          <Link className="btn secondary" to="/terms">Terms of Service</Link>
          <Link className="btn secondary" to="/guidelines">Community Guidelines</Link>
          <Link className="btn secondary" to="/privacy">Privacy Policy</Link>
          <Link className="btn secondary" to="/safety">Payment Protection & Safety</Link>
        </div>
      </div>
      <div className="card">
        <h2>Payments</h2>
        <p>Save a card or linked local bank account for booking, and set up payouts if you offer services.</p>
        <Link className="btn secondary" to="/wallet">Open wallet</Link>
      </div>
      <div className="card">
        <h2>Custom job requests</h2>
        <p>Post a one-off job, review helper offers, or browse open requests.</p>
        <div className="row">
          <Link className="btn" to="/custom-requests/new">Post Custom Job</Link>
          <Link className="btn secondary" to="/custom-requests">Custom Requests</Link>
        </div>
      </div>
      <DeleteAccountCard />
    </div>
  );
}
