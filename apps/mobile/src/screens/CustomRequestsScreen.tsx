import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { formatMoney, localeForCountry, locationLabel, type CustomServiceListing, type JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountryPicker } from "./CountryPicker";
import { AvailabilityAlerts, useAvailabilityAlerts } from "./AvailabilityAlerts";
import { ui } from "./ui";

export function CustomRequestsScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const { items: alerts } = useAvailabilityAlerts();
  const [requests, setRequests] = useState<JobSummary[]>([]);
  const [mine, setMine] = useState<JobSummary[]>([]);
  const [mode, setMode] = useState<"request" | "offer">("request");
  const [helpOffers, setHelpOffers] = useState<CustomServiceListing[]>([]);
  const [offerForm, setOfferForm] = useState({ title: "", description: "", rateAmount: "30" });
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const openRequests = requests.filter((request) => request.poster.id !== user?.id);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    if (mode === "offer") {
      const offers = await api<{ offers: CustomServiceListing[] }>(`/api/custom-requests/help-offers?${params.toString()}`);
      setHelpOffers(offers.offers);
      return;
    }
    const data = await api<{ requests: JobSummary[] }>(`/api/custom-requests?${params.toString()}`);
    setRequests(data.requests);
    if (user) {
      const mineData = await api<{ requests: JobSummary[] }>("/api/custom-requests/mine");
      setMine(mineData.requests);
    } else {
      setMine([]);
    }
  }, [q, country, city, user?.id, mode]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFF5F8" }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={ui.title}>Custom Requests</Text>
      <Text style={ui.muted}>Request help or offer help. Posting is free. $0 job fees and no minimum hours.</Text>
      <View style={ui.row}>
        <Pressable style={mode === "request" ? ui.btn : ui.btnSecondary} onPress={() => setMode("request")}>
          <Text style={mode === "request" ? ui.btnText : ui.btnSecondaryText}>Request Help</Text>
        </Pressable>
        <Pressable style={mode === "offer" ? ui.btn : ui.btnSecondary} onPress={() => setMode("offer")}>
          <Text style={mode === "offer" ? ui.btnText : ui.btnSecondaryText}>Offer Help</Text>
        </Pressable>
      </View>
      {mode === "request" ? (
        <Pressable style={ui.btn} onPress={() => navigation.navigate("PostCustomRequest")}>
          <Text style={ui.btnText}>Request Help</Text>
        </Pressable>
      ) : (
        <View style={ui.card}>
          <Text style={ui.h2}>Post a help offer</Text>
          <TextInput style={ui.input} placeholder="Title" value={offerForm.title} onChangeText={(title) => setOfferForm({ ...offerForm, title })} />
          <TextInput style={ui.input} placeholder="Description" value={offerForm.description} onChangeText={(description) => setOfferForm({ ...offerForm, description })} />
          <TextInput style={ui.input} placeholder="Hourly rate" value={offerForm.rateAmount} onChangeText={(rateAmount) => setOfferForm({ ...offerForm, rateAmount })} />
          <Pressable
            style={ui.btn}
            onPress={() => {
              if (!user) {
                navigation.navigate("Login");
                return;
              }
              void api("/api/custom-requests/help-offers", {
                method: "POST",
                body: JSON.stringify({
                  title: offerForm.title,
                  description: offerForm.description,
                  rateType: "hourly",
                  rateAmount: Number(offerForm.rateAmount) || 30,
                }),
              }).then(() => load());
            }}
          >
            <Text style={ui.btnText}>Offer Help</Text>
          </Pressable>
        </View>
      )}
      {user ? <AvailabilityAlerts items={alerts.filter((item) => item.type === "offer")} membershipActive={user.membershipActive} navigation={navigation} /> : null}
      <TextInput style={ui.input} placeholder="Search custom requests" value={q} onChangeText={setQ} />
      <CountryPicker value={country} onChange={setCountry} allowEmpty />
      <TextInput style={ui.input} placeholder="City, town, or region" value={city} onChangeText={setCity} />
      <Pressable style={ui.btnSecondary} onPress={() => void load()}>
        <Text style={ui.btnSecondaryText}>Filter</Text>
      </Pressable>

      {mode === "request" && mine.length > 0 ? <Text style={ui.h2}>My custom requests</Text> : null}
      {mode === "request" && mine.map((request) => (
        <Pressable
          key={request.id}
          style={ui.card}
          onPress={() =>
            request.status === "open"
              ? navigation.navigate("CustomRequestDetail", { id: request.id })
              : navigation.navigate("JobDetail", { id: request.id })
          }
        >
          <Text style={ui.h2}>{request.title}</Text>
          <Text style={ui.muted}>{locationLabel(request)}</Text>
          <Text>
            {formatMoney(request.budgetAmount, request.currency, localeForCountry(request.country))}
            {request.budgetType === "hourly" ? "/hr" : " flat"}
          </Text>
          <Text style={ui.badge}>{request.status.replace("_", " ")}</Text>
          {request.offerCount > 0 ? <Text style={ui.badge}>{request.offerCount} {request.offerCount === 1 ? "helper available" : "helpers available"}</Text> : null}
        </Pressable>
      ))}

      {mode === "offer" ? (
        <>
          <Text style={ui.h2}>Help being offered</Text>
          {helpOffers.map((offer) => (
            <Pressable key={offer.id} style={ui.card} onPress={() => navigation.navigate("Helper", { id: offer.helper.id, category: "other" })}>
              <Text style={ui.h2}>{offer.title}</Text>
              <Text style={ui.muted}>{offer.helper.name}</Text>
              <Text>{offer.description}</Text>
            </Pressable>
          ))}
        </>
      ) : (
      <>
      <Text style={ui.h2}>Open requests</Text>
      {openRequests.map((request) => (
        <Pressable
          key={request.id}
          style={ui.card}
          onPress={() => navigation.navigate("CustomRequestDetail", { id: request.id })}
        >
          <Text style={ui.badge}>{request.categoryGroup || request.category}</Text>
          <Text style={ui.h2}>{request.title}</Text>
          <Text style={ui.muted}>{request.poster.name} · {locationLabel(request)}</Text>
          <Text>{request.description}</Text>
          <Text>
            {formatMoney(request.budgetAmount, request.currency, localeForCountry(request.country))}
            {request.budgetType === "hourly" ? "/hr" : " flat"}
          </Text>
          <Text style={ui.muted}>{request.offerCount} {request.offerCount === 1 ? "offer" : "offers"}</Text>
        </Pressable>
      ))}
      {openRequests.length === 0 ? <Text style={ui.muted}>No open custom requests match those filters.</Text> : null}
      </>
      )}
      <View />
    </ScrollView>
  );
}
