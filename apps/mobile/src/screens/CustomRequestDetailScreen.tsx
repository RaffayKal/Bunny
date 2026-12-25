import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { NO_MINIMUM_HOURS_NOTE, contactInfoError, formatMoney, localeForCountry, locationLabel, type JobSummary, type OfferDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ContactInfoWarning } from "./ContactInfoWarning";
import { OfferInterestBanner } from "./OfferInterestBanner";
import { ui } from "./ui";

export function CustomRequestDetailScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const [request, setRequest] = useState<JobSummary | null>(null);
  const [offers, setOffers] = useState<OfferDto[]>([]);
  const [message, setMessage] = useState("");
  const [rateNote, setRateNote] = useState("");
  const [proposedAmount, setProposedAmount] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const data = await api<{ request: JobSummary; offers: OfferDto[] }>(`/api/custom-requests/${route.params.id}`);
    setRequest(data.request);
    setOffers(data.offers);
    setProposedAmount((current) => current || String(data.request.budgetAmount));
  }, [route.params.id]);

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
      else setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  if (!request) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text>{error || "Loading…"}</Text>
      </ScrollView>
    );
  }

  const isPoster = user?.id === request.poster.id;
  const myOffer = offers.find((offer) => offer.helper.id === user?.id);

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.badge}>{request.categoryGroup || request.category}</Text>
      <Text style={ui.title}>{request.title}</Text>
      <Text>{request.description}</Text>
      <Text style={ui.muted}>{locationLabel(request)}</Text>
      <Text>
        {formatMoney(request.budgetAmount, request.currency, localeForCountry(request.country))}
        {request.budgetType === "hourly" ? "/hr" : " flat"}
      </Text>
      <Text style={ui.muted}>{NO_MINIMUM_HOURS_NOTE}{request.hours ? ` · ${request.hours} hour${request.hours === 1 ? "" : "s"}` : ""}</Text>
      <Text style={ui.muted}>Hirer {request.poster.name} · {request.status.replace("_", " ")}</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {isPoster && user ? (
        <OfferInterestBanner
          request={request}
          offers={offers}
          membershipActive={user.membershipActive}
          onJoin={() => navigation.navigate("Member")}
        />
      ) : null}
      {request.status !== "open" ? (
        <Pressable style={ui.btn} onPress={() => navigation.navigate("JobDetail", { id: request.id })}>
          <Text style={ui.btnText}>Open booking</Text>
        </Pressable>
      ) : null}
      {isPoster && request.status === "open" ? (
        <>
          <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("PostCustomRequest", { id: request.id })}>
            <Text style={ui.btnSecondaryText}>Edit request</Text>
          </Pressable>
          <Pressable
            style={ui.btnSecondary}
            onPress={() =>
              guarded(async () => {
                await api(`/api/custom-requests/${request.id}/cancel`, { method: "POST" });
                navigation.navigate("CustomRequests");
              })
            }
          >
            <Text style={ui.btnSecondaryText}>Cancel request</Text>
          </Pressable>
          <Text style={ui.h2}>Offers</Text>
          {offers.length === 0 ? <Text style={ui.muted}>No offers yet.</Text> : null}
          {offers.map((offer) => (
            <Pressable key={offer.id} style={ui.card}>
              <Text style={ui.h2}>{offer.helper.name}</Text>
              <Text>{offer.message}</Text>
              {offer.rateNote ? <Text style={ui.muted}>{offer.rateNote}</Text> : null}
              <Text>{formatMoney(offer.proposedAmount || request.budgetAmount, request.currency)}</Text>
              <Text style={ui.muted}>{offer.status}</Text>
              {offer.status === "pending" ? (
                <>
                  {user?.membershipActive ? (
                    <Pressable
                      style={ui.btn}
                      onPress={() =>
                        guarded(async () => {
                          const data = await api<{ job: JobSummary }>(
                            `/api/custom-requests/${request.id}/offers/${offer.id}/accept`,
                            { method: "POST" },
                          );
                          navigation.navigate("JobDetail", { id: data.job.id });
                        })
                      }
                    >
                      <Text style={ui.btnText}>Accept offer and hold payment</Text>
                    </Pressable>
                  ) : (
                    <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
                      <Text style={ui.btnText}>Become a Bunny Member to hire this helper</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={ui.btnSecondary}
                    onPress={() =>
                      guarded(async () => {
                        await api(`/api/custom-requests/${request.id}/offers/${offer.id}/decline`, { method: "POST" });
                      })
                    }
                  >
                    <Text style={ui.btnSecondaryText}>Decline</Text>
                  </Pressable>
                </>
              ) : null}
            </Pressable>
          ))}
        </>
      ) : null}
      {!isPoster && request.status === "open" ? (
        <>
          <Text style={ui.h2}>Send an offer</Text>
          {user && user.membershipActive && !user.offerServices ? (
            <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Settings")}>
              <Text style={ui.btnSecondaryText}>Turn on Offer Services in Account Settings</Text>
            </Pressable>
          ) : null}
          {myOffer ? <Text style={ui.muted}>Your current offer: {myOffer.status}</Text> : null}
          {user && !user.membershipActive ? (
            <>
              <Text>You can tell the hirer you are available without a membership. Messaging and custom offers require membership ($0.99 USD/month + applicable taxes).</Text>
              <Pressable
                style={ui.btn}
                onPress={() =>
                  guarded(async () => {
                    await api(`/api/custom-requests/${request.id}/available`, { method: "POST" });
                  })
                }
              >
                <Text style={ui.btnText}>I'm available for this job</Text>
              </Pressable>
              <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Member")}>
                <Text style={ui.btnSecondaryText}>See membership</Text>
              </Pressable>
            </>
          ) : (
            <>
              <TextInput style={ui.input} placeholder="Short note" value={message} onChangeText={setMessage} multiline />
              <TextInput style={ui.input} placeholder="Proposed rate" keyboardType="numeric" value={proposedAmount} onChangeText={setProposedAmount} />
              <TextInput style={ui.input} placeholder="Rate note (optional)" value={rateNote} onChangeText={setRateNote} />
              <ContactInfoWarning values={[message, rateNote]} />
              <Pressable
                style={ui.btn}
                onPress={() => {
                  if (!user) {
                    navigation.navigate("Login");
                    return;
                  }
                  const blocked = contactInfoError(message, rateNote);
                  if (blocked) {
                    setError(blocked);
                    return;
                  }
                  void guarded(async () => {
                    await api(`/api/custom-requests/${request.id}/offers`, {
                      method: "POST",
                      body: JSON.stringify({ message, proposedAmount: Number(proposedAmount), rateNote }),
                    });
                    setMessage("");
                  });
                }}
              >
                <Text style={ui.btnText}>{myOffer ? "Update offer" : "Send offer"}</Text>
              </Pressable>
            </>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}
