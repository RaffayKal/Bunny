import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AdminPage } from "./AdminPage";
import { AdminConfirmDelete } from "../components/AdminConfirmDelete";
import { AdminOperatorPanels } from "./AdminOperatorPanels";
import { AdminPlatformPanels } from "./AdminPlatformPanels";

type Section =
  | "overview"
  | "reports"
  | "members"
  | "bookings"
  | "services"
  | "marketplace"
  | "payments"
  | "messages"
  | "dating"
  | "settings"
  | "audit"
  | "tools"
  | "staff"
  | "support"
  | "appeals"
  | "broadcast"
  | "reviews"
  | "fraud"
  | "automod"
  | "catalog"
  | "cms"
  | "promos"
  | "analytics"
  | "health"
  | "privacy"
  | "alerts"
  | "verification"
  | "handoffs"
  | "payouts"
  | "chargebacks"
  | "finance"
  | "safety"
  | "media"
  | "growth"
  | "geo"
  | "mobile"
  | "dataops"
  | "sla"
  | "feedback"
  | "integrations";

const NAV: Array<{ id: Section; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "reports", label: "Reports" },
  { id: "members", label: "Members" },
  { id: "bookings", label: "Bookings" },
  { id: "services", label: "Services" },
  { id: "marketplace", label: "Marketplace" },
  { id: "payments", label: "Payments" },
  { id: "messages", label: "Messages" },
  { id: "dating", label: "Dating" },
  { id: "settings", label: "Settings" },
  { id: "audit", label: "Audit log" },
  { id: "staff", label: "Staff" },
  { id: "support", label: "Support" },
  { id: "appeals", label: "Appeals" },
  { id: "broadcast", label: "Broadcast" },
  { id: "verification", label: "Verification" },
  { id: "fraud", label: "Fraud" },
  { id: "automod", label: "Auto-mod" },
  { id: "reviews", label: "Reviews" },
  { id: "catalog", label: "Catalog" },
  { id: "cms", label: "CMS" },
  { id: "promos", label: "Promos" },
  { id: "analytics", label: "Analytics" },
  { id: "health", label: "Health" },
  { id: "privacy", label: "Privacy" },
  { id: "alerts", label: "Alerts" },
  { id: "handoffs", label: "Handoffs" },
  { id: "payouts", label: "Payouts" },
  { id: "chargebacks", label: "Chargebacks" },
  { id: "finance", label: "Finance" },
  { id: "safety", label: "Safety" },
  { id: "media", label: "Media" },
  { id: "growth", label: "Growth" },
  { id: "geo", label: "Geo" },
  { id: "mobile", label: "Mobile" },
  { id: "dataops", label: "Data ops" },
  { id: "sla", label: "SLAs" },
  { id: "feedback", label: "Feedback" },
  { id: "integrations", label: "Integrations" },
  { id: "tools", label: "More tools" },
];

type Overview = {
  range: string;
  totals: {
    totalUsers: number;
    newSignups: number;
    activeMembers: number;
    membershipRevenue: number;
    openReports: number;
    openDisputes: number;
    jobs: number;
    bookings: number;
    listings: number;
    services: number;
    pendingPayouts: number;
    escrowHeld: number;
  };
};

type ReportRow = {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string;
  severity: string;
  status: string;
  createdAt: string;
  reporter: { id: string; name: string; email: string };
  reportedUser: { id: string; name: string; email: string; suspended: boolean; banned: boolean } | null;
  assignedTo: { id: string; name: string } | null;
};

type ReportDetail = ReportRow & {
  source: string;
  resolution: string;
  resolutionNote: string;
  notes: Array<{ id: string; body: string; authorName: string; createdAt: string }>;
  target: Record<string, unknown> | null;
  messages: Array<{ id: string; body: string; createdAt: string; senderName: string }>;
  history: Array<{ id: string; reason: string; status: string; createdAt: string }>;
};

type Member = {
  id: string;
  name: string;
  email: string;
  city: string;
  country: string;
  membershipStatus: string;
  suspended: boolean;
  banned?: boolean;
  verifiedBadge: boolean;
  warningCount?: number;
};

