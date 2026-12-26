import { useCallback, useState } from "react";
import { Image, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { currencyForCountry, formatMoney, type DisputeDto, type JobPhotoDto } from "@bunny/shared";
import { api, getToken } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

const API = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";
const TABS = ["Overview", "Verifications", "Users", "Bookings", "Photos", "Disputes", "Moderation", "Settings", "Audit"] as const;

function AuthPhoto({ photo }: { photo: JobPhotoDto }) {
  const [headers, setHeaders] = useState<Record<string, string>>({});
  useFocusEffect(
    useCallback(() => {
      void getToken().then((token) => {
        if (token) setHeaders({ Authorization: `Bearer ${token}` });
      });
    }, []),
  );
  return <Image source={{ uri: `${API}${photo.url}`, headers }} style={{ width: "100%", height: 140, borderRadius: 12 }} />;
}

function AdminAuthPhoto({ url, onPress }: { url: string; onPress?: (headers: Record<string, string>) => void }) {
  const [headers, setHeaders] = useState<Record<string, string>>({});
  useFocusEffect(
    useCallback(() => {
      void getToken().then((token) => {
        if (token) setHeaders({ Authorization: `Bearer ${token}` });
      });
    }, []),
  );
  return (
    <Pressable onPress={() => onPress?.(headers)}>
      <Image source={{ uri: `${API}${url}`, headers }} style={{ width: "100%", height: 220, borderRadius: 12, marginTop: 8 }} />
    </Pressable>
  );
}

export function AdminScreen() {
  const { user } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [deleteTargetId, setDeleteTargetId] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingUser, setDeletingUser] = useState(false);
  const [userNotice, setUserNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState<null | { title: string; warning: string; run: () => Promise<void> }>(null);
  const [contentDeleteConfirmation, setContentDeleteConfirmation] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [bookings, setBookings] = useState<any[]>([]);
  const [bookingQuery, setBookingQuery] = useState("");
  const [booking, setBooking] = useState<any>(null);
  const [photos, setPhotos] = useState<any[]>([]);
  const [photoQuery, setPhotoQuery] = useState("");
  const [photoFilter, setPhotoFilter] = useState("");
  const [holdReason, setHoldReason] = useState<Record<string, string>>({});
  const [purgeMessage, setPurgeMessage] = useState("");
  const [lightbox, setLightbox] = useState<JobPhotoDto | null>(null);
  const [disputes, setDisputes] = useState<DisputeDto[]>([]);
  const [partial, setPartial] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [settings, setSettings] = useState({ membershipPriceCents: "99", signOffWindowHours: "48", allowNewSignups: true, announcementBanner: "", photoRetentionDays: "180" });
  const [categories, setCategories] = useState<any[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [logs, setLogs] = useState<any[]>([]);
  const [ownerPayouts, setOwnerPayouts] = useState<any>(null);
  const [bankForm, setBankForm] = useState({ bankName: "", holderName: "", country: "US", currency: "USD", accountType: "checking", last4: "" });
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [error, setError] = useState("");
  const [verifications, setVerifications] = useState<any[]>([]);
  const [pendingVerificationCount, setPendingVerificationCount] = useState(0);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [verificationLightbox, setVerificationLightbox] = useState<{ url: string; headers: Record<string, string> } | null>(null);

  function ownerRailLabel(rail: string) {
    if (rail === "ach") return "ACH";
    if (rail === "sort_code") return "Bacs";
    if (rail === "sepa") return "SEPA";
    if (rail === "eft") return "EFT";
    return rail || "Local bank transfer";
  }

  const load = useCallback(async () => {
    if (!user?.isAdmin) return;
    setError("");
    try {
      if (tab === "Overview") {
        const [overviewData, verificationData] = await Promise.all([
          api<any>("/api/admin/overview"),
          api<{ submissions: any[]; pendingCount: number }>("/api/admin/verifications"),
        ]);
        setOverview(overviewData);
        setVerifications(verificationData.submissions);
        setPendingVerificationCount(verificationData.pendingCount);
      }
      if (tab === "Verifications") {
        const verificationData = await api<{ submissions: any[]; pendingCount: number }>("/api/admin/verifications");
        setVerifications(verificationData.submissions);
        setPendingVerificationCount(verificationData.pendingCount);
      }
      if (tab === "Users") {
        const data = await api<{ users: any[] }>(`/api/admin/users?q=${encodeURIComponent(userQuery)}&pageSize=30`);
        setUsers(data.users);
      }
      if (tab === "Bookings") {
        const data = await api<{ bookings: any[] }>(`/api/admin/bookings?q=${encodeURIComponent(bookingQuery)}&pageSize=30`);
        setBookings(data.bookings);
      }
      if (tab === "Photos") {
        const data = await api<{ photos: any[] }>(`/api/admin/photos?q=${encodeURIComponent(photoQuery)}&filter=${encodeURIComponent(photoFilter)}&pageSize=40`);
        setPhotos(data.photos);
      }
      if (tab === "Disputes") {
        const data = await api<{ disputes: DisputeDto[] }>("/api/admin/disputes");
        setDisputes(data.disputes);
      }
      if (tab === "Moderation") {
        const [customRequests, customServices, reviewData] = await Promise.all([
          api<{ requests: any[] }>("/api/admin/moderation/custom-requests"),
          api<{ services: any[] }>("/api/admin/moderation/custom-services"),
          api<{ reviews: any[] }>("/api/admin/moderation/reviews"),
        ]);
        setRequests(customRequests.requests);
        setServices(customServices.services);
        setReviews(reviewData.reviews);
      }
      if (tab === "Settings") {
        const data = await api<{ settings: any; categories: any[]; ownerPayouts: any }>("/api/admin/settings");
        setSettings({
          membershipPriceCents: String(data.settings.membershipPriceCents),
          signOffWindowHours: String(data.settings.signOffWindowHours),
          allowNewSignups: data.settings.allowNewSignups,
          announcementBanner: data.settings.announcementBanner,
          photoRetentionDays: String(data.settings.photoRetentionDays || 180),
        });
        setCategories(data.categories);
        setOwnerPayouts(data.ownerPayouts);
      }
      if (tab === "Audit") {
        const data = await api<{ logs: any[] }>("/api/admin/audit?pageSize=50");
        setLogs(data.logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin data");
    }
  }, [user?.isAdmin, tab, userQuery, bookingQuery, photoQuery, photoFilter]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!user?.isAdmin) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text style={ui.title}>Owner Command Center</Text>
        <Text>Owner access only.</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Owner Command Center</Text>
      <View style={ui.row}>
        {TABS.map((item) => (
          <Pressable key={item} style={tab === item ? ui.btn : ui.btnSecondary} onPress={() => setTab(item)}>
            <Text style={tab === item ? ui.btnText : ui.btnSecondaryText}>
              {item}{item === "Verifications" && pendingVerificationCount ? ` (${pendingVerificationCount})` : ""}
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {actionNotice ? <Text>{actionNotice}</Text> : null}
      {pendingDelete ? (
        <View style={ui.card}>
          <Text style={ui.h2}>{pendingDelete.title}</Text>
          <Text>{pendingDelete.warning} This cannot be undone.</Text>
          <TextInput style={ui.input} placeholder="Type DELETE to confirm" value={contentDeleteConfirmation} onChangeText={setContentDeleteConfirmation} autoCapitalize="characters" autoCorrect={false} />
          <Pressable
            style={ui.btn}
            onPress={async () => {
              if (contentDeleteConfirmation !== "DELETE") {
                setError("Type DELETE to confirm permanent deletion");
                return;
              }
              setError("");
              try {
                await pendingDelete.run();
                setPendingDelete(null);
                setContentDeleteConfirmation("");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not delete this item");
              }
            }}
          >
            <Text style={ui.btnText}>Permanently delete</Text>
          </Pressable>
          <Pressable style={ui.btnSecondary} onPress={() => { setPendingDelete(null); setContentDeleteConfirmation(""); }}>
            <Text style={ui.btnSecondaryText}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}

      {tab === "Overview" && overview ? (
        <>
          <View style={ui.card}><Text>Total users: {overview.totals.totalUsers}</Text></View>
          <View style={ui.card}><Text>Active members: {overview.totals.activeMembers}</Text></View>
          <View style={ui.card}><Text>Membership revenue: {formatMoney(overview.totals.membershipRevenue, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Bookings: {overview.totals.bookings.open} open · {overview.totals.bookings.inProgress} in progress · {overview.totals.bookings.awaitingSignoff} awaiting sign-off · {overview.totals.bookings.completed} completed · {overview.totals.bookings.disputed} disputed</Text></View>
          <View style={ui.card}><Text>Protected Payment held: {formatMoney(overview.totals.escrowHeld, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Released to helpers: {formatMoney(overview.totals.releasedToHelpers, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Refunded: {formatMoney(overview.totals.refunded, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Open disputes: {overview.totals.openDisputes}</Text></View>
          <View style={ui.card}><Text>Pending verifications: {overview.totals.pendingVerifications ?? pendingVerificationCount}</Text></View>
          <View style={ui.card}><Text>Held in Vault (Available): {formatMoney(overview.totals.vault?.heldInVault || 0, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Total Collected: {formatMoney(overview.totals.vault?.totalCollected || 0, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Total Withdrawn to Bank: {formatMoney(overview.totals.vault?.totalWithdrawnToBank || 0, "USD", "en-US")}</Text></View>
          <View style={ui.card}><Text>Dating profiles: {overview.totals.dating?.totalProfiles || 0} · {overview.totals.dating?.activeProfiles || 0} active · {overview.totals.dating?.openReports || 0} open reports · {overview.totals.dating?.mutualMatches || 0} matches</Text></View>
          <View style={ui.card}><Text>Marketplace: {overview.totals.marketplace?.activeListings || 0} active · {overview.totals.marketplace?.pendingOrSoldListings || 0} pending/sold · {overview.totals.marketplace?.totalOffers || 0} offers · {overview.totals.marketplace?.openReports || 0} open reports</Text></View>
          <Text style={ui.h2}>Recent activity</Text>
          {overview.activity.map((item: any) => (
            <View key={item.id} style={ui.card}>
              <Text>{item.title}</Text>
              <Text style={ui.muted}>{item.detail}</Text>
            </View>
          ))}
        </>
      ) : null}

      {tab === "Verifications" || (tab === "Overview" && pendingVerificationCount > 0) ? (
        <>
          <Text style={ui.h2}>Pending Verifications {pendingVerificationCount ? `(${pendingVerificationCount})` : ""}</Text>
          {verifications.filter((item) => tab === "Overview" ? item.status === "pending" : true).map((item) => (
            <View key={item.id} style={ui.card}>
              <Text style={ui.h2}>{item.user.name}</Text>
              <Text>{item.user.email}</Text>
              <Text style={ui.muted}>{item.user.city}, {item.user.country} · {item.status}</Text>
              <Text style={ui.muted}>Submitted {new Date(item.createdAt).toLocaleString()}</Text>
              <AdminAuthPhoto url={item.selfieUrl} onPress={(headers) => setVerificationLightbox({ url: item.selfieUrl, headers })} />
              {(item.profilePhotos || []).map((photo: { id: string; url: string }) => (
                <AdminAuthPhoto key={photo.id} url={photo.url} onPress={(headers) => setVerificationLightbox({ url: photo.url, headers })} />
              ))}
              {item.rejectionReason ? <Text style={ui.error}>Reason: {item.rejectionReason}</Text> : null}
              {item.status === "pending" || item.status === "approved" ? (
                <TextInput style={ui.input} placeholder="Rejection reason (optional)" value={rejectReasons[item.id] || ""} onChangeText={(value) => setRejectReasons((current) => ({ ...current, [item.id]: value }))} />
              ) : null}
              {item.status === "pending" || item.status === "rejected" || item.status === "revoked" ? (
                <Pressable style={ui.btn} onPress={async () => { await api(`/api/admin/verifications/${item.id}/approve`, { method: "POST", body: JSON.stringify({}) }); await load(); }}>
                  <Text style={ui.btnText}>{item.status === "pending" ? "Approve" : "Approve instead"}</Text>
                </Pressable>
              ) : null}
              {item.status === "pending" || item.status === "approved" ? (
                <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/verifications/${item.id}/reject`, { method: "POST", body: JSON.stringify({ reason: rejectReasons[item.id] || "" }) }); await load(); }}>
                  <Text style={ui.btnSecondaryText}>{item.status === "approved" ? "Reject / Revoke" : "Reject"}</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      {tab === "Users" ? (
        <>
          <TextInput style={ui.input} placeholder="Search name, email, or city" value={userQuery} onChangeText={setUserQuery} />
          <Pressable style={ui.btn} onPress={() => void load()}><Text style={ui.btnText}>Search</Text></Pressable>
          {userNotice ? <Text>{userNotice}</Text> : null}
          {users.map((item) => (
            <View key={item.id} style={ui.card}>
              <Text style={ui.h2}>{item.name}</Text>
              <Text>{item.email} · {item.city}, {item.country}</Text>
              <Text>Membership {item.membershipStatus} · {item.reliabilityPercent}% reliable · {item.completedJobsCount} jobs</Text>
              <Text style={ui.muted}>Cancels {item.helperCancelCount} · no-shows {item.noShowCount} · payout {item.payoutAccountStatus}</Text>
              <Pressable style={ui.btn} onPress={async () => { await api(`/api/admin/users/${item.id}/membership/grant`, { method: "POST" }); await load(); }}><Text style={ui.btnText}>Grant / Extend Membership (30d)</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/users/${item.id}/membership/revoke`, { method: "POST" }); await load(); }}><Text style={ui.btnSecondaryText}>Revoke Membership</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/users/${item.id}/verified`, { method: "POST", body: JSON.stringify({ verified: !item.verifiedBadge }) }); await load(); }}><Text style={ui.btnSecondaryText}>Toggle Top Bunny / Verified Badge</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/users/${item.id}/background-checked`, { method: "POST", body: JSON.stringify({ backgroundChecked: !item.backgroundCheckedBadge }) }); await load(); }}><Text style={ui.btnSecondaryText}>Toggle Background Checked Badge</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/users/${item.id}/${item.suspended ? "unsuspend" : "suspend"}`, { method: "POST", body: JSON.stringify({ reason: "Suspended by owner" }) }); await load(); }}><Text style={ui.btnSecondaryText}>{item.suspended ? "Unsuspend Account" : "Suspend Account"}</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/users/${item.id}/admin-role`, { method: "POST", body: JSON.stringify({ isAdmin: !item.isAdmin }) }); await load(); }}><Text style={ui.btnSecondaryText}>Toggle Admin Role</Text></Pressable>
              {!item.isAdmin && item.id !== user?.id ? (
                deleteTargetId === item.id ? (
                  <View style={ui.card}>
                    <Text style={ui.h2}>Permanently delete this account?</Text>
                    <Text>This permanently deletes {item.name} ({item.email}) and related jobs, messages, Dating, and Marketplace records. This cannot be undone.</Text>
                    <TextInput style={ui.input} placeholder="Type DELETE to confirm" value={deleteConfirmation} onChangeText={setDeleteConfirmation} autoCapitalize="characters" autoCorrect={false} />
                    <Pressable
                      style={ui.btn}
                      disabled={deletingUser}
                      onPress={async () => {
                        if (deleteConfirmation !== "DELETE") {
                          setError("Type DELETE to confirm permanent account deletion");
                          return;
                        }
                        setDeletingUser(true);
                        setError("");
                        try {
                          await api(`/api/admin/users/${item.id}`, { method: "DELETE" });
                          setDeleteTargetId("");
                          setDeleteConfirmation("");
                          setUserNotice(`${item.name}'s account was permanently deleted.`);
                          await load();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not delete account");
                        } finally {
                          setDeletingUser(false);
                        }
                      }}
                    >
                      <Text style={ui.btnText}>{deletingUser ? "Deleting…" : "Permanently delete account"}</Text>
                    </Pressable>
                    <Pressable style={ui.btnSecondary} disabled={deletingUser} onPress={() => { setDeleteTargetId(""); setDeleteConfirmation(""); }}>
                      <Text style={ui.btnSecondaryText}>Cancel</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable style={ui.btnSecondary} onPress={() => { setDeleteTargetId(item.id); setDeleteConfirmation(""); setUserNotice(""); setError(""); }}>
                    <Text style={ui.btnSecondaryText}>Delete account</Text>
                  </Pressable>
                )
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      {tab === "Bookings" ? (
        <>
          <TextInput style={ui.input} placeholder="Search hirer, helper, or title" value={bookingQuery} onChangeText={setBookingQuery} />
          <Pressable style={ui.btn} onPress={() => void load()}><Text style={ui.btnText}>Search</Text></Pressable>
          {bookings.map((item) => (
            <Pressable key={item.id} style={ui.card} onPress={async () => {
              const data = await api<{ booking: any }>(`/api/admin/bookings/${item.id}`);
              setBooking(data.booking);
            }}>
              <Text style={ui.h2}>{item.title}</Text>
              <Text>{item.hirerName} → {item.helperName} · {item.status}</Text>
            </Pressable>
          ))}
          {booking ? (
            <View style={ui.card}>
              <Text style={ui.h2}>{booking.title}</Text>
              <Text>{booking.description}</Text>
              <Text>Payment {booking.payment?.status} · PIN {booking.checkInPin || "n/a"}</Text>
              {booking.checkedInAt ? <Text>Checked in {new Date(booking.checkedInAt).toLocaleString()}</Text> : null}
              {booking.photos?.map((photo: JobPhotoDto) => (
                <Pressable key={photo.id} onPress={() => setLightbox(photo)}>
                  <AuthPhoto photo={photo} />
                </Pressable>
              ))}
              {booking.messages?.map((message: any) => (
                <View key={message.id}>
                  <Text>{message.sender.name}: {message.body}</Text>
                  <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
                    title: "Permanently delete this message?",
                    warning: `This permanently deletes ${message.sender.name}'s message on ${booking.title}.`,
                    run: async () => {
                      await api(`/api/admin/messages/${message.id}`, { method: "DELETE" });
                      const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}`);
                      setBooking(data.booking);
                      setActionNotice("Message permanently deleted.");
                    },
                  })}>
                    <Text style={ui.btnSecondaryText}>Delete message</Text>
                  </Pressable>
                </View>
              ))}
              <Pressable style={ui.btnSecondary} onPress={async () => { const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}/freeze`, { method: "POST" }); setBooking(data.booking); }}><Text style={ui.btnSecondaryText}>Freeze Payment</Text></Pressable>
              <Pressable style={ui.btn} onPress={async () => { const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}/release`, { method: "POST" }); setBooking(data.booking); }}><Text style={ui.btnText}>Force-Release Payment to Helper</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}/refund`, { method: "POST" }); setBooking(data.booking); }}><Text style={ui.btnSecondaryText}>Full Refund</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { const data = await api<{ booking: any }>(`/api/admin/bookings/${booking.id}/cancel`, { method: "POST" }); setBooking(data.booking); }}><Text style={ui.btnSecondaryText}>Cancel Booking</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
                title: "Permanently delete this job?",
                warning: `This permanently deletes ${booking.title} and its offers, messages, reviews, photos, payment, and dispute records.`,
                run: async () => {
                  await api(`/api/admin/jobs/${booking.id}`, { method: "DELETE" });
                  setBooking(null);
                  setActionNotice(`${booking.title} was permanently deleted.`);
                  await load();
                },
              })}>
                <Text style={ui.btnSecondaryText}>Delete job</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}

      {tab === "Photos" ? (
        <>
          <Text style={ui.h2}>Photos</Text>
          <Text style={ui.muted}>Photos stay for the 180-day payment and dispute window, or longer while a legal hold is active. Hide keeps the file in this gallery until it can be purged.</Text>
          <TextInput style={ui.input} placeholder="Search uploader or booking" value={photoQuery} onChangeText={setPhotoQuery} />
          <Pressable style={ui.btnSecondary} onPress={() => setPhotoFilter("")}><Text style={ui.btnSecondaryText}>{photoFilter === "" ? "All ✓" : "All"}</Text></Pressable>
          <Pressable style={ui.btnSecondary} onPress={() => setPhotoFilter("completion")}><Text style={ui.btnSecondaryText}>{photoFilter === "completion" ? "Completion Proof ✓" : "Completion Proof"}</Text></Pressable>
          <Pressable style={ui.btnSecondary} onPress={() => setPhotoFilter("dispute")}><Text style={ui.btnSecondaryText}>{photoFilter === "dispute" ? "Dispute Evidence ✓" : "Dispute Evidence"}</Text></Pressable>
          <Pressable style={ui.btnSecondary} onPress={() => setPhotoFilter("legal_hold")}><Text style={ui.btnSecondaryText}>{photoFilter === "legal_hold" ? "Legal Hold ✓" : "Legal Hold"}</Text></Pressable>
          <Pressable style={ui.btnSecondary} onPress={() => setPhotoFilter("past_retention")}><Text style={ui.btnSecondaryText}>{photoFilter === "past_retention" ? "Past Retention ✓" : "Past Retention"}</Text></Pressable>
          <Pressable style={ui.btn} onPress={() => void load()}><Text style={ui.btnText}>Search</Text></Pressable>
          <Pressable style={ui.btnSecondary} onPress={async () => {
            const data = await api<{ purged: number; skippedLegalHold: number; skippedUnexpired: number }>("/api/admin/photos/purge-expired", { method: "POST" });
            setPurgeMessage(`Purged ${data.purged}. Skipped ${data.skippedLegalHold} on legal hold and ${data.skippedUnexpired} still inside retention.`);
            await load();
          }}><Text style={ui.btnSecondaryText}>Purge Expired Photos</Text></Pressable>
          {purgeMessage ? <Text style={ui.muted}>{purgeMessage}</Text> : null}
          {photos.length === 0 ? <Text style={ui.muted}>No uploaded photos yet.</Text> : null}
          {photos.map((photo) => (
            <View key={photo.id} style={ui.card}>
              <Pressable onPress={() => setLightbox(photo)}>
                <AuthPhoto photo={photo} />
              </Pressable>
              <Text style={ui.h2}>{photo.kindLabel}</Text>
              {photo.legalHold ? <Text>Legal Hold{photo.legalHoldReason ? ` · ${photo.legalHoldReason}` : ""}</Text> : null}
              {photo.hiddenFromUsers ? <Text style={ui.muted}>Hidden from users</Text> : null}
              <Text>{photo.uploadedBy?.name} · {photo.job?.title}</Text>
              <Text style={ui.muted}>{new Date(photo.createdAt).toLocaleString()}</Text>
              <Text style={ui.muted}>Retained until {String(photo.retentionExpiresAt || "").slice(0, 10)}</Text>
              <TextInput style={ui.input} placeholder="Optional legal hold reason" value={holdReason[photo.id] || ""} onChangeText={(value) => setHoldReason({ ...holdReason, [photo.id]: value })} />
              <Pressable style={ui.btn} onPress={async () => { await api(`/api/admin/photos/${photo.id}/release`, { method: "POST" }); await load(); }}><Text style={ui.btnText}>Approve & Release</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/photos/${photo.id}/freeze`, { method: "POST" }); await load(); }}><Text style={ui.btnSecondaryText}>Freeze Payment</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/photos/${photo.id}/legal-hold`, { method: "POST", body: JSON.stringify({ legalHold: !photo.legalHold, reason: holdReason[photo.id] || undefined }) }); await load(); }}><Text style={ui.btnSecondaryText}>{photo.legalHold ? "Release Legal Hold" : "Enable Legal Hold"}</Text></Pressable>
              <Pressable style={ui.btnSecondary} disabled={photo.hiddenFromUsers} onPress={async () => { await api(`/api/admin/photos/${photo.id}`, { method: "DELETE" }); await load(); }}><Text style={ui.btnSecondaryText}>{photo.hiddenFromUsers ? "Hidden from users" : "Hide from users"}</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
                title: "Permanently delete this photo?",
                warning: `This permanently deletes the photo uploaded by ${photo.uploadedBy?.name} for ${photo.job?.title}.`,
                run: async () => {
                  await api(`/api/admin/photos/${photo.id}/permanent`, { method: "DELETE" });
                  setActionNotice("Photo permanently deleted.");
                  await load();
                },
              })}>
                <Text style={ui.btnSecondaryText}>Permanently delete photo</Text>
              </Pressable>
            </View>
          ))}
        </>
      ) : null}

      {tab === "Disputes" ? disputes.map((dispute) => (
        <View key={dispute.id} style={ui.card}>
          <Text style={ui.h2}>{dispute.jobTitle}</Text>
          <Text>{dispute.hirerName} vs {dispute.helperName}</Text>
          <Text>{dispute.details}</Text>
          {dispute.completionPhotos.map((photo) => (
            <Pressable key={photo.id} onPress={() => setLightbox(photo)}><AuthPhoto photo={photo} /></Pressable>
          ))}
          {dispute.photos.map((photo) => (
            <Pressable key={photo.id} onPress={() => setLightbox(photo)}><AuthPhoto photo={photo} /></Pressable>
          ))}
          {(dispute.messages || []).map((message) => <Text key={message.id}>{message.sender.name}: {message.body}</Text>)}
          {dispute.status === "open" ? (
            <>
              <TextInput style={ui.input} placeholder="Resolution note" value={note[dispute.id] || ""} onChangeText={(value) => setNote({ ...note, [dispute.id]: value })} />
              <Pressable style={ui.btn} onPress={async () => { await api(`/api/admin/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "release", resolutionNote: note[dispute.id] }) }); await load(); }}><Text style={ui.btnText}>Release to Helper</Text></Pressable>
              <TextInput style={ui.input} placeholder="Partial refund amount" keyboardType="numeric" value={partial[dispute.id] || ""} onChangeText={(value) => setPartial({ ...partial, [dispute.id]: value })} />
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "partial_refund", refundAmount: Number(partial[dispute.id]), resolutionNote: note[dispute.id] }) }); await load(); }}><Text style={ui.btnSecondaryText}>Partial Refund</Text></Pressable>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/disputes/${dispute.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "full_refund", resolutionNote: note[dispute.id] }) }); await load(); }}><Text style={ui.btnSecondaryText}>Full Refund to Hirer</Text></Pressable>
            </>
          ) : (
            <Text style={ui.muted}>Resolved: {dispute.resolution.replaceAll("_", " ")}</Text>
          )}
          <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
            title: "Permanently delete this dispute?",
            warning: `This permanently deletes the dispute on ${dispute.jobTitle}.`,
            run: async () => {
              await api(`/api/admin/disputes/${dispute.id}`, { method: "DELETE" });
              setActionNotice("Dispute permanently deleted.");
              await load();
            },
          })}>
            <Text style={ui.btnSecondaryText}>Delete dispute</Text>
          </Pressable>
        </View>
      )) : null}

      {tab === "Moderation" ? (
        <>
          <Text style={ui.h2}>Custom Job Requests</Text>
          {requests.map((item) => (
            <View key={item.id} style={ui.card}>
              <Text>{item.title}</Text>
              <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
                title: "Permanently delete this job request?",
                warning: `This permanently deletes ${item.title} and its related offers, messages, reviews, and photos.`,
                run: async () => {
                  await api(`/api/admin/moderation/custom-requests/${item.id}`, { method: "DELETE" });
                  setActionNotice(`${item.title} was permanently deleted.`);
                  await load();
                },
              })}><Text style={ui.btnSecondaryText}>Delete</Text></Pressable>
            </View>
          ))}
          <Text style={ui.h2}>Custom Worker Services</Text>
          {services.map((item) => (
            <View key={item.id} style={ui.card}>
              <Text>{item.title} · {item.helperName}</Text>
              <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
                title: "Permanently delete this service?",
                warning: `This permanently deletes ${item.title} by ${item.helperName}.`,
                run: async () => {
                  await api(`/api/admin/moderation/custom-services/${item.id}`, { method: "DELETE" });
                  setActionNotice(`${item.title} was permanently deleted.`);
                  await load();
                },
              })}><Text style={ui.btnSecondaryText}>Delete</Text></Pressable>
            </View>
          ))}
          <Text style={ui.h2}>Reviews</Text>
          {reviews.map((item) => (
            <View key={item.id} style={ui.card}>
              <Text>{item.rating}★ {item.reviewerName} → {item.revieweeName}</Text>
              <Pressable style={ui.btnSecondary} onPress={() => setPendingDelete({
                title: "Permanently delete this review?",
                warning: `This permanently deletes the review from ${item.reviewerName} to ${item.revieweeName}.`,
                run: async () => {
                  await api(`/api/admin/moderation/reviews/${item.id}`, { method: "DELETE" });
                  setActionNotice("Review permanently deleted.");
                  await load();
                },
              })}><Text style={ui.btnSecondaryText}>Delete</Text></Pressable>
            </View>
          ))}
        </>
      ) : null}

      {tab === "Settings" && !ownerPayouts ? <Text style={ui.muted}>Loading live settings…</Text> : null}
      {tab === "Settings" && ownerPayouts ? (
        <>
          <TextInput style={ui.input} keyboardType="numeric" value={settings.membershipPriceCents} onChangeText={(value) => setSettings({ ...settings, membershipPriceCents: value })} placeholder="Membership price cents" />
          <TextInput style={ui.input} keyboardType="numeric" value={settings.signOffWindowHours} onChangeText={(value) => setSettings({ ...settings, signOffWindowHours: value })} placeholder="Sign-off window hours" />
          <Pressable style={ui.btnSecondary} onPress={() => setSettings({ ...settings, allowNewSignups: !settings.allowNewSignups })}>
            <Text style={ui.btnSecondaryText}>{settings.allowNewSignups ? "New signups allowed" : "New signups closed"}</Text>
          </Pressable>
          <TextInput style={ui.input} value={settings.announcementBanner} onChangeText={(value) => setSettings({ ...settings, announcementBanner: value })} placeholder="Announcement banner" />
          <TextInput style={ui.input} keyboardType="numeric" value={settings.photoRetentionDays} onChangeText={(value) => setSettings({ ...settings, photoRetentionDays: value })} placeholder="Photo retention days" />
          <Text style={ui.muted}>Default is 180 days. Photos stay longer only while a legal hold is active. New uploads use this value.</Text>
          <Pressable style={ui.btn} onPress={async () => {
            await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({
              membershipPriceCents: Number(settings.membershipPriceCents),
              signOffWindowHours: Number(settings.signOffWindowHours),
              allowNewSignups: settings.allowNewSignups,
              announcementBanner: settings.announcementBanner,
              photoRetentionDays: Number(settings.photoRetentionDays),
            }) });
            await load();
          }}><Text style={ui.btnText}>Save settings</Text></Pressable>
          <TextInput style={ui.input} value={newCategory} onChangeText={setNewCategory} placeholder="New category name" />
          <Pressable style={ui.btnSecondary} onPress={async () => {
            await api("/api/admin/categories", { method: "POST", body: JSON.stringify({ name: newCategory, group: "Home & Repairs" }) });
            setNewCategory("");
            await load();
          }}><Text style={ui.btnSecondaryText}>Add category</Text></Pressable>
          {categories.map((category) => (
            <View key={category.id} style={ui.card}>
              <Text>{category.icon} {category.name} · {category.active ? "Active" : "Hidden"}</Text>
              <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/categories/${category.id}`, { method: "PATCH", body: JSON.stringify({ active: !category.active }) }); await load(); }}>
                <Text style={ui.btnSecondaryText}>{category.active ? "Hide" : "Show"}</Text>
              </Pressable>
            </View>
          ))}
          <Text style={ui.h2}>Bunny Holding Balance (Treasury Vault)</Text>
          <Text style={ui.muted}>Every paid membership fee credits this vault immediately. Payments never fail if no owner bank is linked.</Text>
          {ownerPayouts?.vault ? (
            <>
              <View style={ui.card}><Text>Held in Vault (Available): {formatMoney(ownerPayouts.vault.heldInVault, "USD", "en-US")}</Text></View>
              <View style={ui.card}><Text>Total Collected: {formatMoney(ownerPayouts.vault.totalCollected, "USD", "en-US")}</Text></View>
              <View style={ui.card}><Text>Total Withdrawn to Bank: {formatMoney(ownerPayouts.vault.totalWithdrawnToBank, "USD", "en-US")}</Text></View>
              <Pressable
                style={ui.btnSecondary}
                disabled={ownerPayouts.vault.holdLocked}
                onPress={async () => {
                  try {
                    await api("/api/admin/vault/hold", { method: "POST", body: JSON.stringify({ holdPayoutsInVault: !ownerPayouts.vault.holdPayoutsInVault }) });
                    await load();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not update vault hold setting");
                  }
                }}
              >
                <Text style={ui.btnSecondaryText}>{ownerPayouts.vault.holdPayoutsInVault ? "Hold Payouts in Vault: On" : "Hold Payouts in Vault: Off"}</Text>
              </Pressable>
              <Text style={ui.muted}>{ownerPayouts.vault.holdLocked ? "Hold stays on until a primary bank account is connected." : ownerPayouts.vault.holdPayoutsInVault ? "Membership revenue stays in the vault until you withdraw it." : "New membership payments withdraw automatically to the primary bank."}</Text>
              <Pressable style={ui.btn} onPress={async () => {
                try {
                  await api("/api/admin/vault/withdraw", { method: "POST", body: JSON.stringify({}) });
                  await load();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not withdraw the holding balance");
                }
              }}><Text style={ui.btnText}>Withdraw Full Holding Balance</Text></Pressable>
              <TextInput style={ui.input} placeholder="Custom amount" keyboardType="decimal-pad" value={withdrawAmount} onChangeText={setWithdrawAmount} />
              <Pressable style={ui.btnSecondary} onPress={async () => {
                try {
                  await api("/api/admin/vault/withdraw", { method: "POST", body: JSON.stringify({ amount: Number(withdrawAmount) }) });
                  setWithdrawAmount("");
                  await load();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not withdraw the custom amount");
                }
              }}><Text style={ui.btnSecondaryText}>Withdraw Custom Amount</Text></Pressable>
              <Text style={ui.h2}>Holding Vault Ledger</Text>
              {ownerPayouts.vault.ledger.length === 0 ? <Text style={ui.muted}>No vault activity yet.</Text> : null}
              {ownerPayouts.vault.ledger.map((entry: any) => (
                <View key={entry.id} style={ui.card}>
                  <Text>{entry.type === "deposit" ? "Deposit" : "Withdrawal"} · {formatMoney(entry.amount, entry.currency, "en-US")}</Text>
                  <Text style={ui.muted}>{entry.type === "deposit" ? `${entry.userName} · ${entry.userEmail}` : `${entry.bankName} •••• ${entry.last4}`} · {entry.receiptNumber}</Text>
                  <Text style={ui.muted}>{new Date(entry.createdAt).toLocaleString()}</Text>
                </View>
              ))}
            </>
          ) : null}
          <Text style={ui.h2}>Owner Payout Bank Accounts</Text>
          <Text style={ui.muted}>Bunny stores only masked last 4 digits and a token, never full account or routing numbers.</Text>
          {ownerPayouts ? (
            <>
              <View style={ui.card}><Text>Membership revenue: {formatMoney(ownerPayouts.payouts.totalRevenue, "USD", "en-US")}</Text></View>
              <View style={ui.card}><Text>Paid out: {formatMoney(ownerPayouts.payouts.totalPaidOut, "USD", "en-US")}</Text></View>
              <View style={ui.card}><Text>Available balance: {formatMoney(ownerPayouts.payouts.availableBalance, "USD", "en-US")}</Text></View>
              <Pressable style={ui.btn} onPress={async () => {
                try {
                  await api("/api/admin/vault/withdraw", { method: "POST", body: JSON.stringify({}) });
                  await load();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not transfer membership revenue");
                }
              }}><Text style={ui.btnText}>Transfer to Primary Bank</Text></Pressable>
              {ownerPayouts.banks.map((bank: any) => (
                <View key={bank.id} style={ui.card}>
                  <Text>{bank.bankName} · {bank.holderName}</Text>
                  <Text style={ui.muted}>{bank.country} · {bank.currency} · {ownerRailLabel(bank.rail)} · {bank.accountType} · •••• {bank.last4}</Text>
                  {bank.isPrimary ? <Text style={ui.badge}>Primary</Text> : null}
                  {!bank.isPrimary ? (
                    <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/owner-banks/${bank.id}/primary`, { method: "POST" }); await load(); }}>
                      <Text style={ui.btnSecondaryText}>Set as Primary</Text>
                    </Pressable>
                  ) : null}
                  <Pressable style={ui.btnSecondary} onPress={async () => { await api(`/api/admin/owner-banks/${bank.id}`, { method: "DELETE" }); await load(); }}>
                    <Text style={ui.btnSecondaryText}>Remove</Text>
                  </Pressable>
                </View>
              ))}
              {ownerPayouts.stripeEnabled ? (
                <>
                  <Pressable style={ui.btnSecondary} onPress={async () => {
                    const data = await api<{ url: string }>("/api/admin/owner-banks/stripe", { method: "POST" });
                    await Linking.openURL(data.url);
                  }}><Text style={ui.btnSecondaryText}>Open Stripe payout bank setup</Text></Pressable>
                  <Pressable style={ui.btnSecondary} onPress={async () => { await api("/api/admin/owner-banks/stripe/refresh", { method: "POST" }); await load(); }}>
                    <Text style={ui.btnSecondaryText}>Refresh Stripe banks</Text>
                  </Pressable>
                </>
              ) : null}
              {ownerPayouts.demoEnabled ? (
                <>
                  <TextInput style={ui.input} placeholder="Bank name" value={bankForm.bankName} onChangeText={(bankName) => setBankForm({ ...bankForm, bankName })} />
                  <TextInput style={ui.input} placeholder="Account holder name" value={bankForm.holderName} onChangeText={(holderName) => setBankForm({ ...bankForm, holderName })} />
                  <CountryPicker value={bankForm.country} onChange={(country) => setBankForm({ ...bankForm, country, currency: currencyForCountry(country) })} />
                  <TextInput style={ui.input} placeholder="Currency" value={bankForm.currency} onChangeText={(currency) => setBankForm({ ...bankForm, currency: currency.toUpperCase() })} />
                  <Pressable style={ui.btnSecondary} onPress={() => setBankForm({ ...bankForm, accountType: bankForm.accountType === "checking" ? "savings" : "checking" })}>
                    <Text style={ui.btnSecondaryText}>{bankForm.accountType === "checking" ? "Checking" : "Savings"}</Text>
                  </Pressable>
                  <TextInput style={ui.input} placeholder="Last 4 digits" keyboardType="numeric" value={bankForm.last4} onChangeText={(last4) => setBankForm({ ...bankForm, last4: last4.replace(/\D/g, "").slice(0, 4) })} />
                  <Pressable style={ui.btn} onPress={async () => {
                    try {
                      await api("/api/admin/owner-banks", { method: "POST", body: JSON.stringify(bankForm) });
                      setBankForm({ bankName: "", holderName: "", country: "US", currency: "USD", accountType: "checking", last4: "" });
                      await load();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not add owner bank account");
                    }
                  }}><Text style={ui.btnText}>Add Owner Bank Account</Text></Pressable>
                </>
              ) : null}
              <Text style={ui.h2}>Owner Payout History</Text>
              {ownerPayouts.payouts.history.length === 0 ? <Text style={ui.muted}>No owner payouts yet.</Text> : null}
              {ownerPayouts.payouts.history.map((payout: any) => (
                <View key={payout.id} style={ui.card}>
                  <Text>{payout.receiptNumber} · {formatMoney(payout.amount, payout.currency, "en-US")}</Text>
                  <Text style={ui.muted}>{payout.bankName} •••• {payout.last4} · {payout.status}</Text>
                </View>
              ))}
            </>
          ) : null}
        </>
      ) : null}

      {tab === "Audit" ? logs.map((log) => (
        <View key={log.id} style={ui.card}>
          <Text>{log.action}</Text>
          <Text style={ui.muted}>{log.actor.name} · {log.details}</Text>
        </View>
      )) : null}
      <Modal visible={Boolean(lightbox)} transparent animationType="fade" onRequestClose={() => setLightbox(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(24,24,27,0.86)", justifyContent: "center", padding: 16 }} onPress={() => setLightbox(null)}>
          {lightbox ? <AuthPhoto photo={lightbox} /> : null}
          <Text style={{ color: "white", textAlign: "center", marginTop: 12 }}>Tap to close</Text>
        </Pressable>
      </Modal>
      <Modal visible={Boolean(verificationLightbox)} transparent animationType="fade" onRequestClose={() => setVerificationLightbox(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(24,24,27,0.86)", justifyContent: "center", padding: 16 }} onPress={() => setVerificationLightbox(null)}>
          {verificationLightbox ? <Image source={{ uri: `${API}${verificationLightbox.url}`, headers: verificationLightbox.headers }} style={{ width: "100%", height: 420, borderRadius: 12 }} resizeMode="contain" /> : null}
          <Text style={{ color: "white", textAlign: "center", marginTop: 12 }}>Tap to close</Text>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}
