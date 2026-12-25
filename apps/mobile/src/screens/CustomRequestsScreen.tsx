import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { formatMoney, localeForCountry, locationLabel, type JobSummary } from "@bunny/shared";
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
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const openRequests = requests.filter((request) => request.poster.id !== user?.id);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    const data = await api<{ requests: JobSummary[] }>(`/api/custom-requests?${params.toString()}`);
    setRequests(data.requests);
    if (user) {
      const mineData = await api<{ requests: JobSummary[] }>("/api/custom-requests/mine");
      setMine(mineData.requests);
    } else {
      setMine([]);
    }
  }, [q, country, city, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFF5F8" }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={ui.title}>Custom Requests</Text>
      <Text style={ui.muted}>Hirers post one-off jobs. Helpers browse and send offers.</Text>
      <Pressable style={ui.btn} onPress={() => navigation.navigate("PostCustomRequest")}>
        <Text style={ui.btnText}>Request Help</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("HelpOfferForm")}>
        <Text style={ui.btnSecondaryText}>Offer Help</Text>
      </Pressable>
      {user ? <AvailabilityAlerts items={alerts.filter((item) => item.type === "offer")} membershipActive={user.membershipActive} navigation={navigation} /> : null}
      <TextInput style={ui.input} placeholder="Search custom requests" value={q} onChangeText={setQ} />
      <CountryPicker value={country} onChange={setCountry} allowEmpty />
      <TextInput style={ui.input} placeholder="City, town, or region" value={city} onChangeText={setCity} />
      <Pressable style={ui.btnSecondary} onPress={() => void load()}>
        <Text style={ui.btnSecondaryText}>Filter</Text>
      </Pressable>

      {mine.length > 0 ? <Text style={ui.h2}>My custom requests</Text> : null}
      {mine.map((request) => (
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
      <View />
    </ScrollView>
  );
}
