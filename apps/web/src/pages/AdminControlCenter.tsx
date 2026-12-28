import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { applyTheme, readStoredTheme, subscribeTheme, type BunnyTheme } from "../lib/theme";
import { AdminPage, type AdminCommandTab } from "./AdminPage";
import { AdminConfirmDelete } from "../components/AdminConfirmDelete";
import { AdminOperatorPanels } from "./AdminOperatorPanels";
import { AdminPlatformPanels } from "./AdminPlatformPanels";
import { AdminSectionNav, type AdminNavGroup } from "../components/AdminSectionNav";
import { AdminMemberActions, isProtectedTesterEmail, type MemberActionId } from "../components/AdminMemberActions";
import { AdminMemberStatus } from "../components/AdminMemberStatus";
import { AdminVerificationQueue, type AdminVerificationQueueData } from "./AdminVerificationQueue";

type Section =
  | "overview"
  | "reports"
  | "members"
  | "users"
  | "bookings"
  | "jobdesk"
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
  | "integrations"
  | "photos"
  | "disputes"
  | "escalations"
  | "moderation"
  | "helpers";

const SECTION_KEY = "bunny_admin_section";

const NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "people",
    label: "People",
    items: [
      { id: "members", label: "Members" },
      { id: "users", label: "Users & Members" },
      { id: "staff", label: "Staff" },
      { id: "support", label: "Support" },
      { id: "verification", label: "Verification" },
      { id: "appeals", label: "Appeals" },
      { id: "privacy", label: "Privacy" },
    ],
  },
  {
    id: "trust",
    label: "Trust & Safety",
    items: [
      { id: "reports", label: "Reports" },
      { id: "messages", label: "Messages" },
      { id: "moderation", label: "Moderation" },
      { id: "escalations", label: "Escalations" },
      { id: "disputes", label: "Disputes" },
      { id: "fraud", label: "Fraud" },
      { id: "automod", label: "Auto-mod" },
      { id: "reviews", label: "Reviews" },
      { id: "safety", label: "Safety" },
      { id: "dating", label: "Dating" },
    ],
  },
  {
    id: "commerce",
    label: "Commerce",
    items: [
      { id: "bookings", label: "Bookings" },
      { id: "jobdesk", label: "Bookings & Payments" },
      { id: "services", label: "Services" },
      { id: "marketplace", label: "Marketplace" },
      { id: "photos", label: "Photos" },
      { id: "handoffs", label: "Handoffs" },
    ],
  },
  {
    id: "money",
    label: "Money",
    items: [
      { id: "payments", label: "Payments" },
      { id: "payouts", label: "Payouts" },
      { id: "chargebacks", label: "Chargebacks" },
      { id: "finance", label: "Finance" },
      { id: "promos", label: "Promos" },
    ],
  },
  {
    id: "content",
    label: "Content",
    items: [
      { id: "catalog", label: "Catalog" },
      { id: "cms", label: "CMS" },
      { id: "media", label: "Media" },
      { id: "feedback", label: "Feedback" },
      { id: "helpers", label: "AI Helpers" },
    ],
  },
  {
    id: "growth",
    label: "Growth",
    items: [
      { id: "broadcast", label: "Broadcast" },
      { id: "growth", label: "Growth" },
      { id: "analytics", label: "Analytics" },
      { id: "geo", label: "Geo" },
      { id: "mobile", label: "Mobile" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { id: "settings", label: "Settings" },
      { id: "audit", label: "Audit log" },
      { id: "health", label: "Health" },
      { id: "alerts", label: "Alerts" },
      { id: "dataops", label: "Data ops" },
      { id: "sla", label: "SLAs" },
      { id: "integrations", label: "Integrations" },
      { id: "tools", label: "Command Center tools" },
    ],
  },
];

const ALL_SECTIONS: Array<{ id: Section; label: string }> = [
  { id: "overview", label: "Overview" },
  ...NAV_GROUPS.flatMap((group) => group.items as Array<{ id: Section; label: string }>),
];