export function AdminControlCenter() {
  const { user, refresh } = useAuth();
  const [section, setSection] = useState<Section>("overview");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [range, setRange] = useState("30d");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<null | {
    users: Array<{ id: string; name: string; email: string }>;
    jobs: Array<{ id: string; title: string }>;
    services: Array<{ id: string; title: string }>;
    listings: Array<{ id: string; title: string }>;
    reports: Array<{ id: string; reason: string }>;
  }>(null);
  const [reportQuery, setReportQuery] = useState({ q: "", status: "open", type: "", severity: "" });
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [reportTotal, setReportTotal] = useState(0);
  const [selectedReport, setSelectedReport] = useState<ReportDetail | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportNote, setReportNote] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [memberQuery, setMemberQuery] = useState({ q: "", suspended: "", membership: "" });
  const [memberTotal, setMemberTotal] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dossier, setDossier] = useState<any>(null);
  const [memberReason, setMemberReason] = useState("");
  const [durationHours, setDurationHours] = useState("24");
  const [editProfile, setEditProfile] = useState({ name: "", city: "", bio: "" });
  const [bookings, setBookings] = useState<Array<{ id: string; title: string; status: string; hirerName: string; helperName: string; amount: number; currency: string }>>([]);
  const [booking, setBooking] = useState<any>(null);
  const [bookingQuery, setBookingQuery] = useState({ q: "", status: "" });
  const [services, setServices] = useState<any[]>([]);
  const [serviceQuery, setServiceQuery] = useState({ q: "", hidden: "" });
  const [orders, setOrders] = useState<any[]>([]);
  const [order, setOrder] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [threads, setThreads] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [auditQuery, setAuditQuery] = useState({ q: "", action: "", targetType: "" });
  const [settings, setSettings] = useState<any>(null);
  const [pendingDelete, setPendingDelete] = useState<null | { title: string; warning: string; run: () => Promise<void> }>(null);
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  async function run(work: () => Promise<void>, fallback = "Could not complete that action") {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  async function loadSection(next = section) {
    if (next === "overview") {
      setOverview(await api<Overview>(`/api/admin/control/overview?range=${range}`));
    }
    if (next === "reports") {
      const params = new URLSearchParams({ page: "1", pageSize: "30", ...reportQuery });
      const data = await api<{ reports: ReportRow[]; total: number }>(`/api/admin/reports?${params}`);
      setReports(data.reports);
      setReportTotal(data.total);
    }
    if (next === "members") {
      const params = new URLSearchParams({ page: "1", pageSize: "30", ...memberQuery });
      const data = await api<{ users: Member[]; total: number }>(`/api/admin/users?${params}`);
      setMembers(data.users);
      setMemberTotal(data.total);
    }
    if (next === "bookings") {
      const params = new URLSearchParams({ page: "1", pageSize: "30", ...bookingQuery });
      const data = await api<{ bookings: typeof bookings }>(`/api/admin/bookings?${params}`);
      setBookings(data.bookings);
    }
    if (next === "services") {
      const params = new URLSearchParams({ page: "1", pageSize: "40", ...serviceQuery });
      const data = await api<{ services: any[] }>(`/api/admin/services?${params}`);
      setServices(data.services);
    }
    if (next === "marketplace") {
      const data = await api<{ orders: any[] }>("/api/admin/marketplace/orders?pageSize=40");
      setOrders(data.orders);
    }
    if (next === "payments") {
      const data = await api<{ payments: any[] }>("/api/admin/payments?pageSize=40");
      setPayments(data.payments);
    }
    if (next === "messages") {
      const data = await api<{ threads: any[] }>("/api/admin/messages/reported");
      setThreads(data.threads);
    }
    if (next === "audit") {
      const params = new URLSearchParams({ page: "1", pageSize: "40", ...auditQuery });
      const data = await api<{ logs: any[] }>(`/api/admin/audit-log?${params}`);
      setLogs(data.logs);
    }
    if (next === "settings" || next === "dating") {
      const data = await api<{ settings: any }>("/api/admin/settings");
      setSettings(data.settings);
    }
  }

  useEffect(() => {
    if (!user?.isAdmin) return;
    void run(() => loadSection(section));
  }, [user?.id, section, range, reportQuery, memberQuery, bookingQuery, serviceQuery, auditQuery]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "/" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        document.getElementById("admin-global-search")?.focus();
      }
    }
    function onPalette(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onPalette);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onPalette);
    };
  }, []);

  const openQueue = useMemo(() => overview?.totals.openReports ?? 0, [overview]);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("invite");
    if (!token || !user) return;
    void api("/api/staff/accept", { method: "POST", body: JSON.stringify({ token }) })
      .then(async () => {
        await refresh();
        setNotice("Staff invite accepted.");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not accept the staff invite"));
  }, [user?.id, refresh]);

  if (!user?.isAdmin) {
    return (
      <div className="card">
        <h1>Owner Control Center</h1>
        <p>{user ? "Accept a staff invite with this signed-in account, or sign in with a staff account." : "Sign in with the owner account to manage Bunny."}</p>
        {notice ? <div className="notice">{notice}</div> : null}
        {error ? <div className="error">{error}</div> : null}
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  if (section === "tools" || section === "dating") {
    return (
      <div className="admin-shell">
        <aside className="admin-nav">
          <p className="royal-kicker">Owner Control Center</p>
          {NAV.map((item) => (
            <button key={item.id} className={section === item.id ? "active" : ""} onClick={() => setSection(item.id)}>
              {item.label}
            </button>
          ))}
        </aside>
        <div className="admin-main">
          {section === "dating" ? (
            <div className="card">
              <h2>Dating moderation</h2>
              <p className="notice">Dating is paused for members. Profiles, photos, and reports stay available here for review. This switch stays off unless you confirm a change.</p>
            </div>
          ) : null}
          <AdminPage />
        </div>
      </div>
    );
  }

  return (
    <div className={`admin-shell${dark ? " admin-dark" : ""}`}>
      <aside className="admin-nav">
        <p className="royal-kicker">Owner Control Center</p>
        <h1>Bunny operations</h1>
        <button className="btn secondary" type="button" onClick={() => setDark(!dark)}>{dark ? "Light mode" : "Dark mode"}</button>
        <button className="btn secondary" type="button" onClick={() => setPaletteOpen(true)}>Command palette</button>
        {NAV.map((item) => (
          <button key={item.id} className={section === item.id ? "active" : ""} onClick={() => setSection(item.id)}>
            {item.label}
            {item.id === "reports" && openQueue > 0 ? <span className="badge warn">{openQueue}</span> : null}
          </button>
        ))}
      </aside>
      <div className="admin-main stack">
        <form
          className="card owner-command-bar"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              setSearchResults(await api(`/api/admin/search?q=${encodeURIComponent(search)}`));
            });
          }}
        >
          <input
            id="admin-global-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search members, jobs, services, listings, reports  ·  press /"
            aria-label="Global admin search"
          />
          <button className="btn" type="submit">Search</button>
        </form>
        {searchResults ? (
          <div className="card">
            <h2>Search results</h2>
            {searchResults.users.map((item) => (
              <p key={item.id}><button className="linkish" onClick={() => { setSection("members"); void run(async () => setDossier(await api(`/api/admin/members/${item.id}`))); }}>{item.name}</button> · {item.email}</p>
            ))}
            {searchResults.jobs.map((item) => <p key={item.id}>{item.title}</p>)}
            {searchResults.services.map((item) => <p key={item.id}>{item.title}</p>)}
            {searchResults.listings.map((item) => <p key={item.id}>{item.title}</p>)}
            {searchResults.reports.map((item) => <p key={item.id}>{item.reason}</p>)}
          </div>
        ) : null}
        {error ? <div className="error">{error}</div> : null}
        {notice ? <div className="notice">{notice}</div> : null}
        {pendingDelete ? (
          <AdminConfirmDelete
            title={pendingDelete.title}
            warning={pendingDelete.warning}
            busy={busy}
            onCancel={() => setPendingDelete(null)}
            onConfirm={async () => {
              await pendingDelete.run();
              setPendingDelete(null);
            }}
          />
        ) : null}

        {section === "overview" && overview ? (
          <>
            <div className="row">
              {["7d", "30d", "90d", "all"].map((item) => (
                <button key={item} className={range === item ? "btn" : "btn secondary"} onClick={() => setRange(item)}>{item}</button>
              ))}
            </div>
            <div className="stat-grid">
              <div className="stat-card"><span className="muted">Users</span><strong>{overview.totals.totalUsers}</strong></div>
              <div className="stat-card"><span className="muted">New signups</span><strong>{overview.totals.newSignups}</strong></div>
              <div className="stat-card"><span className="muted">Active members / MRR base</span><strong>{overview.totals.activeMembers}</strong></div>
              <div className="stat-card"><span className="muted">Membership revenue</span><strong>{formatMoney(overview.totals.membershipRevenue, "USD", "en-US")}</strong></div>
              <div className="stat-card"><span className="muted">Open reports</span><strong>{overview.totals.openReports}</strong></div>
              <div className="stat-card"><span className="muted">Open disputes</span><strong>{overview.totals.openDisputes}</strong></div>
              <div className="stat-card"><span className="muted">Pending payouts</span><strong>{overview.totals.pendingPayouts}</strong></div>
              <div className="stat-card"><span className="muted">Jobs</span><strong>{overview.totals.jobs}</strong></div>
              <div className="stat-card"><span className="muted">Bookings</span><strong>{overview.totals.bookings}</strong></div>
              <div className="stat-card"><span className="muted">Listings</span><strong>{overview.totals.listings}</strong></div>
              <div className="stat-card"><span className="muted">Services offered</span><strong>{overview.totals.services}</strong></div>
              <div className="stat-card"><span className="muted">Protected Payment held</span><strong>{formatMoney(overview.totals.escrowHeld, "USD", "en-US")}</strong></div>
            </div>
          </>
        ) : null}

        {section === "reports" ? (
          <div className="admin-split">
            <div className="card">
              <h2>Moderation queue · {reportTotal}</h2>
              <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(() => loadSection("reports")); }}>
                <input placeholder="Search reports" value={reportQuery.q} onChange={(event) => setReportQuery({ ...reportQuery, q: event.target.value })} />
                <select value={reportQuery.status} onChange={(event) => setReportQuery({ ...reportQuery, status: event.target.value })}>
                  <option value="">All statuses</option>
                  <option value="open">Open</option>
                  <option value="in_review">In review</option>
                  <option value="escalated">Escalated</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
                <select value={reportQuery.type} onChange={(event) => setReportQuery({ ...reportQuery, type: event.target.value })}>
                  <option value="">All types</option>
                  {["user", "job", "service", "listing", "message", "review", "dating_profile"].map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <select value={reportQuery.severity} onChange={(event) => setReportQuery({ ...reportQuery, severity: event.target.value })}>
                  <option value="">All severity</option>
                  {["low", "medium", "high", "critical"].map((level) => <option key={level} value={level}>{level}</option>)}
                </select>
              </form>
              {reports.map((report) => (
                <button key={report.id} className="card admin-row" onClick={() => void run(async () => {
                  const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${report.id}`);
                  setSelectedReport(data.report);
                })}>
                  <strong>{report.reason}</strong> · {report.targetType} · {report.severity} · {report.status}
                  <div className="muted">{report.reporter.name} → {report.reportedUser?.name || "unknown"} · {new Date(report.createdAt).toLocaleString()}</div>
                </button>
              ))}
            </div>
            {selectedReport ? (
              <div className="card">
                <h2>Report detail</h2>
                <p>{selectedReport.reason} · {selectedReport.severity} · {selectedReport.status}</p>
                <p>{selectedReport.details || "No extra details."}</p>
                <p>Reporter {selectedReport.reporter.name} ({selectedReport.reporter.email})</p>
                <p>Reported {selectedReport.reportedUser?.name} ({selectedReport.reportedUser?.email})</p>
                {selectedReport.target ? <pre className="admin-pre">{JSON.stringify(selectedReport.target, null, 2)}</pre> : null}
                {selectedReport.messages.map((message) => <p key={message.id}><strong>{message.senderName}:</strong> {message.body}</p>)}
                <h3>History</h3>
                {selectedReport.history.map((item) => <p key={item.id}>{item.reason} · {item.status}</p>)}
                <h3>Internal notes</h3>
                {selectedReport.notes.map((note) => <p key={note.id}>{note.authorName}: {note.body}</p>)}
                <textarea value={reportNote} onChange={(event) => setReportNote(event.target.value)} placeholder="Internal note" />
                <button className="btn secondary" onClick={() => void run(async () => {
                  const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${selectedReport.id}/notes`, { method: "POST", body: JSON.stringify({ body: reportNote }) });
                  setSelectedReport(data.report);
                  setReportNote("");
                })}>Add note</button>
                <button className="btn secondary" onClick={() => void run(async () => {
                  const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${selectedReport.id}/assign`, { method: "POST", body: JSON.stringify({}) });
                  setSelectedReport(data.report);
                })}>Assign to me</button>
                <label className="field">Reason for action<input value={reportReason} onChange={(event) => setReportReason(event.target.value)} /></label>
                <div className="row">
                  {(["resolve", "dismiss", "escalate", "warn", "remove_content", "suspend", "ban"] as const).map((action) => (
                    <button key={action} className={action === "ban" || action === "suspend" ? "btn danger" : "btn secondary"} disabled={busy} onClick={() => void run(async () => {
                      if (reportReason.trim().length < 3) throw new Error("Enter a reason");
                      if ((action === "ban" || action === "suspend" || action === "remove_content") && !window.confirm(`Confirm ${action.replace("_", " ")}?`)) return;
                      const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${selectedReport.id}/act`, { method: "POST", body: JSON.stringify({ action, reason: reportReason, durationHours: Number(durationHours) || undefined }) });
                      setSelectedReport(data.report);
                      setNotice(`Report ${action.replace("_", " ")} completed.`);
                      await loadSection("reports");
                    })}>{action.replace("_", " ")}</button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {section === "members" ? (
          <div className="admin-split">
            <div className="card">
              <h2>Members · {memberTotal}</h2>
              <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(() => loadSection("members")); }}>
                <input placeholder="Search name, email, city" value={memberQuery.q} onChange={(event) => setMemberQuery({ ...memberQuery, q: event.target.value })} />
                <select value={memberQuery.suspended} onChange={(event) => setMemberQuery({ ...memberQuery, suspended: event.target.value })}>
                  <option value="">All accounts</option>
                  <option value="false">Active</option>
                  <option value="true">Suspended</option>
                </select>
              </form>
              <div className="row">
                <button className="btn secondary" disabled={!selectedIds.length} onClick={() => void run(async () => {
                  if (memberReason.trim().length < 3) throw new Error("Enter a reason");
                  await api("/api/admin/members/bulk", { method: "POST", body: JSON.stringify({ userIds: selectedIds, action: "suspend", reason: memberReason, durationHours: Number(durationHours) }) });
                  setSelectedIds([]);
                  await loadSection("members");
                })}>Bulk suspend</button>
              </div>
              {members.map((member) => (
                <div key={member.id} className="spread admin-row">
                  <label className="row">
                    <input type="checkbox" checked={selectedIds.includes(member.id)} onChange={(event) => setSelectedIds(event.target.checked ? [...selectedIds, member.id] : selectedIds.filter((id) => id !== member.id))} />
                    <button className="linkish" onClick={() => void run(async () => {
                      const data = await api<any>(`/api/admin/members/${member.id}`);
                      setDossier(data);
                      setEditProfile({ name: data.user.name, city: data.user.city, bio: data.user.bio || "" });
                    })}>{member.name}</button>
                  </label>
                  <span className="muted">{member.email} · {member.suspended ? "Suspended" : member.banned ? "Banned" : member.membershipStatus}</span>
                </div>
              ))}
            </div>
            {dossier ? (
              <div className="card">
                <h2>{dossier.user.name}</h2>
                <p>{dossier.user.email} · {dossier.user.city}, {dossier.user.country}</p>
                <p>Membership {dossier.user.membershipStatus} · warnings {dossier.user.warningCount} · {dossier.user.banned ? "Banned" : dossier.user.suspended ? "Suspended" : "Active"}</p>
                <p>Services {dossier.services.length} · jobs {dossier.jobsPosted.length} · bookings {dossier.bookings.length} · reports against {dossier.reportsAgainst.length}</p>
                <label className="field">Name<input value={editProfile.name} onChange={(event) => setEditProfile({ ...editProfile, name: event.target.value })} /></label>
                <label className="field">City<input value={editProfile.city} onChange={(event) => setEditProfile({ ...editProfile, city: event.target.value })} /></label>
                <label className="field">Bio<textarea value={editProfile.bio} onChange={(event) => setEditProfile({ ...editProfile, bio: event.target.value })} /></label>
                <button className="btn secondary" onClick={() => void run(async () => {
                  await api(`/api/admin/members/${dossier.user.id}`, { method: "PATCH", body: JSON.stringify(editProfile) });
                  setDossier(await api(`/api/admin/members/${dossier.user.id}`));
                  setNotice("Profile updated.");
                })}>Save profile</button>
                <label className="field">Reason<input value={memberReason} onChange={(event) => setMemberReason(event.target.value)} /></label>
                <label className="field">Suspend hours<input value={durationHours} onChange={(event) => setDurationHours(event.target.value)} /></label>
                <div className="row">
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/warn`, { method: "POST", body: JSON.stringify({ reason: memberReason }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Warn</button>
                  <button className="btn danger" onClick={() => void run(async () => { if (!window.confirm("Suspend this member?")) return; await api(`/api/admin/members/${dossier.user.id}/suspend`, { method: "POST", body: JSON.stringify({ reason: memberReason, durationHours: Number(durationHours) }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); await loadSection("members"); })}>Suspend</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/unsuspend`, { method: "POST", body: JSON.stringify({ reason: memberReason || "Unsuspended by owner" }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); await loadSection("members"); })}>Unsuspend</button>
                  <button className="btn danger" onClick={() => void run(async () => { if (!window.confirm("Permanently ban this member?")) return; await api(`/api/admin/members/${dossier.user.id}/ban`, { method: "POST", body: JSON.stringify({ reason: memberReason }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); await loadSection("members"); })}>Ban / block</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/unban`, { method: "POST", body: JSON.stringify({ reason: memberReason || "Unbanned by owner" }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Unban</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/force-logout`, { method: "POST", body: JSON.stringify({ reason: memberReason || "Force logout by owner" }) }); setNotice("Member signed out of all sessions."); })}>Force logout</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/verify-email`, { method: "POST" }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Verify email</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/reset-password`, { method: "POST" }); setNotice("Password reset email sent."); })}>Send password reset</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/users/${dossier.user.id}/verified`, { method: "POST", body: JSON.stringify({ verified: !dossier.user.verifiedBadge }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Toggle verified badge</button>
                  <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/membership/grant`, { method: "POST" }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Comp membership</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/membership/cancel`, { method: "POST" }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Cancel membership</button>
                  <button className="btn secondary" onClick={() => void run(async () => { const preview = await api<{ preview: { name: string; jobs: Array<{ title: string }>; services: Array<{ title: string }>; listings: Array<{ title: string }> } }>(`/api/admin/members/${dossier.user.id}/preview`); setNotice(`Preview as ${preview.preview.name}: ${preview.preview.jobs.length} jobs, ${preview.preview.services.length} services, ${preview.preview.listings.length} listings`); })}>Preview as user</button>
                  {!dossier.user.isAdmin ? (
                    <button className="btn danger" onClick={() => setPendingDelete({
                      title: "Permanently delete this account?",
                      warning: `This deletes ${dossier.user.name}. Type DELETE and keep a reason on file.`,
                      run: async () => {
                        if (memberReason.trim().length < 3) throw new Error("Enter a deletion reason");
                        await api(`/api/admin/members/${dossier.user.id}`, { method: "DELETE", body: JSON.stringify({ reason: memberReason, confirm: "DELETE" }) });
                        setDossier(null);
                        await loadSection("members");
                      },
                    })}>Delete account</button>
                  ) : null}
                </div>
                <h3>Activity</h3>
                {dossier.jobsPosted.map((job: any) => <p key={job.id}>{job.title} · {job.status}</p>)}
                {dossier.payments.map((payment: any) => <p key={payment.id}>{payment.jobTitle} · {payment.status}</p>)}
                {dossier.warnings.map((warning: any) => <p key={warning.id}>Warning: {warning.reason}</p>)}
                {dossier.notes.map((note: any) => <p key={note.id}>{note.authorName}: {note.body}</p>)}
              </div>
            ) : null}
          </div>
        ) : null}

        {section === "bookings" ? (
          <div className="card">
            <h2>Jobs and bookings</h2>
            <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(() => loadSection("bookings")); }}>
              <input placeholder="Search bookings" value={bookingQuery.q} onChange={(event) => setBookingQuery({ ...bookingQuery, q: event.target.value })} />
              <select value={bookingQuery.status} onChange={(event) => setBookingQuery({ ...bookingQuery, status: event.target.value })}>
                <option value="">All statuses</option>
                {["open", "hired", "in_progress", "awaiting_signoff", "disputed", "completed", "cancelled"].map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
            </form>
            {bookings.map((item) => (
              <button key={item.id} className="card admin-row" onClick={() => void run(async () => {
                const data = await api<{ booking: any }>(`/api/admin/bookings/${item.id}`);
                setBooking(data.booking);
              })}>
                <strong>{item.title}</strong>
                <div className="muted">{item.hirerName} → {item.helperName} · {item.status} · {formatMoney(item.amount, item.currency)}</div>
              </button>
            ))}
            {booking ? (
              <div className="card">
                <h3>{booking.title}</h3>
                <p>{booking.description}</p>
                <p>{booking.status} · {booking.hiddenFromPublic ? "Hidden" : "Visible"}</p>
                <div className="row">
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/bookings/${booking.id}`, { method: "PATCH", body: JSON.stringify({ hiddenFromPublic: true }) }); setNotice("Job hidden from public boards."); })}>Hide / unpublish</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/bookings/${booking.id}`, { method: "PATCH", body: JSON.stringify({ hiddenFromPublic: false }) }); setNotice("Job restored to public boards."); })}>Unhide</button>
                  <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/bookings/${booking.id}/complete`, { method: "POST" }); setNotice("Booking marked complete."); await loadSection("bookings"); })}>Mark complete</button>
                  <button className="btn danger" onClick={() => void run(async () => { if (!window.confirm("Cancel this booking and refund if needed?")) return; const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}/cancel`, { method: "POST" }); setBooking(data.booking); await loadSection("bookings"); })}>Cancel booking</button>
                  <button className="btn danger" onClick={() => void run(async () => { if (!window.confirm("Issue a full refund?")) return; const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}/refund`, { method: "POST" }); setBooking(data.booking); })}>Refund</button>
                  <button className="btn danger" onClick={() => setPendingDelete({
                    title: "Permanently delete this job?",
                    warning: `This permanently deletes ${booking.title}.`,
                    run: async () => {
                      await api(`/api/admin/jobs/${booking.id}`, { method: "DELETE" });
                      setBooking(null);
                      await loadSection("bookings");
                    },
                  })}>Remove job</button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {section === "services" ? (
          <div className="card">
            <h2>Services offered</h2>
            <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(() => loadSection("services")); }}>
              <input placeholder="Search services or helpers" value={serviceQuery.q} onChange={(event) => setServiceQuery({ ...serviceQuery, q: event.target.value })} />
              <select value={serviceQuery.hidden} onChange={(event) => setServiceQuery({ ...serviceQuery, hidden: event.target.value })}>
                <option value="">All services</option>
                <option value="false">Visible</option>
                <option value="true">Hidden</option>
              </select>
            </form>
            {services.map((service) => (
              <div key={service.id} className="card">
                <strong>{service.title}</strong>
                <p className="muted">{service.helper.name} · {service.category} · {service.hidden ? "Hidden" : "Visible"}</p>
                <p>{service.description}</p>
                <div className="row">
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/services/${service.id}`, { method: "PATCH", body: JSON.stringify({ hidden: !service.hidden, hiddenReason: "Owner moderation" }) }); await loadSection("services"); })}>{service.hidden ? "Unhide" : "Hide / unpublish"}</button>
                  <button className="btn danger" onClick={() => setPendingDelete({
                    title: "Remove this service?",
                    warning: `This permanently deletes ${service.title}.`,
                    run: async () => {
                      await api(`/api/admin/services/${service.id}`, { method: "DELETE", body: JSON.stringify({ reason: "Removed by owner", confirm: "DELETE" }) });
                      await loadSection("services");
                    },
                  })}>Remove</button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {section === "marketplace" ? (
          <div className="card">
            <h2>Marketplace orders</h2>
            <p className="muted">Listing moderation stays in More tools. Orders can be cancelled or refunded here.</p>
            {orders.map((item) => (
              <button key={item.id} className="card admin-row" onClick={() => void run(async () => {
                const data = await api<{ order: any }>(`/api/admin/marketplace/orders/${item.id}`);
                setOrder(data.order);
              })}>
                <strong>{item.listingTitle}</strong>
                <div className="muted">{item.buyer.name} → {item.seller.name} · {item.status}</div>
              </button>
            ))}
            {order ? (
              <div className="card">
                <h3>{order.listingTitle}</h3>
                <p>{order.status} · {(order.amountCents / 100).toFixed(2)} {order.currency}</p>
                {order.messages.map((message: any) => <p key={message.id}>{message.senderName}: {message.body}</p>)}
                <div className="row">
                  <button className="btn danger" onClick={() => void run(async () => { if (!window.confirm("Cancel this order?")) return; const data = await api<{ order: any }>(`/api/admin/marketplace/orders/${order.id}/cancel`, { method: "POST", body: JSON.stringify({ reason: "Cancelled by owner" }) }); setOrder(data.order); await loadSection("marketplace"); })}>Cancel order</button>
                  <button className="btn danger" onClick={() => void run(async () => { if (!window.confirm("Refund this order?")) return; const data = await api<{ order: any }>(`/api/admin/marketplace/orders/${order.id}/refund`, { method: "POST", body: JSON.stringify({ reason: "Refunded by owner" }) }); setOrder(data.order); })}>Refund</button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {section === "payments" ? (
          <div className="card">
            <h2>Payments</h2>
            {payments.map((payment) => (
              <div key={`${payment.kind}-${payment.id}`} className="spread admin-row">
                <span>{payment.kind} · {payment.title} · {payment.party} · {payment.status} · {formatMoney(payment.amount, payment.currency)}</span>
                {payment.kind !== "membership" && payment.status !== "refunded" && payment.status !== "released" ? (
                  <button className="btn danger" onClick={() => void run(async () => {
                    if (!window.confirm("Refund this payment?")) return;
                    await api(`/api/admin/payments/${payment.kind}/${payment.id}/refund`, { method: "POST", body: JSON.stringify({ reason: "Refunded by owner" }) });
                    await loadSection("payments");
                  })}>Refund</button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {section === "messages" ? (
          <div className="card">
            <h2>Reported conversations</h2>
            <p className="muted">Only reported threads are shown. Opening a thread writes an audit record.</p>
            {threads.map((thread) => (
              <button key={thread.reportId} className="card admin-row" onClick={() => { setSection("reports"); void run(async () => {
                const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${thread.reportId}`);
                setSelectedReport(data.report);
              }); }}>
                {thread.reason} · {thread.reporterName} reported {thread.reportedName} · {thread.status}
              </button>
            ))}
          </div>
        ) : null}

        {section === "settings" && settings ? (
          <div className="stack">
            <div className="card">
              <h2>Feature flags and app settings</h2>
              <p>Membership price is locked at $0.99/month. Job and marketplace fees stay $0.</p>
              <p>Dating is currently {settings.datingEnabled ? "shown" : "paused / hidden"}.</p>
              <button className="btn secondary" onClick={() => void run(async () => {
                const next = !settings.datingEnabled;
                if (!window.confirm(next ? "Show Dating to members?" : "Keep Dating hidden?")) return;
                if (next && !window.confirm("Confirm again: turning Dating on is a live product change.")) return;
                await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ datingEnabled: next, confirmDatingToggle: true }) });
                await loadSection("settings");
              })}>{settings.datingEnabled ? "Hide Dating" : "Show Dating"}</button>
              <label className="field">Announcement banner
                <textarea defaultValue={settings.announcementBanner} id="admin-announcement" />
              </label>
              <button className="btn" onClick={() => void run(async () => {
                const announcementBanner = (document.getElementById("admin-announcement") as HTMLTextAreaElement | null)?.value || "";
                await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ announcementBanner }) });
                setNotice("Announcement saved.");
              })}>Save announcement</button>
            </div>
          </div>
        ) : null}

        {["staff", "support", "appeals", "broadcast", "reviews", "fraud", "automod", "catalog", "cms", "promos", "analytics", "health", "privacy", "alerts", "verification"].includes(section) ? (
          <AdminOperatorPanels section={section} onError={setError} onNotice={setNotice} />
        ) : null}
        {["handoffs", "payouts", "chargebacks", "finance", "safety", "media", "growth", "geo", "mobile", "dataops", "sla", "feedback", "integrations"].includes(section) ? (
          <AdminPlatformPanels section={section} onError={setError} onNotice={setNotice} />
        ) : null}
        {paletteOpen ? (
          <div className="card">
            <h2>Command palette</h2>
            <p className="muted">Search members, jobs, services, listings, and reports. Press Esc by closing this panel.</p>
            <button className="btn secondary" onClick={() => setPaletteOpen(false)}>Close</button>
          </div>
        ) : null}
        {section === "audit" ? (
          <div className="card">
            <h2>Audit log</h2>
            <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(() => loadSection("audit")); }}>
              <input placeholder="Search action, target, or details" value={auditQuery.q} onChange={(event) => setAuditQuery({ ...auditQuery, q: event.target.value })} />
              <input placeholder="Action" value={auditQuery.action} onChange={(event) => setAuditQuery({ ...auditQuery, action: event.target.value })} />
              <input placeholder="Target type" value={auditQuery.targetType} onChange={(event) => setAuditQuery({ ...auditQuery, targetType: event.target.value })} />
            </form>
            {logs.map((log) => (
              <p key={log.id}><strong>{log.action}</strong> · {log.actor.name} · {log.targetType} {log.targetId} · {log.details} · <span className="muted">{new Date(log.createdAt).toLocaleString()}</span></p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
