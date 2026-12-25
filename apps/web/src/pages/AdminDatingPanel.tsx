import { useState } from "react";
import type { AdminDatingProfileDto, AdminDatingReportDto } from "@bunny/shared";
import { api } from "../lib/api";
import { AuthImage } from "../components/AuthImage";
import { AdminConfirmDelete } from "../components/AdminConfirmDelete";

type DatingQuery = {
  q: string;
  city: string;
  county: string;
  active: string;
  minPhotos: string;
  minReports: string;
};

export function AdminDatingPanel({
  profiles,
  reports,
  query,
  reportStatus,
  onQuery,
  onReportStatus,
  onReload,
  onError,
  onLightbox,
}: {
  profiles: AdminDatingProfileDto[];
  reports: AdminDatingReportDto[];
  query: DatingQuery;
  reportStatus: string;
  onQuery: (query: DatingQuery) => void;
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
      onError(err instanceof Error ? err.message : "Could not update Dating moderation");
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
        <h2>Dating Profiles</h2>
        <p className="muted">Search and moderate Dating profiles, photos, and accounts. Hidden profiles stay off Discover.</p>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            void onReload();
          }}
        >
          <input placeholder="Search name, email, city, or county" value={query.q} onChange={(e) => onQuery({ ...query, q: e.target.value })} />
          <input placeholder="City" value={query.city} onChange={(e) => onQuery({ ...query, city: e.target.value })} />
          <input placeholder="County" value={query.county} onChange={(e) => onQuery({ ...query, county: e.target.value })} />
          <select value={query.active} onChange={(e) => onQuery({ ...query, active: e.target.value })}>
            <option value="">All profiles</option>
            <option value="true">Active</option>
            <option value="false">Hidden</option>
          </select>
          <input placeholder="Min photos" value={query.minPhotos} onChange={(e) => onQuery({ ...query, minPhotos: e.target.value })} />
          <input placeholder="Min reports" value={query.minReports} onChange={(e) => onQuery({ ...query, minReports: e.target.value })} />
          <button className="btn" type="submit">Filter</button>
        </form>
        {profiles.length === 0 && <p className="muted">No Dating profiles match these filters.</p>}
        {profiles.map((profile) => (
          <div key={profile.id} className="card admin-moderation-card">
            <div className="spread">
              <div>
                <strong>{profile.name}</strong>
                <div className="muted">{profile.email} · {profile.city}{profile.county ? `, ${profile.county}` : ""} · {profile.country}</div>
              </div>
              <div className="row">
                <span className="badge">{profile.active ? "Active" : "Hidden"}</span>
                {profile.suspended && <span className="badge warn">Suspended</span>}
                <span className="badge">{profile.photoCount} photos</span>
                <span className="badge">{profile.reportCount} reports</span>
              </div>
            </div>
            {profile.bio && <p>{profile.bio}</p>}
            {profile.photos.length > 0 && (
              <div className="gallery">
                {profile.photos.map((photo) => (
                  <div key={photo.id} className="stack">
                    <AuthImage src={photo.url} alt={`${profile.name} Dating photo`} onClick={(src) => onLightbox(src, `${profile.name} Dating photo`)} />
                    <button
                      className="btn danger"
                      disabled={Boolean(busy)}
                      onClick={() => setPendingDelete({
                        title: "Permanently delete this Dating photo?",
                        warning: `This permanently deletes a Dating photo from ${profile.name}.`,
                        run: async () => {
                          await run(`photo-${photo.id}`, async () => {
                            await api(`/api/admin/dating/photos/${photo.id}`, { method: "DELETE" });
                            setNotice("Dating photo permanently deleted.");
                          });
                        },
                      })}
                    >
                      Remove photo
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="row">
              {profile.active ? (
                <button className="btn secondary" disabled={Boolean(busy)} onClick={() => void run(`hide-${profile.id}`, async () => {
                  await api(`/api/admin/dating/profiles/${profile.id}/hide`, { method: "POST" });
                })}>Hide profile</button>
              ) : (
                <button className="btn secondary" disabled={Boolean(busy)} onClick={() => void run(`unhide-${profile.id}`, async () => {
                  await api(`/api/admin/dating/profiles/${profile.id}/unhide`, { method: "POST" });
                })}>Unhide profile</button>
              )}
              <button className="btn danger" disabled={Boolean(busy)} onClick={() => setPendingDelete({
                title: "Permanently delete this Dating profile?",
                warning: `This permanently deletes ${profile.name}'s Dating profile, photos, likes, matches, and reports. Their Bunny account stays unless you delete the account.`,
                run: async () => {
                  await run(`delete-${profile.id}`, async () => {
                    await api(`/api/admin/dating/profiles/${profile.id}`, { method: "DELETE" });
                    setNotice(`${profile.name}'s Dating profile was permanently deleted.`);
                  });
                },
              })}>Delete profile</button>
              {!profile.suspended && (
                <>
                  <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`suspend-${profile.id}`, async () => {
                    await api(`/api/admin/dating/profiles/${profile.id}/suspend`, { method: "POST", body: JSON.stringify({ reason: "Suspended from Dating moderation" }) });
                  })}>Suspend user</button>
                  <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`ban-${profile.id}`, async () => {
                    await api(`/api/admin/dating/profiles/${profile.id}/ban`, { method: "POST" });
                  })}>Ban user</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Dating Reports Queue</h2>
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
        {reports.length === 0 && <p className="muted">No Dating reports yet.</p>}
        {reports.map((report) => (
          <div key={report.id} className="card admin-moderation-card">
            <div className="spread">
              <strong>{report.reported.name}</strong>
              <span className="badge">{report.status}</span>
            </div>
            <p>Reported by {report.reporter.name} ({report.reporter.email})</p>
            <p>{report.reason.replaceAll("_", " ")}{report.details ? ` · ${report.details}` : ""}</p>
            <p className="muted">
              {report.profile ? `${report.profile.city}${report.profile.county ? `, ${report.profile.county}` : ""} · ${report.profile.active ? "Active profile" : "Hidden profile"}` : "Profile deleted"}
              {" · "}
              {new Date(report.createdAt).toLocaleString()}
            </p>
            {report.status === "open" && (
              <div className="row">
                <button className="btn" disabled={Boolean(busy)} onClick={() => void run(`resolve-${report.id}`, async () => {
                  await api(`/api/admin/dating/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "resolve" }) });
                })}>Resolve</button>
                <button className="btn secondary" disabled={Boolean(busy)} onClick={() => void run(`dismiss-${report.id}`, async () => {
                  await api(`/api/admin/dating/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "dismiss" }) });
                })}>Dismiss</button>
                <button className="btn secondary" disabled={Boolean(busy)} onClick={() => void run(`hide-report-${report.id}`, async () => {
                  await api(`/api/admin/dating/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "hide_profile" }) });
                })}>Hide profile</button>
                <button className="btn danger" disabled={Boolean(busy)} onClick={() => void run(`suspend-report-${report.id}`, async () => {
                  await api(`/api/admin/dating/reports/${report.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "suspend_user" }) });
                })}>Suspend user</button>
              </div>
            )}
            <button className="btn danger" disabled={Boolean(busy)} onClick={() => setPendingDelete({
              title: "Permanently delete this Dating report?",
              warning: `This permanently deletes the Dating report about ${report.reported.name}.`,
              run: async () => {
                await run(`delete-report-${report.id}`, async () => {
                  await api(`/api/admin/dating/reports/${report.id}`, { method: "DELETE" });
                  setNotice("Dating report permanently deleted.");
                });
              },
            })}>Delete report</button>
          </div>
        ))}
      </div>
    </div>
  );
}
