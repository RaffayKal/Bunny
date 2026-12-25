import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import {
  DISPUTE_REASONS,
  NO_MINIMUM_HOURS_NOTE,
  contactInfoError,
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
import { api, ApiError, getToken } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useMembershipPrice } from "../lib/membershipPrice";
import { ContactInfoWarning } from "./ContactInfoWarning";
import { ui } from "./ui";

const API = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";

type DisputeInfo = {
  id: string;
  reason: string;
  details: string;
  status: string;
  resolution: string;
};

async function pickPhotos() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error("Photo library permission is required");
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    quality: 0.7,
    base64: true,
  });
  if (result.canceled) return [];
  return result.assets
    .filter((asset) => asset.base64)
    .map((asset) => `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`);
}

function AuthPhoto({ photo }: { photo: JobPhotoDto }) {
  const [headers, setHeaders] = useState<Record<string, string>>({});
  useFocusEffect(
    useCallback(() => {
      void getToken().then((token) => {
        if (token) setHeaders({ Authorization: `Bearer ${token}` });
      });
    }, []),
  );
  return <Image source={{ uri: `${API}${photo.url}`, headers }} style={{ width: "100%", height: 160, borderRadius: 12 }} />;
}

export function JobDetailScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const { priceMo, priceUsdWithTax } = useMembershipPrice();
  const [job, setJob] = useState<JobSummary | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [payment, setPayment] = useState<JobPaymentDto | null>(null);
  const [photos, setPhotos] = useState<JobPhotoDto[]>([]);
  const [dispute, setDispute] = useState<DisputeInfo | null>(null);
  const [chat, setChat] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [pin, setPin] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState<(typeof DISPUTE_REASONS)[number]>("incomplete_work");
  const [details, setDetails] = useState("");

  const load = useCallback(async () => {
    const data = await api<{
      job: JobSummary;
      reviews: ReviewDto[];
      payment: JobPaymentDto | null;
      photos: JobPhotoDto[];
      dispute: DisputeInfo | null;
    }>(`/api/jobs/${route.params.id}`);
    setJob(data.job);
    setReviews(data.reviews);
    setPayment(data.payment);
    setPhotos(data.photos || []);
    setDispute(data.dispute);
    if (user?.membershipActive) {
      try {
        const chatData = await api<{ messages: MessageDto[] }>(`/api/jobs/${route.params.id}/messages`);
        setMessages(chatData.messages);
      } catch {
        setMessages([]);
      }
    }
  }, [route.params.id, user?.membershipActive]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  async function guarded(action: () => Promise<void>) {
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
      else if (err instanceof ApiError && err.code === "PAYMENT_METHOD_REQUIRED") navigation.navigate("Wallet");
      else if (err instanceof ApiError && err.code === "OFFER_SERVICES_REQUIRED") navigation.navigate("Settings");
      else setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  if (!job) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text>{error || "Loading…"}</Text>
      </ScrollView>
    );
  }

  const isPoster = user?.id === job.poster.id;
  const isHelper = user?.id === job.hiredHelper?.id;
  const preHire = !job.hiredHelper || job.status === "open" || job.status === "pending_acceptance";
  const completionPhotos = photos.filter((photo) => photo.kind === "completion");
  const disputePhotos = photos.filter((photo) => photo.kind === "dispute");

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.badge}>{job.category}</Text>
      <Text style={ui.title}>{job.title}</Text>
      <Text>{job.description}</Text>
      <Text style={ui.muted}>{locationLabel(job)} · {formatMoney(job.agreedAmount || job.budgetAmount, job.currency, localeForCountry(job.country))}</Text>
      <Text style={ui.muted}>Status: {job.status.replaceAll("_", " ")}</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {payment ? <Text>{paymentStatusLabel(payment.status)}: {formatMoney(payment.amount, payment.currency)}</Text> : null}
      <View style={ui.card}>
        <Text>Agreed job price: {formatMoney(job.agreedAmount || job.budgetAmount, job.currency, localeForCountry(job.country))}</Text>
        {job.hours ? <Text style={ui.muted}>Duration: {job.hours} hour{job.hours === 1 ? "" : "s"}</Text> : null}
        <Text>$0 Bunny service fee — covered by your {priceMo} membership</Text>
        <Text style={ui.muted}>{NO_MINIMUM_HOURS_NOTE}</Text>
      </View>

      {isHelper && job.status === "pending_acceptance" ? (
        <>
          {!user?.membershipActive ? (
            <Text>A hirer wants to hire you. Activate a {priceUsdWithTax} membership to message and accept this job.</Text>
          ) : null}
          {user?.membershipActive && !user.offerServices ? (
            <Pressable style={ui.btn} onPress={() => navigation.navigate("Settings")}>
              <Text style={ui.btnText}>Turn on Offer Services to accept</Text>
            </Pressable>
          ) : user?.membershipActive ? (
            <Pressable style={ui.btn} onPress={() => guarded(async () => { await api(`/api/jobs/${job.id}/accept`, { method: "POST" }); })}>
              <Text style={ui.btnText}>Accept booking</Text>
            </Pressable>
          ) : (
            <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
              <Text style={ui.btnText}>Activate membership to accept</Text>
            </Pressable>
          )}
          <Pressable style={ui.btnSecondary} onPress={() => guarded(async () => { await api(`/api/jobs/${job.id}/decline`, { method: "POST" }); })}>
            <Text style={ui.btnSecondaryText}>Decline</Text>
          </Pressable>
        </>
      ) : null}

      {isPoster && job.checkInPin && (job.status === "hired" || job.status === "in_progress") ? (
        <View style={ui.card}>
          <Text style={ui.h2}>Arrival check-in PIN</Text>
          <Text style={{ fontSize: 32, letterSpacing: 8, fontWeight: "700" }}>{job.checkInPin}</Text>
          <Text style={ui.muted}>Share this 4-digit PIN with the helper when they arrive.</Text>
        </View>
      ) : null}

      {isHelper && job.status === "hired" ? (
        <>
          <TextInput style={ui.input} placeholder="Enter 4-digit PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" maxLength={4} />
          <Pressable style={ui.btn} onPress={() => guarded(async () => { await api(`/api/jobs/${job.id}/check-in`, { method: "POST", body: JSON.stringify({ pin }) }); })}>
            <Text style={ui.btnText}>Check in on arrival</Text>
          </Pressable>
        </>
      ) : null}

      {job.checkedInAt ? <Text style={ui.muted}>Checked in {new Date(job.checkedInAt).toLocaleString()}</Text> : null}

      {isHelper && job.status === "in_progress" ? (
        <>
          <Text style={ui.h2}>Completion proof</Text>
          <TextInput style={ui.input} placeholder="Completion note" value={note} onChangeText={setNote} />
          <Pressable
            style={ui.btn}
            onPress={() =>
              guarded(async () => {
                const photos = await pickPhotos();
                await api(`/api/jobs/${job.id}/proof`, { method: "POST", body: JSON.stringify({ note, photos }) });
              })
            }
          >
            <Text style={ui.btnText}>Upload proof and request sign-off</Text>
          </Pressable>
        </>
      ) : null}

      {job.status === "awaiting_signoff" && job.signOffDeadline ? (
        <Text>Hirer sign-off window ends {new Date(job.signOffDeadline).toLocaleString()}.</Text>
      ) : null}
      {job.completionNote ? <Text>Helper note: {job.completionNote}</Text> : null}
      {completionPhotos.map((photo) => (
        <AuthPhoto key={photo.id} photo={photo} />
      ))}

      {isPoster && job.status === "awaiting_signoff" ? (
        <>
          <Pressable style={ui.btnSecondary} onPress={() => setConfirmed(!confirmed)}>
            <Text style={ui.btnSecondaryText}>
              {confirmed ? "✓ " : ""}I inspected the completed work and authorize releasing payment
            </Text>
          </Pressable>
          <Pressable
            style={ui.btn}
            onPress={() =>
              guarded(async () => {
                if (!confirmed) throw new Error("Confirm that you inspected the completed work");
                await api(`/api/jobs/${job.id}/sign-off`, { method: "POST", body: JSON.stringify({ confirmed: true }) });
              })
            }
          >
            <Text style={ui.btnText}>Approve & Release Payment</Text>
          </Pressable>
        </>
      ) : null}

      {isPoster && ["hired", "in_progress", "awaiting_signoff"].includes(job.status) ? (
        <>
          <Text style={ui.h2}>Report Issue & Freeze Payment</Text>
          {DISPUTE_REASONS.map((item) => (
            <Pressable key={item} style={ui.btnSecondary} onPress={() => setReason(item)}>
              <Text style={ui.btnSecondaryText}>{reason === item ? "✓ " : ""}{item.replaceAll("_", " ")}</Text>
            </Pressable>
          ))}
          <TextInput style={ui.input} placeholder="Issue details" value={details} onChangeText={setDetails} />
          <Pressable
            style={ui.btnSecondary}
            onPress={() =>
              guarded(async () => {
                const photos = await pickPhotos();
                await api(`/api/jobs/${job.id}/dispute`, {
                  method: "POST",
                  body: JSON.stringify({ reason, details, photos }),
                });
              })
            }
          >
            <Text style={ui.btnSecondaryText}>Report Issue & Freeze Payment</Text>
          </Pressable>
        </>
      ) : null}

      {dispute ? (
        <Text>
          Dispute {dispute.status}: {dispute.reason.replaceAll("_", " ")}. {dispute.details}
          {dispute.resolution ? ` Resolution: ${dispute.resolution.replaceAll("_", " ")}.` : " Payment is frozen pending admin review."}
        </Text>
      ) : null}
      {disputePhotos.map((photo) => (
        <AuthPhoto key={photo.id} photo={photo} />
      ))}

      {isPoster && job.status === "hired" ? (
        <Pressable style={ui.btnSecondary} onPress={() => guarded(async () => { await api(`/api/jobs/${job.id}/no-show`, { method: "POST" }); })}>
          <Text style={ui.btnSecondaryText}>Report helper no-show</Text>
        </Pressable>
      ) : null}
      {isHelper && (job.status === "hired" || job.status === "in_progress") ? (
        <Pressable style={ui.btnSecondary} onPress={() => guarded(async () => { await api(`/api/jobs/${job.id}/helper-cancel`, { method: "POST" }); })}>
          <Text style={ui.btnSecondaryText}>Cancel booking</Text>
        </Pressable>
      ) : null}
      {isPoster && (job.status === "pending_acceptance" || job.status === "hired") ? (
        <Pressable style={ui.btnSecondary} onPress={() => guarded(async () => { await api(`/api/jobs/${job.id}/cancel`, { method: "POST" }); })}>
          <Text style={ui.btnSecondaryText}>Cancel booking</Text>
        </Pressable>
      ) : null}
      {isPoster && job.status === "completed" && job.hiredHelper ? (
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Helper", { id: job.hiredHelper?.id, category: job.category })}>
          <Text style={ui.btnText}>Book Again</Text>
        </Pressable>
      ) : null}

      {user && !user.membershipActive ? (
        <>
          <Text style={ui.h2}>Messages</Text>
          <Text>Activate a {priceUsdWithTax} membership to message other users.</Text>
          <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
            <Text style={ui.btnText}>Activate membership</Text>
          </Pressable>
        </>
      ) : user ? (
        <>
          <Text style={ui.h2}>Messages</Text>
          {messages.map((message) => (
            <Text key={message.id}>{message.sender.name}: {message.body}</Text>
          ))}
          <TextInput style={ui.input} placeholder="Message" value={chat} onChangeText={setChat} />
          {preHire ? <ContactInfoWarning values={[chat]} /> : null}
          <Pressable
            style={ui.btnSecondary}
            onPress={() => {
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
            <Text style={ui.btnSecondaryText}>Send</Text>
          </Pressable>
        </>
      ) : (
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Login")}>
          <Text style={ui.btnText}>Sign in to message</Text>
        </Pressable>
      )}

      {job.status === "completed" && (isPoster || isHelper) ? (
        <>
          <Text style={ui.h2}>Leave a review</Text>
          <TextInput style={ui.input} placeholder="Comment" value={comment} onChangeText={setComment} />
          <Pressable
            style={ui.btn}
            onPress={() =>
              guarded(async () => {
                await api(`/api/jobs/${job.id}/reviews`, { method: "POST", body: JSON.stringify({ rating: 5, comment }) });
              })
            }
          >
            <Text style={ui.btnText}>Submit 5-star review</Text>
          </Pressable>
        </>
      ) : null}

      {reviews.map((review) => (
        <Text key={review.id}>{review.rating}★ {review.comment}</Text>
      ))}
    </ScrollView>
  );
}
