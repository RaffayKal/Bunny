import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
  MARKETPLACE_CONDITION_LABELS,
  MARKETPLACE_FULFILLMENT,
  MARKETPLACE_FULFILLMENT_LABELS,
  MARKETPLACE_MAX_PHOTOS,
  MARKETPLACE_MIN_PHOTOS,
  marketplaceContentError,
  marketplacePhotoCounter,
  type MarketplaceListingDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { DividerGem } from "../components/Ornaments";
import { BunnyListingHelper } from "../components/BunnyListingHelper";
import { UseCurrentLocationButton } from "../components/UseCurrentLocationButton";
import { MarketplaceSafetyCallout } from "../components/MarketplaceSafetyCallout";

async function filesToDataUrls(files: File[]) {
  return Promise.all(
    files.map(
      (file) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        }),
    ),
  );
}

type DraftPhoto = { id: string; dataUrl: string };

export function MarketplaceSellPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sellerNote, setSellerNote] = useState("");
  const [price, setPrice] = useState("25");
  const [negotiable, setNegotiable] = useState(true);
  const [category, setCategory] = useState<(typeof MARKETPLACE_CATEGORIES)[number]>("Furniture");
  const [condition, setCondition] = useState<(typeof MARKETPLACE_CONDITIONS)[number]>("good");
  const [fulfillment, setFulfillment] = useState<(typeof MARKETPLACE_FULFILLMENT)[number]>("pickup");
  const [country, setCountry] = useState(user?.country || "US");
  const [state, setState] = useState("");
  const [county, setCounty] = useState("");
  const [city, setCity] = useState(user?.city || "");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [coverId, setCoverId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);

  const contactError = marketplaceContentError(title, description, sellerNote);
  const photoCount = photos.length;
  const canPublish = photoCount >= MARKETPLACE_MIN_PHOTOS && !contactError;

  const orderedPhotos = useMemo(() => {
    if (!coverId) return photos;
    const cover = photos.find((photo) => photo.id === coverId);
    return cover ? [cover, ...photos.filter((photo) => photo.id !== coverId)] : photos;
  }, [photos, coverId]);

  if (authLoading) {
    return (
      <div className="card">
        <h1>Sell an Item</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Sell an Item</h1>
        <p>Sign in to list an item on Bunny Marketplace. Listing is free.</p>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function addFiles(fileList: FileList | null) {
    const remaining = MARKETPLACE_MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setError("Marketplace listings can include up to 8 photos.");
      return;
    }
    const selected = fileList ? Array.from(fileList).slice(0, remaining) : [];
    const dataUrls = await filesToDataUrls(selected);
    const next = dataUrls.map((dataUrl) => ({ id: crypto.randomUUID(), dataUrl }));
    setPhotos((current) => {
      const merged = [...current, ...next].slice(0, MARKETPLACE_MAX_PHOTOS);
      if (!coverId && merged[0]) setCoverId(merged[0].id);
      return merged;
    });
  }

  function movePhoto(id: string, direction: -1 | 1) {
    setPhotos((current) => {
      const index = current.findIndex((photo) => photo.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item!);
      return copy;
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (photos.length < MARKETPLACE_MIN_PHOTOS) {
      setError(marketplacePhotoCounter(photos.length));
      return;
    }
    if (contactError) {
      setError(contactError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await api<{ listing: MarketplaceListingDto }>("/api/marketplace/listings", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          sellerNote,
          priceCents: Math.round(Number(price || 0) * 100),
          negotiable,
          category,
          condition,
          fulfillment,
          country,
          state,
          county,
          city,
          ...(latitude != null && longitude != null ? { latitude, longitude } : {}),
        }),
      });
      for (const photo of orderedPhotos) {
        await api(`/api/marketplace/listings/${created.listing.id}/photos`, {
          method: "POST",
          body: JSON.stringify({ photo: photo.dataUrl }),
        });
      }
      const published = await api<{ listing: MarketplaceListingDto }>(`/api/marketplace/listings/${created.listing.id}/publish`, {
        method: "POST",
      });
      navigate(`/marketplace/${published.listing.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish listing");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack marketplace-sell royal-atelier" onSubmit={(event) => void onSubmit(event)}>
      <div className="spread">
        <div>
          <h1>Sell an Item</h1>
          <p className="muted">$0 listing fees and $0 seller commissions. Upload 3 to 8 real photos of the item before publishing.</p>
        </div>
        <Link className="btn secondary" to="/marketplace">Back to Marketplace</Link>
      </div>
      <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
      <MarketplaceSafetyCallout />
      <BunnyListingHelper
        kind="listing"
        onApply={(draft) => {
          setTitle(draft.title);
          setDescription(draft.description);
          if (draft.suggestedPriceUsd > 0) setPrice(String(draft.suggestedPriceUsd));
          setStep(1);
        }}
      />
      <div className="mode-switch" role="tablist" aria-label="Sell steps">
        {["Photos", "Details", "Price", "Publish"].map((label, index) => (
          <button key={label} type="button" className={step === index ? "active" : ""} onClick={() => setStep(index)}>{label}</button>
        ))}
      </div>

      {step === 0 && (
      <>
      <label className="marketplace-drop">
        <strong>{marketplacePhotoCounter(photoCount)}</strong>
        <span className="muted">Add clear photos of the actual item. Cover photo, reorder, and delete are available before you publish.</span>
        <input type="file" accept="image/*" multiple onChange={(event) => void addFiles(event.target.files)} />
      </label>

      <div className="marketplace-photo-editor">
        {photos.map((photo, index) => (
          <div key={photo.id} className={`marketplace-photo-tile ${coverId === photo.id || (!coverId && index === 0) ? "cover" : ""}`}>
            <img src={photo.dataUrl} alt={`Item photo ${index + 1}`} />
            <div className="row">
              <button type="button" className="btn secondary" onClick={() => setCoverId(photo.id)}>Cover</button>
              <button type="button" className="btn secondary" onClick={() => movePhoto(photo.id, -1)}>Up</button>
              <button type="button" className="btn secondary" onClick={() => movePhoto(photo.id, 1)}>Down</button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setPhotos((current) => current.filter((item) => item.id !== photo.id));
                  if (coverId === photo.id) setCoverId("");
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      </>
      )}

      {step === 1 && (
      <>
      <div className="field"><label>Title</label><input value={title} onChange={(event) => setTitle(event.target.value)} required /></div>
      <div className="field"><label>Description</label><textarea value={description} onChange={(event) => setDescription(event.target.value)} required rows={5} /></div>
      <div className="field"><label>Seller note</label><input value={sellerNote} onChange={(event) => setSellerNote(event.target.value)} placeholder="Optional pickup notes" /></div>
      {contactError ? <div className="error">{contactError}</div> : null}
      </>
      )}

      {step === 2 && (
      <>
      <div className="marketplace-filters">
        <div className="field"><label>Price (USD)</label><input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} /></div>
        <label className="row"><input type="checkbox" checked={negotiable} onChange={(event) => setNegotiable(event.target.checked)} /> Negotiable / OBO</label>
        <div className="field">
          <label>Category</label>
          <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
            {MARKETPLACE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Condition</label>
          <select value={condition} onChange={(event) => setCondition(event.target.value as typeof condition)}>
            {MARKETPLACE_CONDITIONS.map((item) => <option key={item} value={item}>{MARKETPLACE_CONDITION_LABELS[item]}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Fulfillment</label>
          <select value={fulfillment} onChange={(event) => setFulfillment(event.target.value as typeof fulfillment)}>
            {MARKETPLACE_FULFILLMENT.map((item) => <option key={item} value={item}>{MARKETPLACE_FULFILLMENT_LABELS[item]}</option>)}
          </select>
        </div>
      </div>

      <div className="marketplace-filters">
        <CountrySelect label="Country" value={country} onChange={setCountry} />
        <div className="field"><label>State / region</label><input value={state} onChange={(event) => setState(event.target.value)} /></div>
        <div className="field"><label>County</label><input value={county} onChange={(event) => setCounty(event.target.value)} /></div>
        <div className="field"><label>City</label><input value={city} onChange={(event) => setCity(event.target.value)} required /></div>
        <UseCurrentLocationButton
          active={latitude != null && longitude != null}
          onLocated={(coords) => { setLatitude(coords.latitude); setLongitude(coords.longitude); }}
          onCleared={() => { setLatitude(null); setLongitude(null); }}
        />
      </div>
      </>
      )}

      {step === 3 && (
        <div className="card featured">
          <h2>Ready to publish</h2>
          <p>{title || "Untitled listing"} · ${price || "0"} · {MARKETPLACE_CONDITION_LABELS[condition]}</p>
          <p className="muted">{photoCount} photos · $0 listing fees · $0 seller commissions</p>
        </div>
      )}

      <div className="row">
        {step > 0 ? <button className="btn secondary" type="button" onClick={() => setStep((value) => value - 1)}>Back</button> : null}
        {step < 3 ? <button className="btn secondary" type="button" onClick={() => setStep((value) => value + 1)}>Next</button> : null}
      </div>

      {error ? <div className="error">{error}</div> : null}
      <button className="btn" type="submit" disabled={busy || !canPublish}>
        {busy ? "Publishing…" : photoCount < MARKETPLACE_MIN_PHOTOS ? marketplacePhotoCounter(photoCount) : "Publish listing"}
      </button>
    </form>
  );
}
