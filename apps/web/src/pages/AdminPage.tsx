import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { currencyForCountry, formatMoney, paymentStatusLabel, type AdminDatingProfileDto, type AdminDatingReportDto, type AdminMarketplaceListingDto, type AdminMarketplaceReportDto, type DisputeDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AuthImage, PhotoLightbox } from "../components/AuthImage";
import { CountrySelect } from "../components/CountrySelect";
import { AdminConfirmDelete } from "../components/AdminConfirmDelete";
import { AdminMetricCard } from "../components/AdminMetricCards";
import { AdminMetricDrawer } from "../components/AdminMetricDrawer";
import { DatingMasterSwitch } from "../components/DatingMasterSwitch";
import { AdminKillSwitch } from "../components/AdminKillSwitch";
import { AdminDatingPanel } from "./AdminDatingPanel";
import { AdminMarketplacePanel } from "./AdminMarketplacePanel";
import { AdminHelpersPanel } from "./AdminHelpersPanel";
import type { AdminHomeMetricKey, AdminMetricDrilldown } from "../lib/adminMetrics";
import { AdminVerificationQueue, type AdminVerificationQueueData } from "./AdminVerificationQueue";
import { AdminMemberActions, isProtectedTesterEmail, type MemberActionId } from "../components/AdminMemberActions";
import { AdminMemberStatus } from "../components/AdminMemberStatus";
import { isCurrentLoad, notifyPlatformControls, useLiveReload } from "../lib/liveSync";

export type AdminCommandTab = "overview" | "verifications" | "helpers" | "users" | "bookings" | "photos" | "disputes" | "escalations" | "moderation" | "dating" | "marketplace" | "settings" | "audit";
type Tab = AdminCommandTab;

type OpsEscalationRow = {
  id: string;
  userId: string | null;
  contactEmail: string | null;
  contactName: string | null;
  category: string;
  priority: string;
  subject: string;
  summary: string;
  transcript: Array<{ role: string; text: string; at: string }>;
  status: string;
  needsOwner: boolean;
  ownerNotifiedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
};

type AdminPhoto = {
  id: string;
  jobId: string;
  kind: "completion" | "dispute";
  kindLabel: string;
  url: string;
  createdAt: string;
  uploadedBy: { id: string; name: string; email: string };
  job: { id: string; title: string; status: string; hirerName: string; helperName: string };
  paymentStatus: string;
  retentionExpiresAt: string;
  legalHold: boolean;
  legalHoldReason: string;
  hiddenFromUsers: boolean;
  pastRetention: boolean;
};

type Overview = {
  totals: {
    totalUsers: number;
    activeMembers: number;
    membershipRevenue: number;
    bookings: { open: number; inProgress: number; awaitingSignoff: number; completed: number; disputed: number };
    escrowHeld: number;
    releasedToHelpers: number;
    refunded: number;
    openDisputes: number;
    dating?: {
      totalProfiles: number;
      activeProfiles: number;
      openReports: number;
      mutualMatches: number;
    };
    marketplace?: {
      activeListings: number;
      pendingListings: number;
      soldListings: number;
      pendingOrSoldListings: number;
      totalOffers: number;
      openReports: number;
    };
    vault?: {
      heldInVault: number;
      totalCollected: number;
      totalWithdrawnToBank: number;
      holdPayoutsInVault: boolean;
    };
    pendingVerifications?: number;
  };
  activity: Array<{ id: string; type: string; title: string; detail: string; createdAt: string }>;
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  country: string;
  city: string;
  isAdmin: boolean;
  offerServices: boolean;
  membershipStatus: string;
  membershipExpiresAt: string | null;
  reliabilityPercent: number;
  completedJobsCount: number;
  noShowCount: number;
  helperCancelCount: number;
  verifiedBadge: boolean;
  backgroundCheckedBadge: boolean;
  topBunny: boolean;
  suspended: boolean;
  banned?: boolean;
  payoutAccountStatus: string;
};

type BookingRow = {
  id: string;
  title: string;
  status: string;
  amount: number;
  currency: string;
  hirerName: string;
  helperName: string;
  paymentStatus: string;
};

type BookingDetail = BookingRow & {
  description: string;
  checkInPin: string | null;
  checkedInAt: string | null;
  completionNote: string;
  hirer: { name: string; email: string };
  helper: { name: string; email: string } | null;
  payment: { status: string; amount: number; currency: string; receiptNumber: string } | null;
  photos: Array<{ id: string; url: string; kind: string }>;
  dispute: { reason: string; details: string; status: string; resolutionNote?: string } | null;
  messages: Array<{ id: string; body: string; createdAt: string; sender: { name: string } }>;
  offers?: Array<{ id: string; message: string; status: string; proposedAmount: number | null; helperName: string }>;
};

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "verifications", label: "Pending Verifications" },
  { id: "helpers", label: "AI Helpers" },
  { id: "users", label: "Users & Members" },
  { id: "bookings", label: "Bookings & Payments" },
  { id: "photos", label: "Photos" },
  { id: "disputes", label: "Disputes" },
  { id: "escalations", label: "Escalations" },
  { id: "moderation", label: "Moderation" },
  { id: "dating", label: "Dating" },
  { id: "marketplace", label: "Marketplace" },
  { id: "settings", label: "Settings" },
  { id: "audit", label: "Audit Log" },
];

