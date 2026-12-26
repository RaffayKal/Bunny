import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { CATEGORY_GROUPS, contactInfoError, formatMoney, localeForCountry, locationLabel, type CategorySummary, type JobSummary, type OfferedServiceListing } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ContactInfoWarning } from "./ContactInfoWarning";
import { CountryPicker } from "./CountryPicker";
import { AvailabilityAlerts, useAvailabilityAlerts } from "./AvailabilityAlerts";
import { ui } from "./ui";

export function JobBoardScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const { items: alerts } = useAvailabilityAlerts();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [services, setServices] = useState<OfferedServiceListing[]>([]);
  const [counties, setCounties] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [county, setCounty] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [offerJobId, setOfferJobId] = useState("");
  const [message, setMessage] = useState("");
  const [proposedAmount, setProposedAmount] = useState("");
  const openJobs = jobs.filter((job) => job.poster.id !== user?.id);
  const helperServices = (
    <>
      <Text style={ui.h2}>Helper services</Text>
      <Text style={ui.muted}>Helpers list services for free. Open a listing to hire when you are ready to connect.</Text>
      {services.map((service) => {
        const slug = catalog.find((item) => item.name === service.category)?.slug || (service.isCustom ? "other" : "");
        return (
          <View key={service.id} style={ui.card}>
            <Text style={ui.badge}>{service.isCustom ? "Custom service" : "Offered service"}</Text>
            <Text style={ui.h2}>{service.title}</Text>
            <Text style={ui.muted}>{service.helper.name} · {locationLabel(service.helper) || "Location on request"}</Text>
            <Text>
              {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
              {service.rateType === "hourly" ? "/hr" : " flat"}
            </Text>
            {service.description ? <Text>{service.description}</Text> : null}
            <Pressable
              style={ui.btn}
              onPress={() => navigation.navigate("Helper", { id: service.helper.id, category: slug, serviceId: service.id })}
            >
              <Text style={ui.btnText}>View helper</Text>
            </Pressable>
          </View>
        );
      })}
      {services.length === 0 ? <Text style={ui.muted}>No helper services match those filters.</Text> : null}
    </>
  );

  const countySuggestions = useMemo(() => {
    const needle = county.trim().toLowerCase();
    if (!needle) return counties;
    return counties.filter((item) => item.toLowerCase().includes(needle));
  }, [counties, county]);

  const load = useCallback(async (nextCounty = county) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (nextCounty) params.set("county", nextCounty);
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    if (category) params.set("category", category);
    const data = await api<{ jobs: JobSummary[]; counties: string[]; services?: OfferedServiceListing[] }>(`/api/jobs/board?${params.toString()}`);
    setJobs(data.jobs);
    setServices(data.services || []);
    setCounties(data.counties || []);
  }, [q, county, country, city, category]);

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(data.categories || []));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  async function sendOffer(job: JobSummary) {
    if (!user) {
      navigation.navigate("Login");
      return;
    }
    const blocked = contactInfoError(message);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    setNotice("");
    try {
      await api(`/api/jobs/${job.id}/offers`, {
        method: "POST",
        body: JSON.stringify({ message, proposedAmount: Number(proposedAmount) }),
      });
      setNotice(`Offer sent for ${job.title}.`);
      setOfferJobId("");
      setMessage("");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
      else setError(err instanceof Error ? err.message : "Could not send offer");
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFF5F8" }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={ui.title}>Job Board</Text>
      <Text style={ui.muted}>Browse open jobs and helper services. Filter by any county, country, city, or category.</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {notice ? <Text style={ui.muted}>{notice}</Text> : null}
      {user ? <AvailabilityAlerts items={alerts} membershipActive={user.membershipActive} navigation={navigation} /> : null}
      <TextInput style={ui.input} placeholder="Search any county" value={county} onChangeText={setCounty} />
      <CountryPicker value={country} onChange={setCountry} allowEmpty />
      <TextInput style={ui.input} placeholder="City" value={city} onChangeText={setCity} />
      <Text style={ui.muted}>Category</Text>
      <View style={ui.row}>
        <Pressable style={!category ? ui.btn : ui.btnSecondary} onPress={() => setCategory("")}>
          <Text style={!category ? ui.btnText : ui.btnSecondaryText}>All</Text>
        </Pressable>
        {CATEGORY_GROUPS.map((group) => (
          <Pressable key={group} style={category === group ? ui.btn : ui.btnSecondary} onPress={() => setCategory(group)}>
            <Text style={category === group ? ui.btnText : ui.btnSecondaryText}>{group}</Text>
          </Pressable>
        ))}
        {catalog.map((item) => (
          <Pressable key={item.slug} style={category === item.name ? ui.btn : ui.btnSecondary} onPress={() => setCategory(item.name)}>
            <Text style={category === item.name ? ui.btnText : ui.btnSecondaryText}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput style={ui.input} placeholder="Search jobs or services" value={q} onChangeText={setQ} />
      <Pressable style={ui.btnSecondary} onPress={() => void load().catch((err) => setError(err.message))}>
        <Text style={ui.btnSecondaryText}>Filter jobs</Text>
      </Pressable>
      <View style={ui.row}>
        <Pressable
          style={!county ? ui.btn : ui.btnSecondary}
          onPress={() => {
            setCounty("");
            void load("").catch((err) => setError(err.message));
          }}
        >
          <Text style={!county ? ui.btnText : ui.btnSecondaryText}>All counties</Text>
        </Pressable>
        {countySuggestions.map((item) => (
          <Pressable
            key={item}
            style={county === item ? ui.btn : ui.btnSecondary}
            onPress={() => {
              setCounty(item);
              void load(item).catch((err) => setError(err.message));
            }}
          >
            <Text style={county === item ? ui.btnText : ui.btnSecondaryText}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {openJobs.length === 0 ? helperServices : null}

      <Text style={ui.h2}>Open jobs</Text>
      {openJobs.map((job) => (
        <View key={job.id} style={ui.card}>
          <Text style={ui.badge}>{job.categoryGroup || job.category}</Text>
          <Text style={ui.h2}>{job.title}</Text>
          <Text style={ui.muted}>{locationLabel(job)}</Text>
          <Text>{job.description}</Text>
          <Text>
            {formatMoney(job.budgetAmount, job.currency, localeForCountry(job.country))}
            {job.budgetType === "hourly" ? "/hr" : " flat"}
          </Text>
          <Text style={ui.muted}>
            {job.preferredDate || "Flexible date"}
            {job.preferredTime ? ` · ${job.preferredTime}` : ""}
            {` · ${job.poster.name}`}
          </Text>
          <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("CustomRequestDetail", { id: job.id })}>
            <Text style={ui.btnSecondaryText}>View job</Text>
          </Pressable>
          {user && !user.membershipActive ? (
            <Pressable
              style={ui.btn}
              onPress={() => {
                setError("");
                setNotice("");
                void api(`/api/jobs/${job.id}/available`, { method: "POST" })
                  .then(() => setNotice(`The hirer was notified that you are available for ${job.title}.`))
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not notify the hirer"));
              }}
            >
              <Text style={ui.btnText}>I'm available</Text>
            </Pressable>
          ) : (
            <Pressable
              style={ui.btn}
              onPress={() => {
                setOfferJobId(job.id);
                setProposedAmount(String(job.budgetAmount));
                setMessage("");
                setNotice("");
              }}
            >
              <Text style={ui.btnText}>Offer to Help</Text>
            </Pressable>
          )}
          {offerJobId === job.id ? (
            <>
              <TextInput style={ui.input} placeholder="Short note" value={message} onChangeText={setMessage} multiline />
              <ContactInfoWarning values={[message]} />
              <TextInput style={ui.input} placeholder="Proposed rate" keyboardType="numeric" value={proposedAmount} onChangeText={setProposedAmount} />
              <Pressable style={ui.btn} onPress={() => void sendOffer(job)}>
                <Text style={ui.btnText}>Send offer</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ))}
      {openJobs.length === 0 ? (
        <Text style={ui.muted}>
          {services.length > 0
            ? "No open jobs match those filters. Helper services are listed above."
            : "No open jobs match those county or location filters."}
        </Text>
      ) : (
        helperServices
      )}
    </ScrollView>
  );
}