const LEGACY_TAB: Partial<Record<Section, AdminCommandTab>> = {
  users: "users",
  jobdesk: "bookings",
  photos: "photos",
  disputes: "disputes",
  escalations: "escalations",
  moderation: "moderation",
  helpers: "helpers",
  dating: "dating",
  settings: "settings",
  tools: "overview",
};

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

function readStoredSection(): Section {
  try {
    const stored = localStorage.getItem(SECTION_KEY) as Section | null;
    if (stored && ALL_SECTIONS.some((item) => item.id === stored)) return stored;
  } catch {
    /* ignore */
  }
  return "overview";
}

export function AdminControlCenter() {
  const { user, loading, refresh } = useAuth();
  const [section, setSectionState] = useState<Section>(() => readStoredSection());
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
  const [memberNote, setMemberNote] = useState("");
  const [memberTag, setMemberTag] = useState("");
  const [notifySubject, setNotifySubject] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [memberPanel, setMemberPanel] = useState<null | { title: string; lines: string[] }>(null);
  const [bulkAction, setBulkAction] = useState("suspend");
  const [editProfile, setEditProfile] = useState({ name: "", city: "", bio: "" });
  const [bookings, setBookings] = useState<Array<{ id: string; title: string; status: string; hirerName: string; helperName: string; amount: number; currency: string }>>([]);
  const [booking, setBooking] = useState<any>(null);
  const [bookingQuery, setBookingQuery] = useState({ q: "", status: "" });
  const [services, setServices] = useState<any[]>([]);
  const [serviceQuery, setServiceQuery] = useState({ q: "", hidden: "", offering: "" });
  const [orders, setOrders] = useState<any[]>([]);
  const [order, setOrder] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [threads, setThreads] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [auditQuery, setAuditQuery] = useState({ q: "", action: "", targetType: "" });
  const [settings, setSettings] = useState<any>(null);
  const [pendingDelete, setPendingDelete] = useState<null | { title: string; warning: string; run: () => Promise<void> }>(null);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<BunnyTheme>(() => readStoredTheme());
  const [navOpen, setNavOpen] = useState(false);
  const [verifications, setVerifications] = useState<AdminVerificationQueueData | null>(null);
  const dark = theme === "dark";

  function setSection(next: Section) {
    setSectionState(next);
    try {
      localStorage.setItem(SECTION_KEY, next);
    } catch {
      /* ignore */
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.querySelector(".admin-main")?.scrollTo({ top: 0, behavior: "smooth" });
  }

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
      const [overviewData, reportData, memberData, bookingData] = await Promise.all([
        api<Overview>(`/api/admin/control/overview?range=${range}`),
        api<{ reports: ReportRow[]; total: number }>("/api/admin/reports?page=1&pageSize=8&status=open"),
        api<{ users: Member[]; total: number }>("/api/admin/users?page=1&pageSize=8"),
        api<{ bookings: typeof bookings }>("/api/admin/bookings?page=1&pageSize=8"),
      ]);
      setOverview(overviewData);
      setReports(reportData.reports);
      setReportTotal(reportData.total);
      setMembers(memberData.users);
      setMemberTotal(memberData.total);
      setBookings(bookingData.bookings);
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
    if (next === "verification") {
      setVerifications(await api<AdminVerificationQueueData>("/api/admin/verifications"));
    }
    if (next === "dating") {
      const data = await api<{ settings: any }>("/api/admin/settings");
      setSettings(data.settings);
    }
  }

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => subscribeTheme(setTheme), []);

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
        setNavOpen(true);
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
  const currentLabel = ALL_SECTIONS.find((item) => item.id === section)?.label || "Overview";
  const legacyTab = LEGACY_TAB[section];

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

  async function openMember(memberId: string) {
    const data = await api<any>(`/api/admin/members/${memberId}`);
    setDossier(data);
    setEditProfile({ name: data.user.name, city: data.user.city, bio: data.user.bio || "" });
    return data;
  }

  async function runMemberAction(member: Member, action: MemberActionId) {
    if (isProtectedTesterEmail(member.email) && ["suspend", "ban", "delete", "reset-sessions"].includes(action)) {
      throw new Error("Play tester accounts cannot be changed");
    }
    const reason = memberReason.trim().length >= 3 ? memberReason.trim() : "";
    if (action === "profile" || action === "reports" || action === "bookings" || action === "listings" || action === "payments" || action === "payouts") {
      const data = await openMember(member.id);
      if (action === "profile") {
        setMemberPanel(null);
        return;
      }
      const lines =
        action === "reports"
          ? [...(data.reportsAgainst || []), ...(data.reportsFiled || [])].map((item: any) => `${item.reason || item.id} · ${item.status}`)
          : action === "bookings"
            ? (data.bookings || []).map((item: any) => `${item.title} · ${item.status}`)
            : action === "listings"
              ? (data.listings || []).map((item: any) => `${item.title} · ${item.status}`)
              : action === "payments"
                ? [...(data.payments || []), ...(data.membershipPayments || [])].map((item: any) => `${item.jobTitle || "Membership"} · ${item.status}`)
                : (data.payments || []).filter((item: any) => /payout|released|held/i.test(item.status)).map((item: any) => `${item.jobTitle} · ${item.status}`);
      setMemberPanel({ title: `${member.name} · ${action}`, lines: lines.length ? lines : ["No records yet."] });
      return;
    }
    if (action === "timeline") {
      const data = await api<{ events: Array<{ action: string; details: string; actor: string; createdAt: string }> }>(`/api/admin/timeline/user/${member.id}`);
      setMemberPanel({
        title: `${member.name} timeline`,
        lines: data.events.length ? data.events.map((event) => `${event.action} · ${event.actor} · ${event.details}`) : ["No timeline events yet."],
      });
      return;
    }
    if (action === "preview") {
      const preview = await api<{ preview: { name: string; jobs: Array<{ title: string }>; services: Array<{ title: string }>; listings: Array<{ title: string }> } }>(`/api/admin/members/${member.id}/preview`);
      setMemberPanel({
        title: `Preview as ${preview.preview.name}`,
        lines: [
          `${preview.preview.jobs.length} jobs`,
          `${preview.preview.services.length} services`,
          `${preview.preview.listings.length} listings`,
          ...preview.preview.jobs.map((item) => `Job: ${item.title}`),
          ...preview.preview.services.map((item) => `Service: ${item.title}`),
          ...preview.preview.listings.map((item) => `Listing: ${item.title}`),
        ],
      });
      return;
    }
    if (action === "notify") {
      if (!notifySubject.trim() || !notifyMessage.trim()) throw new Error("Enter a subject and message in the member panel first");
      await api("/api/admin/notify", { method: "POST", body: JSON.stringify({ audience: "one", userId: member.id, subject: notifySubject, message: notifyMessage, dryRun: false }) });
      setNotice(`Message sent to ${member.name}.`);
      return;
    }
    if (action === "warn") {
      if (reason.length < 3) throw new Error("Enter a reason");
      await api(`/api/admin/members/${member.id}/warn`, { method: "POST", body: JSON.stringify({ reason }) });
      setNotice(`${member.name} warned.`);
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "suspend") {
      if (reason.length < 3) throw new Error("Enter a reason");
      if (!window.confirm(`Suspend ${member.name}?`)) return;
      await api(`/api/admin/members/${member.id}/suspend`, { method: "POST", body: JSON.stringify({ reason, durationHours: Number(durationHours) || undefined }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "unsuspend") {
      await api(`/api/admin/members/${member.id}/unsuspend`, { method: "POST", body: JSON.stringify({ reason: reason || "Unsuspended by owner" }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "ban") {
      if (reason.length < 3) throw new Error("Enter a reason");
      if (!window.confirm(`Ban ${member.name}?`)) return;
      await api(`/api/admin/members/${member.id}/ban`, { method: "POST", body: JSON.stringify({ reason }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "unban") {
      await api(`/api/admin/members/${member.id}/unban`, { method: "POST", body: JSON.stringify({ reason: reason || "Unbanned by owner" }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "reset-sessions") {
      await api(`/api/admin/members/${member.id}/force-logout`, { method: "POST", body: JSON.stringify({ reason: reason || "Sessions reset by owner" }) });
      setNotice(`${member.name} signed out of all sessions.`);
      await loadSection("members");
      return;
    }
    if (action === "grant" || action === "extend") {
      if (action === "extend") {
        await api(`/api/admin/members/${member.id}/membership/extend`, { method: "POST", body: JSON.stringify({ days: 30 }) });
      } else {
        await api(`/api/admin/members/${member.id}/membership/grant`, { method: "POST" });
      }
      await loadSection("members");
      await openMember(member.id);
      setNotice(`Membership updated for ${member.name}.`);
      return;
    }
    if (action === "revoke") {
      await api(`/api/admin/members/${member.id}/membership/cancel`, { method: "POST" });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "verified") {
      const data = await openMember(member.id);
      await api(`/api/admin/users/${member.id}/verified`, { method: "POST", body: JSON.stringify({ verified: !data.user.verifiedBadge }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "background") {
      const data = await openMember(member.id);
      await api(`/api/admin/users/${member.id}/background-checked`, { method: "POST", body: JSON.stringify({ backgroundChecked: !data.user.backgroundCheckedBadge }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "role") {
      const data = await openMember(member.id);
      await api(`/api/admin/users/${member.id}/admin-role`, { method: "POST", body: JSON.stringify({ isAdmin: !data.user.isAdmin }) });
      await loadSection("members");
      await openMember(member.id);
      return;
    }
    if (action === "tag") {
      if (!memberTag.trim()) throw new Error("Enter a tag in the member panel first");
      await api(`/api/admin/members/${member.id}/tags`, { method: "POST", body: JSON.stringify({ tag: memberTag.trim() }) });
      setNotice(`Tagged ${member.name}.`);
      return;
    }
    if (action === "note") {
      if (memberNote.trim().length < 3) throw new Error("Enter a note in the member panel first");
      await api(`/api/admin/members/${member.id}/notes`, { method: "POST", body: JSON.stringify({ body: memberNote.trim() }) });
      setMemberNote("");
      await openMember(member.id);
      return;
    }
    if (action === "verify-approve" || action === "verify-reject") {
      const queue = await api<AdminVerificationQueueData>("/api/admin/verifications");
      const pending = queue.submissions.find((item) => item.userId === member.id && item.status === "pending");
      if (!pending) throw new Error("No pending verification for this member");
      if (action === "verify-approve") {
        await api(`/api/admin/verifications/${pending.id}/approve`, { method: "POST" });
      } else {
        const rejection = reason.length >= 3 ? reason : "Rejected by owner";
        await api(`/api/admin/verifications/${pending.id}/reject`, { method: "POST", body: JSON.stringify({ reason: rejection }) });
      }
      setNotice(`Verification ${action === "verify-approve" ? "approved" : "rejected"} for ${member.name}.`);
      return;
    }
    if (action === "delete") {
      if (reason.length < 3) throw new Error("Enter a deletion reason");
      setPendingDelete({
        title: "Permanently delete this account?",
        warning: `This deletes ${member.name}. Type DELETE and keep a reason on file.`,
        run: async () => {
          await api(`/api/admin/members/${member.id}`, { method: "DELETE", body: JSON.stringify({ reason, confirm: "DELETE" }) });
          setDossier(null);
          await loadSection("members");
        },
      });
    }
  }

  if (loading) {
    return (
      <div className="card">
        <h1>Owner Control Center</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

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

  return (
    <div className={`admin-shell${dark ? " admin-dark" : ""}`}>
      <aside className="admin-nav">
        <p className="royal-kicker">Owner Control Center</p>
        <h1>Bunny operations</h1>
        <button
          className="btn secondary"
          type="button"
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? "Light mode" : "Dark mode"}
        </button>
        <button className="btn secondary" type="button" onClick={() => setNavOpen(true)}>Command palette</button>
        <button
          type="button"
          className={section === "overview" ? "active" : ""}
          onClick={() => setSection("overview")}
        >
          Overview
          {openQueue > 0 ? <span className="badge warn">{openQueue}</span> : null}
        </button>
        <AdminSectionNav
          overview={{ id: "overview", label: "Overview" }}
          groups={NAV_GROUPS}
          currentId={section}
          currentLabel={currentLabel}
          open={navOpen}
          onOpenChange={setNavOpen}
          onSelect={(id) => setSection(id as Section)}
        />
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
            {searchResults.jobs.map((item) => (
              <p key={item.id}><button className="linkish" onClick={() => { setSection("bookings"); void run(async () => { const data = await api<{ booking: any }>(`/api/admin/bookings/${item.id}`); setBooking(data.booking); }); }}>{item.title}</button></p>
            ))}
            {searchResults.services.map((item) => (
              <p key={item.id}><button className="linkish" onClick={() => setSection("services")}>{item.title}</button></p>
            ))}
            {searchResults.listings.map((item) => (
              <p key={item.id}><button className="linkish" onClick={() => setSection("marketplace")}>{item.title}</button></p>
            ))}
            {searchResults.reports.map((item) => (
              <p key={item.id}><button className="linkish" onClick={() => { setSection("reports"); void run(async () => { const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${item.id}`); setSelectedReport(data.report); }); }}>{item.reason}</button></p>
            ))}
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
              <button className="stat-card" type="button" onClick={() => setSection("members")}><span className="muted">Users</span><strong>{overview.totals.totalUsers}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("members")}><span className="muted">New signups</span><strong>{overview.totals.newSignups}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("members")}><span className="muted">Active members / MRR base</span><strong>{overview.totals.activeMembers}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("payments")}><span className="muted">Membership revenue</span><strong>{formatMoney(overview.totals.membershipRevenue, "USD", "en-US")}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("reports")}><span className="muted">Open reports</span><strong>{overview.totals.openReports}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("disputes")}><span className="muted">Open disputes</span><strong>{overview.totals.openDisputes}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("payouts")}><span className="muted">Pending payouts</span><strong>{overview.totals.pendingPayouts}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("bookings")}><span className="muted">Jobs</span><strong>{overview.totals.jobs}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("bookings")}><span className="muted">Bookings</span><strong>{overview.totals.bookings}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("marketplace")}><span className="muted">Listings</span><strong>{overview.totals.listings}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("services")}><span className="muted">Services offered</span><strong>{overview.totals.services}</strong></button>
              <button className="stat-card" type="button" onClick={() => setSection("payments")}><span className="muted">Protected Payment held</span><strong>{formatMoney(overview.totals.escrowHeld, "USD", "en-US")}</strong></button>
            </div>
            <div className="admin-split">
              <div className="card">
                <div className="spread">
                  <h2>Open reports</h2>
                  <button className="btn secondary" type="button" onClick={() => setSection("reports")}>Open queue</button>
                </div>
                {reports.length === 0 ? <p className="muted">No open reports.</p> : null}
                {reports.map((report) => (
                  <div key={report.id} className="card">
                    <button className="linkish" onClick={() => { setSection("reports"); void run(async () => { const data = await api<{ report: ReportDetail }>(`/api/admin/reports/${report.id}`); setSelectedReport(data.report); }); }}>
                      <strong>{report.reason}</strong>
                    </button>
                    <p className="muted">{report.targetType} · {report.severity} · {report.reportedUser?.name || "unknown"}</p>
                    <div className="row">
                      <button className="btn secondary" disabled={busy} onClick={() => void run(async () => {
                        await api(`/api/admin/reports/${report.id}/act`, { method: "POST", body: JSON.stringify({ action: "resolve", reason: "Resolved from overview" }) });
                        setNotice("Report resolved.");
                        await loadSection("overview");
                      })}>Resolve</button>
                      <button className="btn secondary" disabled={busy} onClick={() => void run(async () => {
                        await api(`/api/admin/reports/${report.id}/act`, { method: "POST", body: JSON.stringify({ action: "dismiss", reason: "Dismissed from overview" }) });
                        setNotice("Report dismissed.");
                        await loadSection("overview");
                      })}>Dismiss</button>
                      {report.reportedUser && !report.reportedUser.suspended ? (
                        <button className="btn danger" disabled={busy} onClick={() => void run(async () => {
                          if (!window.confirm(`Suspend ${report.reportedUser?.name}?`)) return;
                          await api(`/api/admin/members/${report.reportedUser!.id}/suspend`, { method: "POST", body: JSON.stringify({ reason: "Suspended from overview report", durationHours: 24 }) });
                          setNotice("Member suspended.");
                          await loadSection("overview");
                        })}>Suspend member</button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
              <div className="card">
                <div className="spread">
                  <h2>Members</h2>
                  <button className="btn secondary" type="button" onClick={() => setSection("members")}>Manage members</button>
                </div>
                {members.map((member) => (
                  <div key={member.id} className="spread admin-row">
                    <button className="linkish" onClick={() => { setSection("members"); void run(async () => { const data = await api<any>(`/api/admin/members/${member.id}`); setDossier(data); setEditProfile({ name: data.user.name, city: data.user.city, bio: data.user.bio || "" }); }); }}>{member.name}</button>
                    <span className="muted"><AdminMemberStatus banned={member.banned} suspended={member.suspended} fallback={member.membershipStatus} /></span>
                    {member.suspended ? (
                      <button className="btn secondary" disabled={busy} onClick={() => void run(async () => {
                        await api(`/api/admin/members/${member.id}/unsuspend`, { method: "POST", body: JSON.stringify({ reason: "Unsuspended from overview" }) });
                        await loadSection("overview");
                      })}>Unsuspend</button>
                    ) : (
                      <button className="btn danger" disabled={busy} onClick={() => void run(async () => {
                        if (!window.confirm(`Suspend ${member.name}?`)) return;
                        await api(`/api/admin/members/${member.id}/suspend`, { method: "POST", body: JSON.stringify({ reason: "Suspended from overview", durationHours: 24 }) });
                        await loadSection("overview");
                      })}>Suspend</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="spread">
                <h2>Recent bookings</h2>
                <button className="btn secondary" type="button" onClick={() => setSection("bookings")}>Manage bookings</button>
              </div>
              {bookings.length === 0 ? <p className="muted">No bookings yet.</p> : null}
              {bookings.map((item) => (
                <div key={item.id} className="spread admin-row">
                  <button className="linkish" onClick={() => { setSection("bookings"); void run(async () => { const data = await api<{ booking: any }>(`/api/admin/bookings/${item.id}`); setBooking(data.booking); }); }}>
                    <strong>{item.title}</strong>
                  </button>
                  <span className="muted">{item.hirerName}{item.helperName ? ` → ${item.helperName}` : ""} · {item.status}</span>
                  {item.status !== "cancelled" && item.status !== "completed" ? (
                    <button className="btn secondary" disabled={busy} onClick={() => void run(async () => {
                      await api(`/api/admin/bookings/${item.id}`, { method: "PATCH", body: JSON.stringify({ hiddenFromPublic: true }) });
                      setNotice("Job hidden from public boards.");
                      await loadSection("overview");
                    })}>Hide</button>
                  ) : null}
                  {!["cancelled", "completed", "refunded"].includes(item.status) ? (
                    <button className="btn danger" disabled={busy} onClick={() => void run(async () => {
                      if (!window.confirm("Cancel this booking?")) return;
                      await api(`/api/admin/bookings/${item.id}/cancel`, { method: "POST" });
                      await loadSection("overview");
                    })}>Cancel</button>
                  ) : null}
                </div>
              ))}
            </div>
            <AdminPage embedded initialTab="overview" />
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
              <div className="admin-bulk-bar">
                <label className="field">Reason<input value={memberReason} onChange={(event) => setMemberReason(event.target.value)} /></label>
                <label className="field">Suspend hours<input value={durationHours} onChange={(event) => setDurationHours(event.target.value)} /></label>
                <label className="field">Bulk action
                  <select value={bulkAction} onChange={(event) => setBulkAction(event.target.value)}>
                    <option value="warn">Warn</option>
                    <option value="suspend">Suspend</option>
                    <option value="unsuspend">Unsuspend</option>
                    <option value="ban">Ban / block</option>
                    <option value="force_logout">Reset sessions</option>
                    <option value="grant_membership">Grant / extend membership</option>
                    <option value="revoke_membership">Revoke membership</option>
                  </select>
                </label>
                <button className="btn secondary" disabled={!selectedIds.length} onClick={() => void run(async () => {
                  if (memberReason.trim().length < 3) throw new Error("Enter a reason");
                  const selected = members.filter((member) => selectedIds.includes(member.id));
                  if (selected.some((member) => isProtectedTesterEmail(member.email))) throw new Error("Play tester accounts cannot be changed");
                  if ((bulkAction === "ban" || bulkAction === "suspend") && !window.confirm(`Apply ${bulkAction.replace("_", " ")} to ${selectedIds.length} members?`)) return;
                  await api("/api/admin/members/bulk", { method: "POST", body: JSON.stringify({ userIds: selectedIds, action: bulkAction, reason: memberReason, durationHours: Number(durationHours) }) });
                  setSelectedIds([]);
                  setNotice(`Bulk ${bulkAction.replace("_", " ")} completed.`);
                  await loadSection("members");
                })}>Apply bulk action</button>
                {selectedIds.length === 1 ? (() => {
                  const selected = members.find((member) => member.id === selectedIds[0]);
                  if (!selected) return null;
                  return (
                    <AdminMemberActions
                      memberName={selected.name}
                      memberEmail={selected.email}
                      suspended={selected.suspended}
                      banned={Boolean(selected.banned)}
                      onAction={(action) => void run(() => runMemberAction(selected, action))}
                    />
                  );
                })() : null}
              </div>
              {members.map((member) => (
                <div key={member.id} className="spread admin-row admin-member-row">
                  <label className="row">
                    <input type="checkbox" checked={selectedIds.includes(member.id)} onChange={(event) => setSelectedIds(event.target.checked ? [...selectedIds, member.id] : selectedIds.filter((id) => id !== member.id))} />
                    <button className="linkish" onClick={() => void run(async () => {
                      const data = await api<any>(`/api/admin/members/${member.id}`);
                      setDossier(data);
                      setEditProfile({ name: data.user.name, city: data.user.city, bio: data.user.bio || "" });
                    })}>{member.name}</button>
                  </label>
                  <span className="muted">{member.email} · <AdminMemberStatus banned={member.banned} suspended={member.suspended} fallback={member.membershipStatus} /></span>
                  <AdminMemberActions
                    memberName={member.name}
                    memberEmail={member.email}
                    suspended={member.suspended}
                    banned={Boolean(member.banned)}
                    onAction={(action) => void run(() => runMemberAction(member, action))}
                  />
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
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/unban`, { method: "POST", body: JSON.stringify({ reason: memberReason || "Unbanned by owner" }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); await loadSection("members"); })}>Unban</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/force-logout`, { method: "POST", body: JSON.stringify({ reason: memberReason || "Force logout by owner" }) }); setNotice("Member signed out of all sessions."); })}>Force logout</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/verify-email`, { method: "POST" }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Verify email</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/members/${dossier.user.id}/reset-password`, { method: "POST" }); setNotice("Password reset email sent."); })}>Send password reset</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/users/${dossier.user.id}/verified`, { method: "POST", body: JSON.stringify({ verified: !dossier.user.verifiedBadge }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Toggle verified badge</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/users/${dossier.user.id}/background-checked`, { method: "POST", body: JSON.stringify({ backgroundChecked: !dossier.user.backgroundCheckedBadge }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Toggle Background Checked Badge</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/users/${dossier.user.id}/admin-role`, { method: "POST", body: JSON.stringify({ isAdmin: !dossier.user.isAdmin }) }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Toggle Admin Role</button>
                  <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/users/${dossier.user.id}/membership/grant`, { method: "POST" }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Grant / Extend Membership (30d)</button>
                  <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/users/${dossier.user.id}/membership/revoke`, { method: "POST" }); setDossier(await api(`/api/admin/members/${dossier.user.id}`)); })}>Revoke Membership</button>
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
                <label className="field">Note<input value={memberNote} onChange={(event) => setMemberNote(event.target.value)} /></label>
                <label className="field">Tag<input value={memberTag} onChange={(event) => setMemberTag(event.target.value)} /></label>
                <label className="field">Notify subject<input value={notifySubject} onChange={(event) => setNotifySubject(event.target.value)} /></label>
                <label className="field">Notify message<textarea value={notifyMessage} onChange={(event) => setNotifyMessage(event.target.value)} /></label>
              </div>
            ) : null}
            {memberPanel ? (
              <div className="card">
                <h3>{memberPanel.title}</h3>
                {memberPanel.lines.map((line) => <p key={line}>{line}</p>)}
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
            <p className="muted">A service counts as offered only when the helper has Offer services turned on and the account is not suspended or banned.</p>
            <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(() => loadSection("services")); }}>
              <input placeholder="Search services or helpers" value={serviceQuery.q} onChange={(event) => setServiceQuery({ ...serviceQuery, q: event.target.value })} />
              <select value={serviceQuery.hidden} onChange={(event) => setServiceQuery({ ...serviceQuery, hidden: event.target.value })}>
                <option value="">All visibility</option>
                <option value="false">Visible</option>
                <option value="true">Hidden</option>
              </select>
              <select value={serviceQuery.offering} onChange={(event) => setServiceQuery({ ...serviceQuery, offering: event.target.value })}>
                <option value="">Offered now</option>
                <option value="all">All stored services</option>
                <option value="false">Offering turned off</option>
              </select>
            </form>
            {services.length === 0 ? <p className="muted">No offered services match these filters.</p> : null}
            {services.map((service) => (
              <div key={service.id} className="card">
                <strong>{service.title}</strong>
                <p className="muted">{service.helper.name} · {service.category} · {service.offered ? "Offered" : "Not offered"} · {service.hidden ? "Hidden" : "Visible"} · offering {service.helper.offerServices ? "on" : "off"}</p>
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
          <div className="stack">
            <AdminPage embedded initialTab="marketplace" />
            <div className="card">
              <h2>Marketplace orders</h2>
              {orders.length === 0 ? <p className="muted">No marketplace orders yet.</p> : null}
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

        {section === "dating" ? (
          <div className="stack">
            <div className="card">
              <h2>Dating moderation</h2>
              <p className="notice">Dating is paused for members. Profiles, photos, and reports stay available here for review. This switch stays off unless you confirm a change.</p>
              <p>Dating is currently {settings?.datingEnabled ? "shown" : "paused / hidden"}.</p>
            </div>
            <AdminPage embedded initialTab="dating" />
          </div>
        ) : null}

        {section === "verification" ? (
          <AdminVerificationQueue
            data={verifications}
            onChanged={async () => {
              setVerifications(await api<AdminVerificationQueueData>("/api/admin/verifications"));
            }}
          />
        ) : null}

        {legacyTab && section !== "dating" && section !== "settings" && section !== "overview" ? (
          <AdminPage embedded initialTab={legacyTab} />
        ) : null}

        {section === "settings" ? <AdminPage embedded initialTab="settings" /> : null}

        {section === "tools" ? <AdminPage /> : null}

        {["staff", "support", "appeals", "broadcast", "reviews", "fraud", "automod", "catalog", "cms", "promos", "analytics", "health", "privacy", "alerts"].includes(section) ? (
          <AdminOperatorPanels section={section} onError={setError} onNotice={setNotice} />
        ) : null}
        {["handoffs", "payouts", "chargebacks", "finance", "safety", "media", "growth", "geo", "mobile", "dataops", "sla", "feedback", "integrations"].includes(section) ? (
          <AdminPlatformPanels section={section} onError={setError} onNotice={setNotice} />
        ) : null}
        {section !== "tools" ? (
        <nav className="owner-os-dock" aria-label="Owner shortcuts">
          {[
            { id: "overview" as const, label: "Home" },
            { id: "helpers" as const, label: "Helpers" },
            { id: "escalations" as const, label: "Tickets" },
            { id: "users" as const, label: "Members" },
            { id: "settings" as const, label: "Controls" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={section === item.id || (item.id === "users" && section === "members") ? "active" : ""}
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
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