export function AdminPage({
  initialTab,
  embedded = false,
}: {
  initialTab?: AdminCommandTab;
  embedded?: boolean;
} = {}) {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>(initialTab || "overview");
  const [error, setError] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userTotal, setUserTotal] = useState(0);
  const [userPage, setUserPage] = useState(1);
  const [userQuery, setUserQuery] = useState({ q: "", country: "", membership: "", suspended: "", role: "" });
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingUser, setDeletingUser] = useState(false);
  const [userActionError, setUserActionError] = useState("");
  const [userActionNotice, setUserActionNotice] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState<null | { title: string; warning: string; run: () => Promise<void> }>(null);
  const [pendingDatingToggle, setPendingDatingToggle] = useState<boolean | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [bookingQuery, setBookingQuery] = useState({ q: "", status: "" });
  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [photoQuery, setPhotoQuery] = useState({ q: "", filter: "" });
  const [holdReason, setHoldReason] = useState<Record<string, string>>({});
  const [purgeMessage, setPurgeMessage] = useState("");
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [partial, setPartial] = useState("");
  const [disputes, setDisputes] = useState<DisputeDto[]>([]);
  const [marketplaceDisputes, setMarketplaceDisputes] = useState<Array<{
    id: string;
    listingTitle: string;
    buyerName: string;
    sellerName: string;
    reason: string;
    details: string;
    status: string;
    resolution: string;
    paymentAmountCents: number;
  }>>([]);
  const [escalations, setEscalations] = useState<OpsEscalationRow[]>([]);
  const [escalationCounts, setEscalationCounts] = useState({ openCount: 0, urgentCount: 0 });
  const [escalationNote, setEscalationNote] = useState<Record<string, string>>({});
  const [escalationReply, setEscalationReply] = useState<Record<string, string>>({});
  const [openTranscript, setOpenTranscript] = useState<Record<string, boolean>>({});
  const [disputePartial, setDisputePartial] = useState<Record<string, string>>({});
  const [resolutionNote, setResolutionNote] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<Array<{ id: string; title: string; description: string; status: string; hirerName: string }>>([]);
  const [services, setServices] = useState<Array<{ id: string; title: string; description: string; helperName: string }>>([]);
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; reviewerName: string; revieweeName: string; jobTitle: string }>>([]);
  const [modQuery, setModQuery] = useState("");
  const [settings, setSettings] = useState({
    membershipPriceCents: 99,
    signOffWindowHours: 48,
    allowNewSignups: true,
    announcementBanner: "",
    photoRetentionDays: 180,
    maintenanceMode: false,
    jobsEnabled: true,
    marketplaceEnabled: true,
    datingEnabled: true,
    datingActive: true,
  });
  const [broadcast, setBroadcast] = useState({ audience: "all_users" as "all_users" | "active_members", subject: "", message: "" });
  const [broadcastPreview, setBroadcastPreview] = useState<number | null>(null);
  const [broadcastConfirm, setBroadcastConfirm] = useState(false);
  const [broadcastNotice, setBroadcastNotice] = useState("");
  const [helpersOpen, setHelpersOpen] = useState(false);
  const [quickCommand, setQuickCommand] = useState("");
  const [categories, setCategories] = useState<Array<{ id: string; name: string; slug: string; group: string; active: boolean; icon: string }>>([]);
  const [newCategory, setNewCategory] = useState({ name: "", group: "Home & Repairs", icon: "⭐", description: "" });
  const [logs, setLogs] = useState<Array<{ id: string; action: string; targetType: string; details: string; createdAt: string; actor: { name: string; email: string } }>>([]);
  const [ownerPayouts, setOwnerPayouts] = useState<{
    banks: Array<{ id: string; bankName: string; holderName: string; country: string; currency: string; rail: string; accountType: string; last4: string; isPrimary: boolean }>;
    payouts: { availableBalance: number; totalRevenue: number; totalPaidOut: number; history: Array<{ id: string; amount: number; currency: string; status: string; receiptNumber: string; bankName: string; last4: string; createdAt: string }> };
    stripeEnabled: boolean;
    demoEnabled: boolean;
    stripeDashboardUrl: string | null;
    vault: {
      heldInVault: number;
      totalCollected: number;
      totalWithdrawnToBank: number;
      holdPayoutsInVault: boolean;
      holdLocked: boolean;
      hasPrimaryBank: boolean;
      ledger: Array<{
        id: string;
        type: "deposit" | "withdrawal";
        userName: string;
        userEmail: string;
        amount: number;
        currency: string;
        receiptNumber: string;
        bankName: string;
        last4: string;
        status: string;
        createdAt: string;
      }>;
    };
  } | null>(null);
  const [bankForm, setBankForm] = useState({ bankName: "", holderName: "", country: "US", currency: "USD", accountType: "checking", last4: "" });
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [datingProfiles, setDatingProfiles] = useState<AdminDatingProfileDto[]>([]);
  const [datingReports, setDatingReports] = useState<AdminDatingReportDto[]>([]);
  const [datingQuery, setDatingQuery] = useState({ q: "", city: "", county: "", active: "", minPhotos: "", minReports: "" });
  const [datingReportStatus, setDatingReportStatus] = useState("open");
  const [marketplaceListings, setMarketplaceListings] = useState<AdminMarketplaceListingDto[]>([]);
  const [marketplaceReports, setMarketplaceReports] = useState<AdminMarketplaceReportDto[]>([]);
  const [marketplaceQuery, setMarketplaceQuery] = useState({ q: "", category: "", city: "", county: "", status: "", minPrice: "", maxPrice: "", minPhotos: "", minReports: "" });
  const [marketplaceReportStatus, setMarketplaceReportStatus] = useState("open");
  const [metricKey, setMetricKey] = useState<AdminHomeMetricKey | null>(null);
  const [metricDrilldown, setMetricDrilldown] = useState<AdminMetricDrilldown | null>(null);
  const [metricLoading, setMetricLoading] = useState(false);
  const [metricError, setMetricError] = useState("");
  const [verifications, setVerifications] = useState<AdminVerificationQueueData | null>(null);
  const [pendingVerificationCount, setPendingVerificationCount] = useState(0);
  const loadSeqRef = useRef(0);

  function ownerRailLabel(rail: string) {
    if (rail === "ach") return "ACH";
    if (rail === "sort_code") return "Bacs";
    if (rail === "sepa") return "SEPA";
    if (rail === "eft") return "EFT";
    return rail || "Local bank transfer";
  }

  async function loadTab(next = tab) {
    const seq = ++loadSeqRef.current;
    setError("");
    try {
      if (next === "overview") {
        const [overviewData, verificationData] = await Promise.all([
          api<Overview>("/api/admin/overview"),
          api<AdminVerificationQueueData>("/api/admin/verifications"),
        ]);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setOverview(overviewData);
        setVerifications(verificationData);
        setPendingVerificationCount(verificationData.pendingCount);
      }
      if (next === "verifications") {
        const verificationData = await api<AdminVerificationQueueData>("/api/admin/verifications");
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setVerifications(verificationData);
        setPendingVerificationCount(verificationData.pendingCount);
      }
      if (next === "users") {
        const params = new URLSearchParams({ page: String(userPage), pageSize: "20", ...userQuery });
        const data = await api<{ users: AdminUser[]; total: number }>(`/api/admin/users?${params}`);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setUsers(data.users);
        setUserTotal(data.total);
        setSelectedUser((current) => (current ? data.users.find((item) => item.id === current.id) || null : current));
      }
      if (next === "bookings") {
        const params = new URLSearchParams({ page: "1", pageSize: "30", ...bookingQuery });
        const data = await api<{ bookings: BookingRow[] }>(`/api/admin/bookings?${params}`);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setBookings(data.bookings);
      }
      if (next === "photos") {
        const params = new URLSearchParams({ page: "1", pageSize: "40", q: photoQuery.q, filter: photoQuery.filter });
        const data = await api<{ photos: AdminPhoto[] }>(`/api/admin/photos?${params}`);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setPhotos(data.photos);
      }
      if (next === "disputes") {
        const data = await api<{ disputes: DisputeDto[] }>("/api/admin/disputes");
        const marketplace = await api<{ disputes: typeof marketplaceDisputes }>("/api/admin/marketplace/disputes");
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setDisputes(data.disputes);
        setMarketplaceDisputes(marketplace.disputes);
      }
      if (next === "escalations") {
        const data = await api<{ escalations: OpsEscalationRow[]; openCount: number; urgentCount: number }>("/api/admin/escalations");
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setEscalations(data.escalations);
        setEscalationCounts({ openCount: data.openCount, urgentCount: data.urgentCount });
      }
      if (next === "moderation") {
        const q = encodeURIComponent(modQuery);
        const [customRequests, customServices, reviewData] = await Promise.all([
          api<{ requests: typeof requests }>(`/api/admin/moderation/custom-requests?q=${q}`),
          api<{ services: typeof services }>(`/api/admin/moderation/custom-services?q=${q}`),
          api<{ reviews: typeof reviews }>(`/api/admin/moderation/reviews?q=${q}`),
        ]);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setRequests(customRequests.requests);
        setServices(customServices.services);
        setReviews(reviewData.reviews);
      }
      if (next === "dating") {
        const params = new URLSearchParams({ page: "1", pageSize: "40", ...datingQuery });
        const reportParams = new URLSearchParams({ page: "1", pageSize: "40", status: datingReportStatus });
        const [profileData, reportData] = await Promise.all([
          api<{ profiles: AdminDatingProfileDto[] }>(`/api/admin/dating/profiles?${params}`),
          api<{ reports: AdminDatingReportDto[] }>(`/api/admin/dating/reports?${reportParams}`),
        ]);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setDatingProfiles(profileData.profiles);
        setDatingReports(reportData.reports);
      }
      if (next === "marketplace") {
        const params = new URLSearchParams({ page: "1", pageSize: "40", ...marketplaceQuery });
        const reportParams = new URLSearchParams({ page: "1", pageSize: "40", status: marketplaceReportStatus });
        const [listingData, reportData] = await Promise.all([
          api<{ listings: AdminMarketplaceListingDto[] }>(`/api/admin/marketplace/listings?${params}`),
          api<{ reports: AdminMarketplaceReportDto[] }>(`/api/admin/marketplace/reports?${reportParams}`),
        ]);
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setMarketplaceListings(listingData.listings);
        setMarketplaceReports(reportData.reports);
      }
      if (next === "settings") {
        const data = await api<{ settings: typeof settings; categories: typeof categories; ownerPayouts: typeof ownerPayouts }>("/api/admin/settings");
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setSettings(data.settings);
        setCategories(data.categories);
        setOwnerPayouts(data.ownerPayouts);
      }
      if (next === "audit") {
        const data = await api<{ logs: typeof logs }>("/api/admin/audit?pageSize=50");
        if (!isCurrentLoad(loadSeqRef, seq)) return;
        setLogs(data.logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin data");
    }
  }

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (embedded) return;
    if (window.location.hash === "#escalations") setTab("escalations");
    if (window.location.hash === "#helpers") setTab("helpers");
    if (window.location.hash === "#verifications") setTab("verifications");
  }, [embedded]);

  useEffect(() => {
    if (!user?.isAdmin) return;
    void api<AdminVerificationQueueData>("/api/admin/verifications")
      .then((data) => {
        setPendingVerificationCount(data.pendingCount);
        setVerifications((current) => current || data);
      })
      .catch(() => undefined);
  }, [user?.id, user?.isAdmin]);

  useEffect(() => {
    if (user?.isAdmin && tab !== "helpers") void loadTab(tab);
  }, [user?.id, tab, userPage, userQuery, bookingQuery, photoQuery, modQuery, datingQuery, datingReportStatus, marketplaceQuery, marketplaceReportStatus]);

  useLiveReload(() => {
    if (user?.isAdmin && tab !== "helpers") void loadTab(tab);
  });

  async function runAdminAction(work: () => Promise<void>, fallback = "Could not complete that admin action") {
    setError("");
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    }
  }

  async function runUserMenuAction(item: AdminUser, action: MemberActionId) {
    if (isProtectedTesterEmail(item.email) && ["suspend", "ban", "delete", "reset-sessions"].includes(action)) {
      throw new Error("Play tester accounts cannot be changed");
    }
    setSelectedUser(item);
    if (action === "profile" || action === "reports" || action === "bookings" || action === "listings" || action === "payments" || action === "payouts") {
      const data = await api<any>(`/api/admin/members/${item.id}`);
      const lines =
        action === "profile"
          ? [`${data.user.email} · ${data.user.city}`, `Membership ${data.user.membershipStatus}`]
          : action === "reports"
            ? [...(data.reportsAgainst || []), ...(data.reportsFiled || [])].map((row: any) => `${row.reason || row.id} · ${row.status}`)
            : action === "bookings"
              ? (data.bookings || []).map((row: any) => `${row.title} · ${row.status}`)
              : action === "listings"
                ? (data.listings || []).map((row: any) => `${row.title} · ${row.status}`)
                : (data.payments || []).map((row: any) => `${row.jobTitle} · ${row.status}`);
      setUserActionNotice(lines.length ? lines.join(" · ") : "No records yet.");
      return;
    }
    if (action === "timeline") {
      const data = await api<{ events: Array<{ action: string; details: string }> }>(`/api/admin/timeline/user/${item.id}`);
      setUserActionNotice(data.events.length ? data.events.map((event) => `${event.action}: ${event.details}`).join(" · ") : "No timeline events yet.");
      return;
    }
    if (action === "preview") {
      const preview = await api<{ preview: { name: string; jobs: unknown[]; services: unknown[]; listings: unknown[] } }>(`/api/admin/members/${item.id}/preview`);
      setUserActionNotice(`Preview as ${preview.preview.name}: ${preview.preview.jobs.length} jobs, ${preview.preview.services.length} services, ${preview.preview.listings.length} listings`);
      return;
    }
    if (action === "notify") {
      const subject = window.prompt("Message subject") || "";
      const message = window.prompt("Message") || "";
      if (!subject.trim() || !message.trim()) throw new Error("Enter a subject and message");
      await api("/api/admin/notify", { method: "POST", body: JSON.stringify({ audience: "one", userId: item.id, subject, message }) });
      setUserActionNotice(`Message sent to ${item.name}.`);
      return;
    }
    if (action === "warn") {
      const reason = window.prompt("Warning reason") || "";
      if (reason.trim().length < 3) throw new Error("Enter a reason");
      await api(`/api/admin/members/${item.id}/warn`, { method: "POST", body: JSON.stringify({ reason }) });
      setUserActionNotice(`${item.name} warned.`);
      return;
    }
    if (action === "suspend") {
      const reason = window.prompt("Suspension reason") || "";
      const hours = window.prompt("Duration in hours", "24") || "24";
      if (reason.trim().length < 3) throw new Error("Enter a reason");
      if (!window.confirm(`Suspend ${item.name}?`)) return;
      await api(`/api/admin/members/${item.id}/suspend`, { method: "POST", body: JSON.stringify({ reason, durationHours: Number(hours) || undefined }) });
      await loadTab("users");
      return;
    }
    if (action === "unsuspend") {
      await api(`/api/admin/members/${item.id}/unsuspend`, { method: "POST", body: JSON.stringify({ reason: "Unsuspended by owner" }) });
      await loadTab("users");
      return;
    }
    if (action === "ban") {
      const reason = window.prompt("Ban reason") || "";
      if (reason.trim().length < 3) throw new Error("Enter a reason");
      if (!window.confirm(`Ban ${item.name}?`)) return;
      await api(`/api/admin/members/${item.id}/ban`, { method: "POST", body: JSON.stringify({ reason }) });
      await loadTab("users");
      return;
    }
    if (action === "unban") {
      await api(`/api/admin/members/${item.id}/unban`, { method: "POST", body: JSON.stringify({ reason: "Unbanned by owner" }) });
      await loadTab("users");
      return;
    }
    if (action === "reset-sessions") {
      await api(`/api/admin/members/${item.id}/force-logout`, { method: "POST", body: JSON.stringify({ reason: "Sessions reset by owner" }) });
      setUserActionNotice(`${item.name} signed out of all sessions.`);
      return;
    }
    if (action === "grant" || action === "extend") {
      if (action === "extend") await api(`/api/admin/members/${item.id}/membership/extend`, { method: "POST", body: JSON.stringify({ days: 30 }) });
      else await api(`/api/admin/users/${item.id}/membership/grant`, { method: "POST" });
      await loadTab("users");
      return;
    }
    if (action === "revoke") {
      await api(`/api/admin/users/${item.id}/membership/revoke`, { method: "POST" });
      await loadTab("users");
      return;
    }
    if (action === "verified") {
      await api(`/api/admin/users/${item.id}/verified`, { method: "POST", body: JSON.stringify({ verified: !item.verifiedBadge }) });
      await loadTab("users");
      return;
    }
    if (action === "background") {
      await api(`/api/admin/users/${item.id}/background-checked`, { method: "POST", body: JSON.stringify({ backgroundChecked: !item.backgroundCheckedBadge }) });
      await loadTab("users");
      return;
    }
    if (action === "role") {
      await api(`/api/admin/users/${item.id}/admin-role`, { method: "POST", body: JSON.stringify({ isAdmin: !item.isAdmin }) });
      await loadTab("users");
      return;
    }
    if (action === "tag") {
      const tag = window.prompt("Tag") || "";
      if (!tag.trim()) throw new Error("Enter a tag");
      await api(`/api/admin/members/${item.id}/tags`, { method: "POST", body: JSON.stringify({ tag }) });
      setUserActionNotice(`Tagged ${item.name}.`);
      return;
    }
    if (action === "note") {
      const body = window.prompt("Staff note") || "";
      if (body.trim().length < 3) throw new Error("Enter a note");
      await api(`/api/admin/members/${item.id}/notes`, { method: "POST", body: JSON.stringify({ body }) });
      setUserActionNotice("Note saved.");
      return;
    }
    if (action === "verify-approve" || action === "verify-reject") {
      const queue = await api<{ submissions: Array<{ id: string; userId: string; status: string }> }>("/api/admin/verifications");
      const pending = queue.submissions.find((row) => row.userId === item.id && row.status === "pending");
      if (!pending) throw new Error("No pending verification for this member");
      if (action === "verify-approve") await api(`/api/admin/verifications/${pending.id}/approve`, { method: "POST" });
      else await api(`/api/admin/verifications/${pending.id}/reject`, { method: "POST", body: JSON.stringify({ reason: "Rejected by owner" }) });
      setUserActionNotice(`Verification ${action === "verify-approve" ? "approved" : "rejected"}.`);
      return;
    }
    if (action === "delete") {
      if (!window.confirm(`Delete ${item.name}? Type DELETE on the next prompt.`)) return;
      const confirmText = window.prompt("Type DELETE to confirm") || "";
      if (confirmText !== "DELETE") throw new Error("Type DELETE to confirm permanent account deletion");
      const reason = window.prompt("Deletion reason") || "";
      if (reason.trim().length < 3) throw new Error("Enter a deletion reason");
      await api(`/api/admin/members/${item.id}`, { method: "DELETE", body: JSON.stringify({ reason, confirm: "DELETE" }) });
      setSelectedUser(null);
      await loadTab("users");
    }
  }

  const bookingTotalLabel = useMemo(() => {
    if (!overview) return "";
    const b = overview.totals.bookings;
    return `${b.open} open · ${b.inProgress} in progress · ${b.awaitingSignoff} awaiting sign-off · ${b.completed} completed · ${b.disputed} disputed`;
  }, [overview]);

  async function inspectMetric(nextKey: AdminHomeMetricKey) {
    setMetricKey(nextKey);
    setMetricDrilldown(null);
    setMetricError("");
    setMetricLoading(true);
    try {
      setMetricDrilldown(await api<AdminMetricDrilldown>(`/api/admin/metrics/${nextKey}`));
    } catch (err) {
      setMetricError(err instanceof Error ? err.message : "Could not load those records");
    } finally {
      setMetricLoading(false);
    }
  }

  function closeMetricDrawer() {
    setMetricKey(null);
    setMetricDrilldown(null);
    setMetricError("");
    setMetricLoading(false);
  }

  function setDatingEnabled(datingEnabled: boolean) {
    setPendingDatingToggle(datingEnabled);
  }

  function confirmDatingToggle() {
    if (pendingDatingToggle === null) return;
    const datingEnabled = pendingDatingToggle;
    setPendingDatingToggle(null);
    setSettings({ ...settings, datingEnabled });
    void runAdminAction(async () => {
      await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ datingEnabled, confirmDatingToggle: true }) });
      notifyPlatformControls({ datingEnabled });
      setActionNotice(datingEnabled ? "Dating is SHOWN (Phase 3)." : "Dating is HIDDEN (Phase 1). Profiles and data are preserved.");
      await loadTab("settings");
    });
  }

  if (authLoading) {
    return (
      <div className="card">
        <h1>Owner Command Center</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user?.isAdmin) {
    return (
      <div className="card">
        <h1>Owner Command Center</h1>
        <p>Sign in with the owner account to manage Bunny.</p>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="stack owner-os">
      {(!embedded || tab === "overview") ? (
      <div className="card owner-os-hero">
        <p className="royal-kicker">Owner OS</p>
        <h1>Owner Command Center</h1>
        <p className="muted">Full visibility and control over members, bookings, Dating, Marketplace, disputes, moderation, AI Helpers, and live platform settings.</p>
        <form
          className="owner-command-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (!embedded) setTab("helpers");
            setHelpersOpen(true);
            if (!embedded) window.history.replaceState(null, "", "#helpers");
          }}
        >
          <input
            value={quickCommand}
            onChange={(e) => setQuickCommand(e.target.value)}
            placeholder="Ask AI Helpers or jump to a live control"
            aria-label="Owner quick command"
          />
          <button className="btn" type="submit">Open Helpers</button>
        </form>
        <div className="owner-command-chips">
          {["Show overview metrics", "List open escalations", "Read kill switches", "Recent signups"].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setQuickCommand(chip);
                if (!embedded) setTab("helpers");
                setHelpersOpen(true);
              }}
            >
              {chip}
            </button>
          ))}
        </div>
        {!embedded ? (
        <div className="admin-tabs owner-os-tabs">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={tab === item.id ? "active" : ""}
              onClick={() => {
                setTab(item.id);
                window.history.replaceState(null, "", item.id === "escalations" ? "#escalations" : item.id === "helpers" ? "#helpers" : item.id === "verifications" ? "#verifications" : window.location.pathname);
              }}
            >
              {item.label}
              {item.id === "verifications" && pendingVerificationCount > 0 ? (
                <span className="badge warn verification-tab-count">{pendingVerificationCount}</span>
              ) : null}
            </button>
          ))}
        </div>
        ) : null}
        {error && <div className="error">{error}</div>}
        {actionNotice && <div className="notice">{actionNotice}</div>}
        {pendingDatingToggle !== null && (
          <div className="card danger-zone">
            <h3>{pendingDatingToggle ? "Show Dating to members?" : "Hide Dating from members?"}</h3>
            <p>{pendingDatingToggle ? "This makes Dating visible immediately." : "Profiles and data stay preserved."}</p>
            <div className="row">
              <button className="btn" type="button" onClick={confirmDatingToggle}>Confirm Dating change</button>
              <button className="btn secondary" type="button" onClick={() => setPendingDatingToggle(null)}>Cancel</button>
            </div>
          </div>
        )}
        {pendingDelete && (
          <AdminConfirmDelete
            title={pendingDelete.title}
            warning={pendingDelete.warning}
            busy={deleteBusy}
            onCancel={() => setPendingDelete(null)}
            onConfirm={async () => {
              setDeleteBusy(true);
              setError("");
              try {
                await pendingDelete.run();
                setPendingDelete(null);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not delete this item");
                throw err;
              } finally {
                setDeleteBusy(false);
              }
            }}
          />
        )}
      </div>
      ) : embedded && (error || actionNotice) ? (
        <>
          {error && <div className="error">{error}</div>}
          {actionNotice && <div className="notice">{actionNotice}</div>}
        </>
      ) : null}

      {tab === "overview" && overview && (
        <>
          <div className="stat-grid">
            <AdminMetricCard metricKey="total-users" label="Total users" value={overview.totals.totalUsers} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="active-members" label="Active members" value={overview.totals.activeMembers} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="membership-revenue" label="Membership revenue" value={formatMoney(overview.totals.membershipRevenue, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="protected-payment-held" label="Protected Payment held" value={formatMoney(overview.totals.escrowHeld, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="released-to-helpers" label="Released to helpers" value={formatMoney(overview.totals.releasedToHelpers, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="refunded" label="Refunded" value={formatMoney(overview.totals.refunded, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="open-disputes" label="Open disputes" value={overview.totals.openDisputes} onInspect={inspectMetric} />
            <AdminMetricCard
              metricKey="bookings"
              label="Bookings"
              value={overview.totals.bookings.open + overview.totals.bookings.inProgress + overview.totals.bookings.awaitingSignoff + overview.totals.bookings.completed + overview.totals.bookings.disputed}
              detail={bookingTotalLabel}
              onInspect={inspectMetric}
            />
            <AdminMetricCard metricKey="held-in-vault" label="Held in Vault (Available)" value={formatMoney(overview.totals.vault?.heldInVault || 0, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="total-collected" label="Total Collected" value={formatMoney(overview.totals.vault?.totalCollected || 0, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="total-withdrawn-to-bank" label="Total Withdrawn to Bank" value={formatMoney(overview.totals.vault?.totalWithdrawnToBank || 0, "USD", "en-US")} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="dating-profiles" label="Dating profiles" value={overview.totals.dating?.totalProfiles || 0} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="active-dating-profiles" label="Active Dating profiles" value={overview.totals.dating?.activeProfiles || 0} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="open-dating-reports" label="Open Dating reports" value={overview.totals.dating?.openReports || 0} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="mutual-dating-matches" label="Mutual Dating matches" value={overview.totals.dating?.mutualMatches || 0} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="active-marketplace-listings" label="Active Marketplace listings" value={overview.totals.marketplace?.activeListings || 0} onInspect={inspectMetric} />
            <AdminMetricCard
              metricKey="pending-sold-listings"
              label="Pending / sold listings"
              value={overview.totals.marketplace?.pendingOrSoldListings || 0}
              detail={`${overview.totals.marketplace?.pendingListings || 0} pending · ${overview.totals.marketplace?.soldListings || 0} sold`}
              onInspect={inspectMetric}
            />
            <AdminMetricCard metricKey="marketplace-offers" label="Marketplace offers" value={overview.totals.marketplace?.totalOffers || 0} onInspect={inspectMetric} />
            <AdminMetricCard metricKey="open-marketplace-reports" label="Open Marketplace reports" value={overview.totals.marketplace?.openReports || 0} onInspect={inspectMetric} />
            <button className="stat-card verification-stat" type="button" onClick={() => { if (!embedded) setTab("verifications"); }}>
              <span className="muted">Pending verifications</span>
              <strong>{overview.totals.pendingVerifications ?? pendingVerificationCount}</strong>
            </button>
          </div>
          {verifications ? (
            <AdminVerificationQueue
              data={verifications}
              compact
              onChanged={async () => {
                await loadTab("overview");
              }}
            />
          ) : null}
          <div className="card">
            <h2>Recent platform activity</h2>
            {overview.activity.map((item) => (
              <p key={item.id}><strong>{item.title}</strong> · {item.detail} · <span className="muted">{new Date(item.createdAt).toLocaleString()}</span></p>
            ))}
          </div>
        </>
      )}

      {tab === "verifications" && (
        <AdminVerificationQueue
          data={verifications}
          onChanged={async () => {
            await loadTab("verifications");
          }}
        />
      )}

      {tab === "users" && (
        <div className="card">
          <h2>Users & Members</h2>
          <form className="filters" onSubmit={(e) => { e.preventDefault(); setUserPage(1); void loadTab("users"); }}>
            <input placeholder="Search name, email, or city" value={userQuery.q} onChange={(e) => setUserQuery({ ...userQuery, q: e.target.value })} />
            <input placeholder="Country code" value={userQuery.country} onChange={(e) => setUserQuery({ ...userQuery, country: e.target.value })} />
            <select value={userQuery.membership} onChange={(e) => setUserQuery({ ...userQuery, membership: e.target.value })}>
              <option value="">All memberships</option>
              <option value="active">Active</option>
              <option value="none">None</option>
              <option value="expired">Expired</option>
              <option value="canceled">Canceled</option>
            </select>
            <select value={userQuery.suspended} onChange={(e) => setUserQuery({ ...userQuery, suspended: e.target.value })}>
              <option value="">All accounts</option>
              <option value="false">Active accounts</option>
              <option value="true">Suspended</option>
            </select>
            <select value={userQuery.role} onChange={(e) => setUserQuery({ ...userQuery, role: e.target.value })}>
              <option value="">All roles</option>
              <option value="admin">Admins</option>
              <option value="helper">Helpers</option>
              <option value="hirer">Hirers</option>
            </select>
            <button className="btn" type="submit">Filter</button>
          </form>
          <div className="table-wrap admin-users-table-wrap">
          <table className="table admin-users-table">
            <thead><tr><th>User</th><th>Location</th><th>Membership</th><th className="admin-users-reliability">Reliability</th><th className="admin-users-status">Status</th><th>Actions</th></tr></thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id}>
                  <td><button className="linkish" onClick={() => { setSelectedUser(item); setDeleteConfirmOpen(false); setDeleteConfirmation(""); setUserActionError(""); }}>{item.name}</button><div className="muted">{item.email}</div></td>
                  <td>{item.city}, {item.country}</td>
                  <td>{item.membershipStatus}{item.membershipExpiresAt ? ` · ${new Date(item.membershipExpiresAt).toLocaleDateString()}` : ""}</td>
                  <td className="admin-users-reliability">{item.reliabilityPercent}% · {item.completedJobsCount} jobs · {item.helperCancelCount} cancels · {item.noShowCount} no-shows</td>
                  <td className="admin-users-status"><AdminMemberStatus banned={item.banned} suspended={item.suspended} fallback={item.isAdmin ? "Admin" : item.offerServices ? "Helper" : "Hirer"} />{item.verifiedBadge ? " · Verified" : ""}{item.backgroundCheckedBadge ? " · Background Checked" : ""}</td>
                  <td>
                    <AdminMemberActions
                      memberName={item.name}
                      memberEmail={item.email}
                      suspended={item.suspended}
                      banned={Boolean(item.banned)}
                      onAction={(action) => void runAdminAction(() => runUserMenuAction(item, action))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="row">
            <button className="btn secondary" disabled={userPage <= 1} onClick={() => setUserPage(userPage - 1)}>Previous</button>
            <span className="muted">Page {userPage} · {userTotal} users</span>
            <button className="btn secondary" disabled={userPage * 20 >= userTotal} onClick={() => setUserPage(userPage + 1)}>Next</button>
          </div>
          {userActionNotice && <div className="notice">{userActionNotice}</div>}
          {userActionError && !deleteConfirmOpen && <div className="error">{userActionError}</div>}
          {selectedUser && (
            <div className="card" style={{ marginTop: 12 }}>
              <h3>{selectedUser.name}</h3>
              <p>{selectedUser.email} · {selectedUser.city}, {selectedUser.country}</p>
              <p>Membership {selectedUser.membershipStatus} · payout {selectedUser.payoutAccountStatus}</p>
              <p>{selectedUser.reliabilityPercent}% reliable · {selectedUser.completedJobsCount} completed · {selectedUser.noShowCount} no-shows · {selectedUser.helperCancelCount} cancels</p>
              <div className="row">
                <button className="btn" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/membership/grant`, { method: "POST" }); await loadTab("users"); })}>Grant / Extend Membership (30d)</button>
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/membership/revoke`, { method: "POST" }); await loadTab("users"); })}>Revoke Membership</button>
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/verified`, { method: "POST", body: JSON.stringify({ verified: !selectedUser.verifiedBadge }) }); await loadTab("users"); })}>Toggle Top Bunny / Verified Badge</button>
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/background-checked`, { method: "POST", body: JSON.stringify({ backgroundChecked: !selectedUser.backgroundCheckedBadge }) }); await loadTab("users"); })}>Toggle Background Checked Badge</button>
                {selectedUser.suspended ? (
                  <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/unsuspend`, { method: "POST" }); await loadTab("users"); })}>Unsuspend Account</button>
                ) : (
                  <button className="btn danger" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/suspend`, { method: "POST", body: JSON.stringify({ reason: "Suspended by owner" }) }); await loadTab("users"); })}>Suspend Account</button>
                )}
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/users/${selectedUser.id}/admin-role`, { method: "POST", body: JSON.stringify({ isAdmin: !selectedUser.isAdmin }) }); await loadTab("users"); })}>Toggle Admin Role</button>
                {!selectedUser.isAdmin && selectedUser.id !== user.id && (
                  <button className="btn danger" type="button" onClick={() => { setDeleteConfirmOpen(true); setDeleteConfirmation(""); setUserActionError(""); setUserActionNotice(""); }}>Delete account</button>
                )}
              </div>
              {deleteConfirmOpen && !selectedUser.isAdmin && selectedUser.id !== user.id && (
                <form
                  className="card danger-zone"
                  style={{ marginTop: 12 }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setUserActionError("");
                    setUserActionNotice("");
                    if (deleteConfirmation !== "DELETE") {
                      setUserActionError("Type DELETE to confirm permanent account deletion");
                      return;
                    }
                    setDeletingUser(true);
                    try {
                      await api(`/api/admin/users/${selectedUser.id}`, { method: "DELETE" });
                      const deletedName = selectedUser.name;
                      setSelectedUser(null);
                      setDeleteConfirmOpen(false);
                      setDeleteConfirmation("");
                      setUserActionNotice(`${deletedName}'s account was permanently deleted.`);
                      await loadTab("users");
                    } catch (err) {
                      setUserActionError(err instanceof Error ? err.message : "Could not delete account");
                    } finally {
                      setDeletingUser(false);
                    }
                  }}
                >
                  <h3>Permanently delete this account?</h3>
                  <p>This permanently deletes {selectedUser.name} ({selectedUser.email}) and related jobs, messages, Dating, and Marketplace records. This cannot be undone.</p>
                  {userActionError && <div className="error">{userActionError}</div>}
                  <label className="field">Type DELETE to confirm<input value={deleteConfirmation} onChange={(e) => setDeleteConfirmation(e.target.value)} autoComplete="off" required /></label>
                  <div className="row">
                    <button className="btn danger" type="submit" disabled={deletingUser}>{deletingUser ? "Deleting…" : "Permanently delete account"}</button>
                    <button className="btn secondary" type="button" disabled={deletingUser} onClick={() => { setDeleteConfirmOpen(false); setDeleteConfirmation(""); }}>Cancel</button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "bookings" && (
        <div className="card">
          <h2>All Jobs, Bookings, Payments & Messages</h2>
          <form className="filters" onSubmit={(e) => { e.preventDefault(); void loadTab("bookings"); }}>
            <input placeholder="Search hirer, helper, or title" value={bookingQuery.q} onChange={(e) => setBookingQuery({ ...bookingQuery, q: e.target.value })} />
            <select value={bookingQuery.status} onChange={(e) => setBookingQuery({ ...bookingQuery, status: e.target.value })}>
              <option value="">All statuses</option>
              {["pending_acceptance", "hired", "in_progress", "awaiting_signoff", "disputed", "completed", "cancelled", "no_show"].map((status) => (
                <option key={status} value={status}>{status.replaceAll("_", " ")}</option>
              ))}
            </select>
            <button className="btn" type="submit">Filter</button>
          </form>
          {bookings.map((item) => (
            <button key={item.id} className="card" style={{ width: "100%", textAlign: "left", marginTop: 8 }} onClick={() => void runAdminAction(async () => {
              const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${item.id}`);
              setBooking(data.booking);
            })}>
              <strong>{item.title}</strong>
              <div className="muted">{item.hirerName} → {item.helperName} · {item.status.replaceAll("_", " ")} · {formatMoney(item.amount, item.currency)} · {paymentStatusLabel(item.paymentStatus)}</div>
            </button>
          ))}
          {booking && (
            <div className="card" style={{ marginTop: 12 }}>
              <h3>{booking.title}</h3>
              <p>{booking.hirer.name} ({booking.hirer.email}) → {booking.helper?.name || "No helper"}</p>
              <p>{booking.description}</p>
              <p>Status {booking.status.replaceAll("_", " ")} · {paymentStatusLabel(booking.payment?.status || "")} · {formatMoney(booking.amount, booking.currency)}</p>
              {booking.checkInPin && <p>Arrival PIN {booking.checkInPin}{booking.checkedInAt ? ` · checked in ${new Date(booking.checkedInAt).toLocaleString()}` : ""}</p>}
              {booking.completionNote && <p>Helper note: {booking.completionNote}</p>}
              {booking.photos.length > 0 && (
                <div className="gallery">
                  {booking.photos.map((photo) => (
                    <AuthImage
                      key={photo.id}
                      src={photo.url}
                      alt={photo.kind === "dispute" ? "Dispute Evidence" : "Completion Proof"}
                      onClick={(src) => setLightbox({ src, alt: photo.kind === "dispute" ? "Dispute Evidence" : "Completion Proof" })}
                    />
                  ))}
                </div>
              )}
              {booking.dispute && <p className="notice">Dispute {booking.dispute.status}: {booking.dispute.reason.replaceAll("_", " ")}. {booking.dispute.details}</p>}
              <h3>Offers</h3>
              {(booking.offers || []).length === 0 && <p className="muted">No offers yet.</p>}
              {(booking.offers || []).map((offer) => (
                <div key={offer.id} className="spread" style={{ marginBottom: 8 }}>
                  <span>{offer.helperName}: {offer.message} · {offer.status}</span>
                  <button className="btn danger" type="button" onClick={() => setPendingDelete({
                    title: "Permanently delete this offer?",
                    warning: `This permanently deletes ${offer.helperName}'s offer on ${booking.title}.`,
                    run: async () => {
                      await api(`/api/admin/offers/${offer.id}`, { method: "DELETE" });
                      const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}`);
                      setBooking(data.booking);
                      setActionNotice("Offer permanently deleted.");
                    },
                  })}>Delete offer</button>
                </div>
              ))}
              <h3>Messages</h3>
              {booking.messages.length === 0 && <p className="muted">No messages yet.</p>}
              {booking.messages.map((message) => (
                <div key={message.id} className="spread" style={{ marginBottom: 8 }}>
                  <p><strong>{message.sender.name}:</strong> {message.body}</p>
                  <button className="btn danger" type="button" onClick={() => setPendingDelete({
                    title: "Permanently delete this message?",
                    warning: `This permanently deletes ${message.sender.name}'s message on ${booking.title}.`,
                    run: async () => {
                      await api(`/api/admin/messages/${message.id}`, { method: "DELETE" });
                      const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}`);
                      setBooking(data.booking);
                      setActionNotice("Message permanently deleted.");
                    },
                  })}>Delete message</button>
                </div>
              ))}
              <div className="row">
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}/freeze`, { method: "POST" }); setBooking(data.booking); await loadTab("bookings"); })}>Freeze Payment</button>
                <button className="btn" onClick={() => void runAdminAction(async () => { const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}/release`, { method: "POST" }); setBooking(data.booking); await loadTab("bookings"); })}>Force-Release Payment to Helper</button>
                <button className="btn danger" onClick={() => void runAdminAction(async () => { const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}/refund`, { method: "POST" }); setBooking(data.booking); await loadTab("bookings"); })}>Full Refund</button>
                <input placeholder="Partial refund amount" value={partial} onChange={(e) => setPartial(e.target.value)} />
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}/partial-refund`, { method: "POST" , body: JSON.stringify({ refundAmount: Number(partial) }) }); setBooking(data.booking); await loadTab("bookings"); })}>Partial Refund</button>
                <button className="btn danger" onClick={() => void runAdminAction(async () => { const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${booking.id}/cancel`, { method: "POST" }); setBooking(data.booking); await loadTab("bookings"); })}>Cancel Booking</button>
                <button className="btn danger" type="button" onClick={() => setPendingDelete({
                  title: "Permanently delete this job?",
                  warning: `This permanently deletes ${booking.title} and its offers, messages, reviews, photos, payment, and dispute records.`,
                  run: async () => {
                    await api(`/api/admin/jobs/${booking.id}`, { method: "DELETE" });
                    setBooking(null);
                    setActionNotice(`${booking.title} was permanently deleted.`);
                    await loadTab("bookings");
                  },
                })}>Delete job</button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "photos" && (
        <div className="card">
          <h2>Photos</h2>
          <p className="muted">Completion proof and dispute photos stay in this gallery for the 180-day payment and dispute window, or longer while a legal hold is active. Removing a photo hides it from users and keeps the file until it can be purged.</p>
          <form className="filters" onSubmit={(e) => { e.preventDefault(); void loadTab("photos"); }}>
            <input placeholder="Search uploader or booking" value={photoQuery.q} onChange={(e) => setPhotoQuery({ ...photoQuery, q: e.target.value })} />
            <select value={photoQuery.filter} onChange={(e) => setPhotoQuery({ ...photoQuery, filter: e.target.value })}>
              <option value="">All</option>
              <option value="completion">Completion Proof</option>
              <option value="dispute">Dispute Evidence</option>
              <option value="legal_hold">Legal Hold</option>
              <option value="past_retention">Past Retention</option>
            </select>
            <button className="btn" type="submit">Filter</button>
            <button className="btn danger" type="button" onClick={() => void runAdminAction(async () => {
              const data = await api<{ purged: number; skippedLegalHold: number; skippedUnexpired: number }>("/api/admin/photos/purge-expired", { method: "POST" });
              setPurgeMessage(`Purged ${data.purged} expired photo${data.purged === 1 ? "" : "s"}. Skipped ${data.skippedLegalHold} on legal hold and ${data.skippedUnexpired} still inside retention.`);
              await loadTab("photos");
            })}>Purge Expired Photos</button>
          </form>
          {purgeMessage && <p className="notice">{purgeMessage}</p>}
          {photos.length === 0 && <p className="muted">No uploaded photos yet.</p>}
          <div className="photo-grid">
            {photos.map((photo) => (
              <div key={photo.id} className="card photo-card">
                <AuthImage src={photo.url} alt={photo.kindLabel} onClick={(src) => setLightbox({ src, alt: photo.kindLabel })} />
                <strong>{photo.kindLabel}</strong>
                {photo.legalHold && <span className="badge warn">Legal Hold</span>}
                {photo.hiddenFromUsers && <span className="badge">Hidden from users</span>}
                {photo.pastRetention && <span className="badge">Past Retention</span>}
                <div className="muted">{photo.uploadedBy.name} · {photo.job.title}</div>
                <div className="muted">{new Date(photo.createdAt).toLocaleString()} · {photo.job.status.replaceAll("_", " ")}</div>
                <div className="muted">Retained until {photo.retentionExpiresAt.slice(0, 10)}</div>
                {photo.legalHold && photo.legalHoldReason && <div className="muted">{photo.legalHoldReason}</div>}
                <input placeholder="Optional legal hold reason" value={holdReason[photo.id] || ""} onChange={(e) => setHoldReason({ ...holdReason, [photo.id]: e.target.value })} />
                <div className="row">
                  <button className="btn" onClick={() => void runAdminAction(async () => { await api(`/api/admin/photos/${photo.id}/release`, { method: "POST" }); await loadTab("photos"); })}>Approve & Release</button>
                  <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/photos/${photo.id}/freeze`, { method: "POST" }); await loadTab("photos"); })}>Freeze Payment</button>
                  <button className="btn secondary" onClick={() => void runAdminAction(async () => {
                    await api(`/api/admin/photos/${photo.id}/legal-hold`, { method: "POST", body: JSON.stringify({ legalHold: !photo.legalHold, reason: holdReason[photo.id] || undefined }) });
                    await loadTab("photos");
                  })}>{photo.legalHold ? "Release Legal Hold" : "Enable Legal Hold"}</button>
                  <button className="btn danger" disabled={photo.hiddenFromUsers} onClick={() => void runAdminAction(async () => { await api(`/api/admin/photos/${photo.id}`, { method: "DELETE" }); await loadTab("photos"); })}>{photo.hiddenFromUsers ? "Hidden from users" : "Hide from users"}</button>
                  <button className="btn danger" type="button" onClick={() => setPendingDelete({
                    title: "Permanently delete this photo?",
                    warning: `This permanently deletes the ${photo.kindLabel.toLowerCase()} uploaded by ${photo.uploadedBy.name} for ${photo.job.title}.`,
                    run: async () => {
                      await api(`/api/admin/photos/${photo.id}/permanent`, { method: "DELETE" });
                      setActionNotice("Photo permanently deleted.");
                      await loadTab("photos");
                    },
                  })}>Permanently delete photo</button>
                  <button className="btn secondary" onClick={() => void runAdminAction(async () => {
                    const data = await api<{ booking: BookingDetail }>(`/api/admin/bookings/${photo.jobId}`);
                    setBooking(data.booking);
                    setTab("bookings");
                  })}>Open booking</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "helpers" && <AdminHelpersPanel initialMessage={quickCommand} />}

      {tab === "escalations" && (
        <div className="card" id="escalations">
          <h2>Owner Escalations</h2>
          <p className="muted">Bunny Desk tickets that need owner review. {escalationCounts.openCount} open · {escalationCounts.urgentCount} urgent.</p>
          {escalations.length === 0 && <p className="muted">No escalations yet.</p>}
          {escalations.map((item) => (
            <div key={item.id} className="card" style={{ marginTop: 12 }}>
              <div className="spread">
                <strong>{item.subject}</strong>
                <span className={`badge ops-priority-${item.priority}`}>{item.priority}</span>
              </div>
              <p className="muted">Ticket #{item.id} · {item.category} · {item.status}{item.needsOwner ? " · needs owner" : ""}</p>
              <p>{item.summary}</p>
              <p className="muted">
                {item.contactName || "No name"} · {item.contactEmail || "No email"}
                {item.userId ? ` · User ${item.userId}` : " · Signed out"}
                {item.ownerNotifiedAt ? ` · Owner emailed ${new Date(item.ownerNotifiedAt).toLocaleString()}` : ""}
              </p>
              <button className="btn secondary" type="button" onClick={() => setOpenTranscript({ ...openTranscript, [item.id]: !openTranscript[item.id] })}>
                {openTranscript[item.id] ? "Hide transcript" : "Show transcript"}
              </button>
              {openTranscript[item.id] ? (
                <div className="stack" style={{ marginTop: 8 }}>
                  {item.transcript.map((turn, index) => (
                    <p key={`${item.id}-${index}`}><strong>{turn.role === "assistant" ? "Bunny Desk" : turn.role === "owner" ? "Owner" : "Visitor"}:</strong> {turn.text}</p>
                  ))}
                </div>
              ) : null}
              <div className="stack royal-escalation-reply" style={{ marginTop: 8 }}>
                <label className="field">
                  Reply to {item.contactEmail || "this ticket"}
                  <textarea
                    value={escalationReply[item.id] || ""}
                    onChange={(e) => setEscalationReply({ ...escalationReply, [item.id]: e.target.value })}
                    placeholder="Write a direct owner reply"
                    rows={3}
                  />
                </label>
                <div className="row">
                  <button className="btn" type="button" onClick={() => void runAdminAction(async () => {
                    const message = (escalationReply[item.id] || "").trim();
                    if (!message) throw new Error("Enter a reply before sending");
                    await api(`/api/admin/escalations/${item.id}/reply`, { method: "POST", body: JSON.stringify({ message }) });
                    setEscalationReply({ ...escalationReply, [item.id]: "" });
                    setActionNotice("Reply sent to the ticket contact.");
                    await loadTab("escalations");
                  })}>Send Reply</button>
                  <button className="btn secondary" type="button" onClick={() => void runAdminAction(async () => {
                    const message = (escalationReply[item.id] || "").trim();
                    if (!message) throw new Error("Enter a reply before resolving");
                    await api(`/api/admin/escalations/${item.id}/reply`, { method: "POST", body: JSON.stringify({ message, status: "resolved" }) });
                    setEscalationReply({ ...escalationReply, [item.id]: "" });
                    setActionNotice("Reply sent and ticket resolved.");
                    await loadTab("escalations");
                  })}>Reply & Resolve</button>
                </div>
              </div>
              {item.status !== "resolved" ? (
                <div className="stack" style={{ marginTop: 8 }}>
                  <input
                    placeholder="Resolution note"
                    value={escalationNote[item.id] || item.resolutionNote || ""}
                    onChange={(e) => setEscalationNote({ ...escalationNote, [item.id]: e.target.value })}
                  />
                  <div className="row">
                    {item.status !== "in_review" ? (
                      <button className="btn secondary" type="button" onClick={() => void runAdminAction(async () => {
                        await api(`/api/admin/escalations/${item.id}`, { method: "PATCH", body: JSON.stringify({ status: "in_review", resolutionNote: escalationNote[item.id] || item.resolutionNote || "" }) });
                        await loadTab("escalations");
                      })}>Mark In Review</button>
                    ) : null}
                    <button className="btn" type="button" onClick={() => void runAdminAction(async () => {
                      await api(`/api/admin/escalations/${item.id}`, { method: "PATCH", body: JSON.stringify({ status: "resolved", resolutionNote: escalationNote[item.id] || item.resolutionNote || "" }) });
                      await loadTab("escalations");
                    })}>Resolve</button>
                  </div>
                </div>
              ) : (
                <p className="muted">Resolved{item.resolutionNote ? ` · ${item.resolutionNote}` : ""}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "disputes" && (
        <div className="card">
          <h2>Disputes Queue</h2>
          <p>Review both sides’ photos and chat, then release payment, issue a partial refund, or refund the hirer in full.</p>
          {disputes.length === 0 && <p className="muted">No disputes yet.</p>}
          {disputes.map((dispute) => (
            <div key={dispute.id} className="card" style={{ marginTop: 12 }}>
              <div className="spread">
                <strong>{dispute.jobTitle}</strong>
                <span className="badge">{dispute.status}</span>
              </div>
              <p>{dispute.hirerName} vs {dispute.helperName}</p>
              <p>{dispute.reason.replaceAll("_", " ")} · {formatMoney(dispute.paymentAmount, dispute.currency)}</p>
              <p>{dispute.details}</p>
              {dispute.completionNote && <p className="muted">Helper note: {dispute.completionNote}</p>}
              {dispute.completionPhotos.length > 0 && (
                <div className="gallery">{dispute.completionPhotos.map((photo) => <AuthImage key={photo.id} src={photo.url} alt="Completion Proof" onClick={(src) => setLightbox({ src, alt: "Completion Proof" })} />)}</div>
              )}
              {dispute.photos.length > 0 && (
                <div className="gallery">{dispute.photos.map((photo) => <AuthImage key={photo.id} src={photo.url} alt="Dispute Evidence" onClick={(src) => setLightbox({ src, alt: "Dispute Evidence" })} />)}</div>
              )}
              {(dispute.messages || []).map((message) => (
                <p key={message.id}><strong>{message.sender.name}:</strong> {message.body}</p>
              ))}
              {dispute.status === "open" ? (
                <div className="stack">
                  <input placeholder="Resolution note" value={resolutionNote[dispute.id] || ""} onChange={(e) => setResolutionNote({ ...resolutionNote, [dispute.id]: e.target.value })} />
                  <div className="row">
                    <button className="btn" onClick={() => void runAdminAction(async () => { await api(`/api/admin/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "release", resolutionNote: resolutionNote[dispute.id] }) }); await loadTab("disputes"); })}>Release to Helper</button>
                    <input placeholder="Partial refund amount" value={disputePartial[dispute.id] || ""} onChange={(e) => setDisputePartial({ ...disputePartial, [dispute.id]: e.target.value })} />
                    <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "partial_refund", refundAmount: Number(disputePartial[dispute.id]), resolutionNote: resolutionNote[dispute.id] }) }); await loadTab("disputes"); })}>Partial Refund</button>
                    <button className="btn danger" onClick={() => void runAdminAction(async () => { await api(`/api/admin/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "full_refund", resolutionNote: resolutionNote[dispute.id] }) }); await loadTab("disputes"); })}>Full Refund to Hirer</button>
                  </div>
                </div>
              ) : (
                <p className="muted">Resolved: {dispute.resolution.replaceAll("_", " ")}{dispute.resolutionNote ? ` · ${dispute.resolutionNote}` : ""}</p>
              )}
              <button className="btn danger" type="button" onClick={() => setPendingDelete({
                title: "Permanently delete this dispute?",
                warning: `This permanently deletes the dispute on ${dispute.jobTitle}.`,
                run: async () => {
                  await api(`/api/admin/disputes/${dispute.id}`, { method: "DELETE" });
                  setActionNotice("Dispute permanently deleted.");
                  await loadTab("disputes");
                },
              })}>Delete dispute</button>
            </div>
          ))}
        </div>
      )}

      {tab === "disputes" && (
        <div className="card">
          <h2>Marketplace Protected Payment Disputes</h2>
          <p>Release payout to the seller, issue a partial refund, or refund the buyer in full.</p>
          {marketplaceDisputes.length === 0 && <p className="muted">No Marketplace disputes yet.</p>}
          {marketplaceDisputes.map((dispute) => (
            <div key={dispute.id} className="card" style={{ marginTop: 12 }}>
              <div className="spread">
                <strong>{dispute.listingTitle}</strong>
                <span className="badge">{dispute.status}</span>
              </div>
              <p>{dispute.buyerName} vs {dispute.sellerName}</p>
              <p>{dispute.reason.replaceAll("_", " ")} · ${(dispute.paymentAmountCents / 100).toFixed(2)}</p>
              <p>{dispute.details}</p>
              {dispute.status === "open" ? (
                <div className="row">
                  <button className="btn" onClick={() => void runAdminAction(async () => { await api(`/api/admin/marketplace/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "release" }) }); await loadTab("disputes"); })}>Release to Seller</button>
                  <input placeholder="Partial refund $" value={disputePartial[dispute.id] || ""} onChange={(e) => setDisputePartial({ ...disputePartial, [dispute.id]: e.target.value })} />
                  <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/marketplace/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "partial_refund", refundAmount: Number(disputePartial[dispute.id]) }) }); await loadTab("disputes"); })}>Partial Refund</button>
                  <button className="btn danger" onClick={() => void runAdminAction(async () => { await api(`/api/admin/marketplace/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "full_refund" }) }); await loadTab("disputes"); })}>Full Refund to Buyer</button>
                </div>
              ) : (
                <p className="muted">Resolved: {dispute.resolution.replaceAll("_", " ")}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "moderation" && (
        <div className="stack">
          <div className="card">
            <h2>Moderation</h2>
            <form className="row" onSubmit={(e) => { e.preventDefault(); void loadTab("moderation"); }}>
              <input placeholder="Search custom jobs, services, or reviews" value={modQuery} onChange={(e) => setModQuery(e.target.value)} />
              <button className="btn" type="submit">Search</button>
            </form>
          </div>
          <div className="card">
            <h3>Custom Job Requests</h3>
            {requests.map((item) => (
              <div key={item.id} className="spread" style={{ marginBottom: 8 }}>
                <span>{item.title} · {item.hirerName} · {item.status}</span>
                <button className="btn danger" type="button" onClick={() => setPendingDelete({
                  title: "Permanently delete this job request?",
                  warning: `This permanently deletes ${item.title} and its related offers, messages, reviews, and photos.`,
                  run: async () => {
                    await api(`/api/admin/moderation/custom-requests/${item.id}`, { method: "DELETE" });
                    setActionNotice(`${item.title} was permanently deleted.`);
                    await loadTab("moderation");
                  },
                })}>Delete</button>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Custom Worker Services</h3>
            {services.map((item) => (
              <div key={item.id} className="spread" style={{ marginBottom: 8 }}>
                <span>{item.title} · {item.helperName}</span>
                <button className="btn danger" type="button" onClick={() => setPendingDelete({
                  title: "Permanently delete this service?",
                  warning: `This permanently deletes ${item.title} by ${item.helperName}.`,
                  run: async () => {
                    await api(`/api/admin/moderation/custom-services/${item.id}`, { method: "DELETE" });
                    setActionNotice(`${item.title} was permanently deleted.`);
                    await loadTab("moderation");
                  },
                })}>Delete</button>
              </div>
            ))}
          </div>
          <div className="card">
            <h3>Reviews</h3>
            {reviews.map((item) => (
              <div key={item.id} className="spread" style={{ marginBottom: 8 }}>
                <span>{item.rating}★ · {item.reviewerName} → {item.revieweeName} · {item.comment || item.jobTitle}</span>
                <button className="btn danger" type="button" onClick={() => setPendingDelete({
                  title: "Permanently delete this review?",
                  warning: `This permanently deletes the review from ${item.reviewerName} to ${item.revieweeName}.`,
                  run: async () => {
                    await api(`/api/admin/moderation/reviews/${item.id}`, { method: "DELETE" });
                    setActionNotice("Review permanently deleted.");
                    await loadTab("moderation");
                  },
                })}>Delete</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "dating" && (
        <AdminDatingPanel
          profiles={datingProfiles}
          reports={datingReports}
          query={datingQuery}
          reportStatus={datingReportStatus}
          onQuery={setDatingQuery}
          onReportStatus={setDatingReportStatus}
          onReload={() => loadTab("dating")}
          onError={setError}
          onLightbox={(src, alt) => setLightbox({ src, alt })}
        />
      )}

      {tab === "marketplace" && (
        <AdminMarketplacePanel
          listings={marketplaceListings}
          reports={marketplaceReports}
          query={marketplaceQuery}
          reportStatus={marketplaceReportStatus}
          onQuery={setMarketplaceQuery}
          onReportStatus={setMarketplaceReportStatus}
          onReload={() => loadTab("marketplace")}
          onError={setError}
          onLightbox={(src, alt) => setLightbox({ src, alt })}
        />
      )}

      {tab === "settings" && !ownerPayouts && <div className="card"><p className="muted">Loading live settings…</p></div>}
      {tab === "settings" && ownerPayouts && (
        <div className="stack">
          <DatingMasterSwitch enabled={settings.datingEnabled} onToggle={setDatingEnabled} />
          <div className="card royal-kill-switches">
            <h2>Platform Kill Switches</h2>
            <p className="muted">Pause writes instantly. Admins always bypass these switches so the owner cannot lock themselves out.</p>
            <AdminKillSwitch
              checked={settings.maintenanceMode}
              status={settings.maintenanceMode ? "ON" : "OFF"}
              tone={settings.maintenanceMode ? "on" : "off"}
              title={settings.maintenanceMode ? "Maintenance mode is ON" : "Maintenance mode is OFF"}
              helper="Checked = ON. When on, members see a maintenance notice and write actions pause. Admins keep full access."
              onChange={(maintenanceMode) => {
                setSettings({ ...settings, maintenanceMode });
                void runAdminAction(async () => {
                  await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ maintenanceMode }) });
                  notifyPlatformControls({ maintenanceMode });
                  setActionNotice(maintenanceMode ? "Maintenance mode is ON." : "Maintenance mode is OFF.");
                  await loadTab("settings");
                });
              }}
            />
            <AdminKillSwitch
              checked={settings.jobsEnabled}
              status={settings.jobsEnabled ? "LIVE" : "PAUSED"}
              tone={settings.jobsEnabled ? "live" : "paused"}
              title={settings.jobsEnabled ? "Jobs and bookings are live" : "Jobs and bookings are paused"}
              helper="Checked = LIVE. Uncheck to pause new job and booking creation for members."
              onChange={(jobsEnabled) => {
                setSettings({ ...settings, jobsEnabled });
                void runAdminAction(async () => {
                  await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ jobsEnabled }) });
                  notifyPlatformControls({ jobsEnabled });
                  setActionNotice(jobsEnabled ? "Jobs and bookings are live." : "Jobs and bookings are paused.");
                  await loadTab("settings");
                });
              }}
            />
            <AdminKillSwitch
              checked={settings.marketplaceEnabled}
              status={settings.marketplaceEnabled ? "LIVE" : "PAUSED"}
              tone={settings.marketplaceEnabled ? "live" : "paused"}
              title={settings.marketplaceEnabled ? "Marketplace listings are live" : "Marketplace listings are paused"}
              helper="Checked = LIVE. Uncheck to pause new Marketplace listing creation for members."
              onChange={(marketplaceEnabled) => {
                setSettings({ ...settings, marketplaceEnabled });
                void runAdminAction(async () => {
                  await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ marketplaceEnabled }) });
                  notifyPlatformControls({ marketplaceEnabled });
                  setActionNotice(marketplaceEnabled ? "Marketplace listings are live." : "Marketplace listings are paused.");
                  await loadTab("settings");
                });
              }}
            />
            <AdminKillSwitch
              checked={settings.datingActive}
              status={settings.datingActive ? "LIVE" : "PAUSED"}
              tone={settings.datingActive ? "live" : "paused"}
              title={settings.datingActive ? "Dating activity is live" : "Dating activity is paused"}
              helper="Checked = LIVE. Uncheck to pause new Dating profiles, likes/swipes, and matches. This is separate from Show/Hide Dating."
              onChange={(datingActive) => {
                setSettings({ ...settings, datingActive });
                void runAdminAction(async () => {
                  await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ datingActive }) });
                  notifyPlatformControls({ datingActive });
                  setActionNotice(datingActive ? "Dating activity is live." : "Dating activity is paused. New profiles, likes, and matches are blocked.");
                  await loadTab("settings");
                });
              }}
            />
          </div>
          <form className="card" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const next = {
              membershipPriceCents: Number(form.get("membershipPriceCents")),
              signOffWindowHours: Number(form.get("signOffWindowHours")),
              allowNewSignups: form.get("allowNewSignups") === "on",
              announcementBanner: String(form.get("announcementBanner") || ""),
              photoRetentionDays: Number(form.get("photoRetentionDays")),
              maintenanceMode: settings.maintenanceMode,
              jobsEnabled: settings.jobsEnabled,
              marketplaceEnabled: settings.marketplaceEnabled,
              datingEnabled: settings.datingEnabled,
              datingActive: settings.datingActive,
            };
            void runAdminAction(async () => {
              await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(next) });
              notifyPlatformControls({
                datingEnabled: settings.datingEnabled,
                datingActive: settings.datingActive,
                jobsEnabled: settings.jobsEnabled,
                marketplaceEnabled: settings.marketplaceEnabled,
                maintenanceMode: settings.maintenanceMode,
              });
              await loadTab("settings");
            });
          }}>
            <h2>Live Platform Settings</h2>
            <label className="field">Membership Price (USD cents)<input name="membershipPriceCents" type="number" min={1} value={settings.membershipPriceCents} onChange={(e) => setSettings({ ...settings, membershipPriceCents: Number(e.target.value) })} /></label>
            <label className="field">Sign-Off Window Hours<input name="signOffWindowHours" type="number" min={1} value={settings.signOffWindowHours} onChange={(e) => setSettings({ ...settings, signOffWindowHours: Number(e.target.value) })} /></label>
            <label className="row"><input name="allowNewSignups" type="checkbox" checked={settings.allowNewSignups} onChange={(e) => setSettings({ ...settings, allowNewSignups: e.target.checked })} /> Allow New Signups</label>
            <label className="field">Platform Announcement Banner<textarea name="announcementBanner" value={settings.announcementBanner} onChange={(e) => setSettings({ ...settings, announcementBanner: e.target.value })} /></label>
            <label className="field">Photo Retention Days<input name="photoRetentionDays" type="number" min={1} value={settings.photoRetentionDays} onChange={(e) => setSettings({ ...settings, photoRetentionDays: Number(e.target.value) })} /></label>
            <p className="muted">Default is 180 days, covering the standard card chargeback and dispute window. Photos stay longer only while a legal hold is active. Changing this value applies to new uploads.</p>
            <button className="btn" type="submit">Save settings</button>
          </form>
          <div className="card royal-owner-broadcast">
            <h2>Owner Broadcast</h2>
            <p className="muted">Email members who opted into notices. Deleted, banned, and opted-out accounts are skipped.</p>
            <label className="field">Audience
              <select value={broadcast.audience} onChange={(e) => { setBroadcast({ ...broadcast, audience: e.target.value as "all_users" | "active_members" }); setBroadcastPreview(null); setBroadcastConfirm(false); }}>
                <option value="all_users">All users</option>
                <option value="active_members">Active members</option>
              </select>
            </label>
            <label className="field">Subject<input value={broadcast.subject} onChange={(e) => setBroadcast({ ...broadcast, subject: e.target.value })} /></label>
            <label className="field">Message<textarea rows={4} value={broadcast.message} onChange={(e) => setBroadcast({ ...broadcast, message: e.target.value })} /></label>
            {broadcastPreview != null ? <p>Preview count: {broadcastPreview} recipient{broadcastPreview === 1 ? "" : "s"}.</p> : null}
            {broadcastNotice ? <div className="notice">{broadcastNotice}</div> : null}
            <div className="row">
              <button className="btn secondary" type="button" onClick={() => void runAdminAction(async () => {
                const data = await api<{ recipientCount: number }>("/api/admin/broadcast", { method: "POST", body: JSON.stringify({ ...broadcast, dryRun: true }) });
                setBroadcastPreview(data.recipientCount);
                setBroadcastConfirm(false);
                setBroadcastNotice("");
              })}>Preview Count</button>
              {!broadcastConfirm ? (
                <button className="btn" type="button" onClick={() => void runAdminAction(async () => {
                  if (!broadcast.subject.trim() || !broadcast.message.trim()) throw new Error("Enter a subject and message");
                  const data = await api<{ recipientCount: number }>("/api/admin/broadcast", { method: "POST", body: JSON.stringify({ ...broadcast, dryRun: true }) });
                  setBroadcastPreview(data.recipientCount);
                  setBroadcastConfirm(true);
                })}>Send Broadcast</button>
              ) : (
                <button className="btn" type="button" onClick={() => void runAdminAction(async () => {
                  const data = await api<{ sentCount: number; recipientCount: number }>("/api/admin/broadcast", { method: "POST", body: JSON.stringify({ ...broadcast, dryRun: false }) });
                  setBroadcastConfirm(false);
                  setBroadcastNotice(`Broadcast sent to ${data.sentCount} of ${data.recipientCount} recipients.`);
                  setActionNotice(`Broadcast sent to ${data.sentCount} recipients.`);
                })}>Confirm send to {broadcastPreview ?? 0} recipients</button>
              )}
            </div>
          </div>
          <div className="card">
            <h2>Job Categories Manager</h2>
            <form className="filters" onSubmit={(e) => {
              e.preventDefault();
              void runAdminAction(async () => {
                await api("/api/admin/categories", { method: "POST", body: JSON.stringify(newCategory) });
                setNewCategory({ name: "", group: "Home & Repairs", icon: "⭐", description: "" });
                await loadTab("settings");
              });
            }}>
              <input required placeholder="Category name" value={newCategory.name} onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })} />
              <input placeholder="Group" value={newCategory.group} onChange={(e) => setNewCategory({ ...newCategory, group: e.target.value })} />
              <input placeholder="Icon" value={newCategory.icon} onChange={(e) => setNewCategory({ ...newCategory, icon: e.target.value })} />
              <input placeholder="Description" value={newCategory.description} onChange={(e) => setNewCategory({ ...newCategory, description: e.target.value })} />
              <button className="btn" type="submit">Add category</button>
            </form>
            {categories.map((category) => (
              <div key={category.id} className="spread" style={{ marginTop: 8 }}>
                <span>{category.icon} {category.name} · {category.group} · {category.active ? "Active" : "Hidden"}</span>
                <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/categories/${category.id}`, { method: "PATCH", body: JSON.stringify({ active: !category.active }) }); await loadTab("settings"); })}>
                  {category.active ? "Hide" : "Show"}
                </button>
                <button className="btn danger" type="button" onClick={() => setPendingDelete({
                  title: "Permanently delete this category?",
                  warning: `This permanently deletes the ${category.name} category.`,
                  run: async () => {
                    await api(`/api/admin/categories/${category.id}`, { method: "DELETE" });
                    setActionNotice(`${category.name} was permanently deleted.`);
                    await loadTab("settings");
                  },
                })}>Delete</button>
              </div>
            ))}
          </div>
          <div className="card">
            <h2>Bunny Holding Balance (Treasury Vault)</h2>
            <p className="muted">Every paid membership fee credits this vault immediately. Payments never fail if no owner bank is linked. Funds stay here until you withdraw them to a primary bank account.</p>
            {ownerPayouts && (
              <>
                <div className="stat-grid">
                  <div className="stat-card"><span className="muted">Held in Vault (Available)</span><strong>{formatMoney(ownerPayouts.vault.heldInVault, "USD", "en-US")}</strong></div>
                  <div className="stat-card"><span className="muted">Total Collected</span><strong>{formatMoney(ownerPayouts.vault.totalCollected, "USD", "en-US")}</strong></div>
                  <div className="stat-card"><span className="muted">Total Withdrawn to Bank</span><strong>{formatMoney(ownerPayouts.vault.totalWithdrawnToBank, "USD", "en-US")}</strong></div>
                </div>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={ownerPayouts.vault.holdPayoutsInVault}
                    disabled={ownerPayouts.vault.holdLocked}
                    onChange={async (e) => {
                      try {
                        await api("/api/admin/vault/hold", { method: "POST", body: JSON.stringify({ holdPayoutsInVault: e.target.checked }) });
                        await loadTab("settings");
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "Could not update vault hold setting");
                      }
                    }}
                  />
                  Hold Payouts in Vault
                </label>
                <p className="muted">{ownerPayouts.vault.holdLocked ? "Hold stays on until a primary bank account is connected." : ownerPayouts.vault.holdPayoutsInVault ? "Membership revenue stays in the vault until you withdraw it." : "New membership payments withdraw automatically to the primary bank."}</p>
                <div className="row">
                  <button className="btn" disabled={ownerPayouts.vault.heldInVault <= 0 || !ownerPayouts.vault.hasPrimaryBank} onClick={() => void runAdminAction(async () => {
                    try {
                      await api("/api/admin/vault/withdraw", { method: "POST", body: JSON.stringify({}) });
                      await loadTab("settings");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not withdraw the holding balance");
                    }
                  })}>Withdraw Full Holding Balance</button>
                  <input placeholder="Custom amount" value={withdrawAmount} onChange={(e) => setWithdrawAmount(e.target.value)} />
                  <button className="btn secondary" disabled={ownerPayouts.vault.heldInVault <= 0 || !ownerPayouts.vault.hasPrimaryBank || !(Number(withdrawAmount) > 0)} onClick={() => void runAdminAction(async () => {
                    try {
                      await api("/api/admin/vault/withdraw", { method: "POST", body: JSON.stringify({ amount: Number(withdrawAmount) }) });
                      setWithdrawAmount("");
                      await loadTab("settings");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not withdraw the custom amount");
                    }
                  })}>Withdraw Custom Amount</button>
                </div>
                <h3>Holding Vault Ledger</h3>
                {ownerPayouts.vault.ledger.length === 0 && <p className="muted">No vault activity yet.</p>}
                {ownerPayouts.vault.ledger.map((entry) => (
                  <p key={entry.id}>
                    {entry.type === "deposit" ? "Deposit" : "Withdrawal"} · {entry.type === "deposit" ? `${entry.userName} (${entry.userEmail})` : `${entry.bankName} •••• ${entry.last4}`} · {formatMoney(entry.amount, entry.currency, "en-US")} · {entry.receiptNumber} · <span className="muted">{new Date(entry.createdAt).toLocaleString()}</span>
                  </p>
                ))}
              </>
            )}
          </div>
          <div className="card">
            <h2>Owner Payout Bank Accounts</h2>
            <p className="muted">Link the owner bank accounts that receive Bunny membership revenue. Bunny stores only masked last 4 digits and a token, never full account or routing numbers.</p>
            {ownerPayouts && (
              <>
                <div className="stat-grid">
                  <div className="stat-card"><span className="muted">Membership revenue</span><strong>{formatMoney(ownerPayouts.payouts.totalRevenue, "USD", "en-US")}</strong></div>
                  <div className="stat-card"><span className="muted">Paid out</span><strong>{formatMoney(ownerPayouts.payouts.totalPaidOut, "USD", "en-US")}</strong></div>
                  <div className="stat-card"><span className="muted">Available balance</span><strong>{formatMoney(ownerPayouts.payouts.availableBalance, "USD", "en-US")}</strong></div>
                </div>
                <button className="btn" disabled={ownerPayouts.payouts.availableBalance <= 0 || !ownerPayouts.banks.some((bank) => bank.isPrimary)} onClick={() => void runAdminAction(async () => {
                  try {
                    await api("/api/admin/vault/withdraw", { method: "POST", body: JSON.stringify({}) });
                    await loadTab("settings");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not transfer membership revenue");
                  }
                })}>Transfer to Primary Bank</button>
                {ownerPayouts.banks.length === 0 && <p className="muted">No owner bank accounts linked yet.</p>}
                {ownerPayouts.banks.map((bank) => (
                  <div key={bank.id} className="spread" style={{ marginTop: 10 }}>
                    <span>
                      {bank.bankName} · {bank.holderName} · {bank.country} · {bank.currency} · {ownerRailLabel(bank.rail)} · {bank.accountType} · •••• {bank.last4}
                      {bank.isPrimary ? <span className="badge"> Primary</span> : null}
                    </span>
                    <div className="row">
                      {!bank.isPrimary && <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api(`/api/admin/owner-banks/${bank.id}/primary`, { method: "POST" }); await loadTab("settings"); })}>Set as Primary</button>}
                      <button className="btn danger" type="button" onClick={() => setPendingDelete({
                        title: "Permanently delete this owner bank?",
                        warning: `This permanently removes ${bank.bankName} •••• ${bank.last4}.`,
                        run: async () => {
                          await api(`/api/admin/owner-banks/${bank.id}`, { method: "DELETE" });
                          setActionNotice("Owner bank permanently deleted.");
                          await loadTab("settings");
                        },
                      })}>Delete</button>
                    </div>
                  </div>
                ))}
                {ownerPayouts.stripeEnabled && (
                  <div className="row" style={{ marginTop: 12 }}>
                    <button className="btn secondary" onClick={() => void runAdminAction(async () => {
                      const data = await api<{ url: string }>("/api/admin/owner-banks/stripe", { method: "POST" });
                      window.open(data.url, "_blank", "noopener,noreferrer");
                    })}>Open Stripe payout bank setup</button>
                    <button className="btn secondary" onClick={() => void runAdminAction(async () => { await api("/api/admin/owner-banks/stripe/refresh", { method: "POST" }); await loadTab("settings"); })}>Refresh Stripe banks</button>
                  </div>
                )}
                {ownerPayouts.demoEnabled && (
                  <form className="filters" style={{ marginTop: 12 }} onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await api("/api/admin/owner-banks", { method: "POST", body: JSON.stringify(bankForm) });
                      setBankForm({ bankName: "", holderName: "", country: "US", currency: "USD", accountType: "checking", last4: "" });
                      await loadTab("settings");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not add owner bank account");
                    }
                  }}>
                    <input required placeholder="Bank name" value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} />
                    <input required placeholder="Account holder name" value={bankForm.holderName} onChange={(e) => setBankForm({ ...bankForm, holderName: e.target.value })} />
                    <CountrySelect value={bankForm.country} onChange={(country) => setBankForm({ ...bankForm, country, currency: currencyForCountry(country) })} />
                    <input placeholder="Currency" value={bankForm.currency} onChange={(e) => setBankForm({ ...bankForm, currency: e.target.value.toUpperCase() })} />
                    <select value={bankForm.accountType} onChange={(e) => setBankForm({ ...bankForm, accountType: e.target.value })}>
                      <option value="checking">Checking</option>
                      <option value="savings">Savings</option>
                    </select>
                    <input required placeholder="Last 4 digits" maxLength={4} value={bankForm.last4} onChange={(e) => setBankForm({ ...bankForm, last4: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
                    <button className="btn" type="submit">Add Owner Bank Account</button>
                  </form>
                )}
                <h3>Owner Payout History</h3>
                {ownerPayouts.payouts.history.length === 0 && <p className="muted">No owner payouts yet.</p>}
                {ownerPayouts.payouts.history.map((payout) => (
                  <p key={payout.id}>{payout.receiptNumber} · {formatMoney(payout.amount, payout.currency, "en-US")} · {payout.bankName} •••• {payout.last4} · {payout.status} · <span className="muted">{new Date(payout.createdAt).toLocaleString()}</span></p>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="card">
          <h2>Audit Log</h2>
          {logs.map((log) => (
            <p key={log.id}><strong>{log.action}</strong> · {log.actor.name} · {log.targetType} · {log.details} · <span className="muted">{new Date(log.createdAt).toLocaleString()}</span></p>
          ))}
        </div>
      )}
      {lightbox && <PhotoLightbox src={lightbox.src} alt={lightbox.alt} onClose={() => setLightbox(null)} />}
      <AdminMetricDrawer
        open={Boolean(metricKey)}
        loading={metricLoading}
        error={metricError}
        drilldown={metricDrilldown}
        onClose={closeMetricDrawer}
      />
      {helpersOpen && tab !== "helpers" ? (
        <div className="owner-ai-slideover" role="dialog" aria-label="Owner AI Helpers">
          <button className="owner-ai-slideover-backdrop" type="button" aria-label="Close AI Helpers" onClick={() => setHelpersOpen(false)} />
          <AdminHelpersPanel compact initialMessage={quickCommand} onClose={() => setHelpersOpen(false)} />
        </div>
      ) : null}
      {!embedded ? (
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
            className={tab === item.id ? "active" : ""}
            onClick={() => {
              setTab(item.id);
              if (item.id === "helpers") setHelpersOpen(false);
              window.history.replaceState(null, "", item.id === "escalations" ? "#escalations" : item.id === "helpers" ? "#helpers" : window.location.pathname);
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      ) : null}
    </div>
  );
}
