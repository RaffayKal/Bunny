import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import {
  CURRENCIES,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  CUSTOM_SERVICE_GROUPS,
  MARKETPLACE_POLICY_NOTE,
  NO_MINIMUM_HOURS_NOTE,
  categoryByName,
  contactInfoError,
  currencyForCountry,
  prohibitedServicesError,
  type CategorySummary,
  type JobSummary,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useMembershipPrice } from "../lib/membershipPrice";
import { ContactInfoWarning } from "./ContactInfoWarning";
import { ProhibitedServicesWarning } from "./ProhibitedServicesWarning";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

export function PostCustomRequestScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user, loading } = useAuth();
  const { priceLabel } = useMembershipPrice();
  const id = route.params?.id as string | undefined;
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(CUSTOM_CATEGORY_NAME);
  const [categoryGroup, setCategoryGroup] = useState(CUSTOM_SERVICE_DEFAULT_GROUP);
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [country, setCountry] = useState(user?.country || "US");
  const [city, setCity] = useState(user?.city || "");
  const [county, setCounty] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [postalCode, setPostalCode] = useState(user?.postalCode || "");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("");
  const [budgetType, setBudgetType] = useState<"flat" | "hourly">("flat");
  const [budgetAmount, setBudgetAmount] = useState("40");
  const [currency, setCurrency] = useState(user?.currency || "USD");
  const [hours, setHours] = useState("");

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(data.categories || []));
  }, []);

  useEffect(() => {
    if (id) return;
    if (route.params?.draftTitle) setTitle(String(route.params.draftTitle));
    if (route.params?.draftDescription) setDescription(String(route.params.draftDescription));
    if (route.params?.draftPrice) setBudgetAmount(String(route.params.draftPrice));
    if (route.params?.draftCategoryGroup) setCategoryGroup(String(route.params.draftCategoryGroup));
  }, [id, route.params]);

  useEffect(() => {
    if (id || loading || !user) return;
    setCountry((current) => current || user.country || "US");
    setCity((current) => current || user.city || "");
    setPostalCode((current) => current || user.postalCode || "");
    setCurrency((current) => current || user.currency || "USD");
  }, [id, loading, user]);

  useEffect(() => {
    if (!id) return;
    api<{ request: JobSummary }>(`/api/custom-requests/${id}`)
      .then((data) => {
        setTitle(data.request.title);
        setDescription(data.request.description);
        setCategory(data.request.category || CUSTOM_CATEGORY_NAME);
        setCategoryGroup(data.request.categoryGroup || CUSTOM_SERVICE_DEFAULT_GROUP);
        setCountry(data.request.country);
        setCity(data.request.city);
        setCounty(data.request.county || "");
        setNeighborhood(data.request.neighborhood || "");
        setPostalCode(data.request.postalCode);
        setPreferredDate(data.request.preferredDate);
        setPreferredTime(data.request.preferredTime);
        setBudgetType(data.request.budgetType);
        setBudgetAmount(String(data.request.budgetAmount));
        setCurrency(data.request.currency);
        setHours(data.request.hours ? String(data.request.hours) : "");
      })
      .catch((err) => setError(err.message));
  }, [id]);

  async function save() {
    if (!user) {
      navigation.navigate("Login");
      return;
    }
    const blocked = contactInfoError(title, description, neighborhood) || prohibitedServicesError(title, description, neighborhood);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      const payload = {
        title,
        description,
        category,
        categoryGroup,
        country,
        city,
        county,
        neighborhood,
        postalCode,
        preferredDate,
        preferredTime,
        budgetType,
        budgetAmount: Number(budgetAmount),
        currency,
        hours: Number(hours) > 0 ? Number(hours) : undefined,
      };
      const data = id
        ? await api<{ request: JobSummary }>(`/api/custom-requests/${id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await api<{ request: JobSummary }>("/api/custom-requests", { method: "POST", body: JSON.stringify(payload) });
      navigation.replace("CustomRequestDetail", { id: data.request.id });
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
      else setError(err instanceof Error ? err.message : "Could not save custom request");
    }
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>{id ? "Edit custom job" : "Post Custom Job"}</Text>
      {!user ? <Text style={ui.muted}>Sign in to post a custom job for free.</Text> : null}
      {user && !user.membershipActive ? <Text style={ui.muted}>Posting is free. An active {priceLabel} membership is required later to hire a helper.</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Text style={ui.muted}>{MARKETPLACE_POLICY_NOTE}</Text>
      <Pressable onPress={() => navigation.navigate("Guidelines")}><Text style={ui.muted}>Read Community Guidelines</Text></Pressable>
      <ContactInfoWarning values={[title, description, neighborhood]} />
      <ProhibitedServicesWarning values={[title, description, neighborhood]} />
      <TextInput style={ui.input} placeholder="Title" value={title} onChangeText={setTitle} />
      <TextInput style={ui.input} placeholder="Description" value={description} onChangeText={setDescription} multiline />
      <Text style={ui.muted}>Category</Text>
      {[CUSTOM_CATEGORY_NAME, ...catalog.filter((item) => item.name !== CUSTOM_CATEGORY_NAME).map((item) => item.name)].map((name) => (
        <Pressable
          key={name}
          style={category === name ? ui.btn : ui.btnSecondary}
          onPress={() => {
            setCategory(name);
            const match = catalog.find((item) => item.name === name) || categoryByName(name);
            if (match && match.name !== CUSTOM_CATEGORY_NAME) setCategoryGroup(match.group);
          }}
        >
          <Text style={category === name ? ui.btnText : ui.btnSecondaryText}>{name}</Text>
        </Pressable>
      ))}
      <Text style={ui.muted}>Category group</Text>
      {CUSTOM_SERVICE_GROUPS.map((group) => (
        <Pressable key={group} style={categoryGroup === group ? ui.btn : ui.btnSecondary} onPress={() => setCategoryGroup(group)}>
          <Text style={categoryGroup === group ? ui.btnText : ui.btnSecondaryText}>{group}</Text>
        </Pressable>
      ))}
      <CountryPicker
        value={country}
        onChange={(next) => {
          setCountry(next);
          setCurrency(currencyForCountry(next));
        }}
      />
      <TextInput style={ui.input} placeholder="City" value={city} onChangeText={setCity} />
      <TextInput style={ui.input} placeholder="County, e.g. Baltimore County" value={county} onChangeText={setCounty} />
      <TextInput style={ui.input} placeholder="Neighborhood" value={neighborhood} onChangeText={setNeighborhood} />
      <TextInput style={ui.input} placeholder="Postal code" value={postalCode} onChangeText={setPostalCode} />
      <TextInput style={ui.input} placeholder="Preferred date YYYY-MM-DD" value={preferredDate} onChangeText={setPreferredDate} />
      <TextInput style={ui.input} placeholder="Preferred time HH:MM" value={preferredTime} onChangeText={setPreferredTime} />
      <Pressable style={ui.btnSecondary} onPress={() => setBudgetType(budgetType === "flat" ? "hourly" : "flat")}>
        <Text style={ui.btnSecondaryText}>Budget type: {budgetType}</Text>
      </Pressable>
      <TextInput style={ui.input} placeholder="Budget amount" keyboardType="numeric" value={budgetAmount} onChangeText={setBudgetAmount} />
      <TextInput
        style={ui.input}
        placeholder="Currency"
        autoCapitalize="characters"
        value={currency}
        onChangeText={(value) => setCurrency(value.toUpperCase())}
      />
      <Text style={ui.muted}>Supported currencies include {CURRENCIES.slice(0, 8).join(", ")} and others.</Text>
      <TextInput style={ui.input} placeholder="Hours (optional)" keyboardType="numeric" value={hours} onChangeText={setHours} />
      <Text style={ui.muted}>{NO_MINIMUM_HOURS_NOTE}. A flat budget is enough; hours are optional.</Text>
      <Pressable style={ui.btn} onPress={() => void save()}>
        <Text style={ui.btnText}>{id ? "Save changes" : "Post custom job"}</Text>
      </Pressable>
    </ScrollView>
  );
}
