import { useState } from "react";
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_REPORT_REASON_LABELS,
  formatMarketplacePrice,
  type AdminMarketplaceListingDto,
  type AdminMarketplaceReportDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { AuthImage } from "../components/AuthImage";
import { AdminConfirmDelete } from "../components/AdminConfirmDelete";

type MarketplaceQuery = {
  q: string;
  category: string;
  city: string;
  county: string;
  status: string;
  minPrice: string;
  maxPrice: string;
  minPhotos: string;
  minReports: string;
};

export function AdminMarketplacePanel({
  listings,
  reports,
  query,
  reportStatus,
  onQuery,
  onReportStatus,
  onReload,
  onError,
  onLightbox,
}: {
  listings: AdminMarketplaceListingDto[];
  reports: AdminMarketplaceReportDto[];
  query: MarketplaceQuery;
  reportStatus: string;
  onQuery: (query: MarketplaceQuery) => void;
  onReportStatus: (status: string) => void;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  onLightbox: (src: string, alt: string) => void;
}) {
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState<null | { title: string; warning: string; run: () => Promise<void> }>(null);

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    try {
      await work();
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not update Marketplace moderation");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="stack">
      {notice && <div className="notice">{notice}</div>}
      {pendingDelete && (
        <AdminConfirmDelete
          title={pendingDelete.title}
          warning={pendingDelete.warning}
          busy={Boolean(busy)}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            await pendingDelete.run();
            setPendingDelete(null);
          }}
        />
      )}
      <div className="card">
        <h2>Marketplace Listings</h2>
        <p className="muted">Search Buy & Sell listings, remove or restore them, mark items sold, and suspend sellers.</p>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            void onReload();
          }}
        >
          <input placeholder="Search title, seller, city, or county" value={query.q} onChange={(e) => onQuery({ ...query, q: e.target.value })} />
          <select value={query.category} onChange={(e) => onQuery({ ...query, category: e.target.value })}>
            <option value="">All categories</option>
            {MARKETPLACE_CATEGORIES.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
          <input placeholder="City" value={query.city} onChange={(e) => onQuery({ ...query, city: e.target.value })} />
          <input placeholder="County" value={query.county} onChange={(e) => onQuery({ ...query, county: e.target.value })} />
          <select value={query.status} onChange={(e) => onQuery({ ...query, status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="sold">Sold</option>
            <option value="removed">Removed</option>
            <option value="draft">Draft</option>
          </select>
          <input placeholder="Min price" value={query.minPrice} onChange={(e) => onQuery({ ...query, minPrice: e.target.value })} />
          <input placeholder="Max price" value={query.maxPrice} onChange={(e) => onQuery({ ...query, maxPrice: e.target.value })} />
          <input placeholder="Min photos" value={query.minPhotos} onChange={(e) => onQuery({ ...query, minPhotos: e.target.value })} />
          <input placeholder="Min reports" value={query.minReports} onChange={(e) => onQuery({ ...query, minReports: e.target.value })} />
          <button className="btn" type="submit">Filter</button>
        </form>
        {listings.length === 0 && <p className="muted">No Marketplace listings match these filters.</p>}
        {listings.map((listing) => (
          <div key={listing.id} className="card admin-moderation-card">
            <div className="spread">
              <div>
                <strong>{listing.title}</strong>
                <div className="muted">
                  {listing.seller.name} ({listing.seller.email}) · {listing.city}{listing.county ? `, ${listing.county}` : ""} · {listing.category}
                </div>
              </div>
              <div className="row">
                <span className="badge">{listing.status}</span>
                {listing.seller.suspended && <span className="badge warn">Seller suspended</span>}
                <span className="badge">{formatMarketplacePrice(listing.priceCents)}</span>
                <span className="badge">{listing.photoCount} photos</span>
                <span className="badge">{listing.reportCount} reports</span>
              </div>
            </div>
            <p>{listing.description}</p>
            {listing.photos.length > 0 && (
              <div className="gallery">
                {listing.photos.map((photo) => (
                  <AuthImage
                    key={photo.id}
                    src={photo.url}
                    alt={listing.title}
                    onClick={(src) => onLightbox(src, listing.title)}
                  />
                ))}
              </div>
            )}
            <div className="row">
              {listing.status === "removed" ? (
                <button className="btn" disabled={Boolean(busy)} onClick={() => void run(`restore-${listing.id}`, async () => {
                  await api(`/api/admin/marketplace/listings/${listing.id}/restore`, { method: "POST" });
                })}>Restore listing</button>
              ) : (
                <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`remove-${listing.id}`, async () => {
                  await api(`/api/admin/marketplace/listings/${listing.id}/remove`, { method: "POST" });
                })}>Remove listing</button>
              )}
              {listing.status !== "sold" && listing.status !== "removed" && (
                <button className="btn secondary" disabled={Boolean(busy)} onClick={() => void run(`sold-${listing.id}`, async () => {
                  await api(`/api/admin/marketplace/listings/${listing.id}/sold`, { method: "POST" });
                })}>Mark sold</button>
              )}
              {!listing.seller.suspended && (
                <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`suspend-${listing.id}`, async () => {
                  await api(`/api/admin/marketplace/listings/${listing.id}/suspend-seller`, { method: "POST", body: JSON.stringify({ reason: "Suspended from Marketplace moderation" }) });
                })}>Suspend seller</button>
              )}
              <button className="btn danger" disabled={Boolean(busy)} onClick={() => setPendingDelete({
                title: "Permanently delete this listing?",
                warning: `This permanently deletes ${listing.title} and its photos, offers, messages, saves, and reports.`,
                run: async () => {
                  await run(`delete-${listing.id}`, async () => {
                    await api(`/api/admin/marketplace/listings/${listing.id}`, { method: "DELETE" });
                    setNotice(`${listing.title} was permanently deleted.`);
                  });
                },
              })}>Permanently delete listing</button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Marketplace Reports Queue</h2>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            void onReload();
          }}
        >
          <select value={reportStatus} onChange={(e) => onReportStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
          <button className="btn" type="submit">Filter</button>
        </form>
        {reports.length === 0 && <p className="muted">No Marketplace reports yet.</p>}
        {reports.map((report) => (
          <div key={report.id} className="card admin-moderation-card">
            <div className="spread">
              <strong>{report.listing.title}</strong>
              <span className="badge">{report.status}</span>
            </div>
            <p>Seller {report.seller.name} ({report.seller.email})</p>
            <p>Reported by {report.reporter.name} ({report.reporter.email})</p>
            <p>{MARKETPLACE_REPORT_REASON_LABELS[report.reason as keyof typeof MARKETPLACE_REPORT_REASON_LABELS] || report.reason.replaceAll("_", " ")}{report.details ? ` · ${report.details}` : ""}</p>
            {report.legalHold ? <p className="notice">Listing photos are on legal hold while this report is open.</p> : null}
            <p className="muted">
              {report.listing.city}{report.listing.county ? `, ${report.listing.county}` : ""} · {report.listing.status} · {new Date(report.createdAt).toLocaleString()}
            </p>
            {report.status === "open" && (
              <div className="row">
                <button className="btn" disabled={Boolean(busy)} onClick={() => void run(`resolve-${report.id}`, async () => {
                  await api(`/api/admin/marketplace/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "resolve" }) });
                })}>Resolve</button>
                <button className="btn secondary" disabled={Boolean(busy)} onClick={() => void run(`dismiss-${report.id}`, async () => {
                  await api(`/api/admin/marketplace/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "dismiss" }) });
                })}>Dismiss</button>
                <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`remove-report-${report.id}`, async () => {
                  await api(`/api/admin/marketplace/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "remove_listing" }) });
                })}>Remove listing</button>
                <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`suspend-report-${report.id}`, async () => {
                  await api(`/api/admin/marketplace/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "suspend_seller" }) });
                })}>Suspend seller</button>
              </div>
            )}
            <button className="btn danger" disabled={Boolean(busy)} onClick={() => setPendingDelete({
              title: "Permanently delete this Marketplace report?",
              warning: `This permanently deletes the report on ${report.listing.title}.`,
              run: async () => {
                await run(`delete-report-${report.id}`, async () => {
                  await api(`/api/admin/marketplace/reports/${report.id}`, { method: "DELETE" });
                  setNotice("Marketplace report permanently deleted.");
                });
              },
            })}>Delete report</button>
          </div>
        ))}
      </div>
    </div>
  );
}
