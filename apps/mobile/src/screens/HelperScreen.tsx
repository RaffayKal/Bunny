import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { MARKETPLACE_POLICY_NOTE, NO_MINIMUM_HOURS_NOTE, contactInfoError, formatMoney, localeForCountry, locationLabel, prohibitedServicesError, type CategorySummary, type HelperListing } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useMembershipPrice } from "../lib/membershipPrice";
import { ContactInfoWarning } from "./ContactInfoWarning";
import { ProhibitedServicesWarning } from "./ProhibitedServicesWarning";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

export function HelperScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const { priceMo, priceMoWithTax } = useMembershipPrice();
  const [category, setCategory] = useState<CategorySummary | undefined>();
  const [helper, setHelper] = useState<HelperListing | null>(null);
  const [description, setDescription] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState(user?.city || "");
  const [postalCode, setPostalCode] = useState(user?.postalCode || "");
  const [country, setCountry] = useState(user?.country || "US");
  const [hours, setHours] = useState("");
  const [agreedAmount, setAgreedAmount] = useState("");
  const [customOffer, setCustomOffer] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [favorited, setFavorited] = useState(false);

  useEffect(() => {
    const slug = route.params.category || "";
    if (!slug) {
      setCategory(undefined);
      return;
    }
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => {
      setCategory(data.categories.find((item) => item.slug === slug || item.name === slug));
    });
  }, [route.params.category]);

  useEffect(() => {
    api<{ helper: HelperListing }>(`/api/helpers/${route.params.id}`).then((data) => {
      setHelper(data.helper);
      const service =
        data.helper.services.find((item) => item.id === route.params.serviceId) ||
        data.helper.services.find((item) => item.category === category?.name) ||
        data.helper.matchedService;
      if (service) {
        setCity((current) => current || data.helper.city);
        setPostalCode((current) => current || data.helper.postalCode);
        setAgreedAmount(String(service.rateAmount));
      }
    });
    if (user) {
      api<{ favorites: HelperListing[] }>("/api/favorites")
        .then((data) => setFavorited(data.favorites.some((item) => item.id === route.params.id)))
        .catch(() => setFavorited(false));
    }
  }, [route.params.id, route.params.serviceId, category?.name, user?.id]);

  if (!helper) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text>Loading helper…</Text>
      </ScrollView>
    );
  }

  const service =
    helper.services.find((item) => item.id === route.params.serviceId) ||
    helper.services.find((item) => item.category === category?.name) ||
    helper.matchedService;

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>{helper.name}</Text>
      <Text style={ui.muted}>{locationLabel(helper)}</Text>
      {helper.topBunny ? <Text style={ui.badge}>Top Bunny</Text> : null}
      {helper.verifiedBadge ? <Text style={ui.badge}>ID Verified (Stripe Identity)</Text> : null}
      {helper.backgroundCheckedBadge && helper.offerServices ? <Text style={ui.badge}>Background Checked (Checkr, worker-only)</Text> : null}
      <Text style={ui.badge}>{helper.reliabilityPercent}% reliable</Text>
      {helper.completedJobsCount > 0 ? <Text style={ui.badge}>{helper.completedJobsCount} jobs</Text> : null}
      {helper.avgResponseMinutes != null ? <Text style={ui.badge}>~{helper.avgResponseMinutes} min reply</Text> : null}
      {helper.availableToday ? <Text style={ui.badge}>Available Today</Text> : null}
      {helper.bringsOwnTools ? <Text style={ui.badge}>Brings own tools</Text> : null}
      {helper.hasTruckVan ? <Text style={ui.badge}>Has truck/van</Text> : null}
      <Text>{helper.serviceExperience || helper.bio}</Text>
      <Text style={ui.muted}>{helper.availability}</Text>
      {user && user.id !== helper.id ? (
        <Pressable
          style={ui.btnSecondary}
          onPress={async () => {
            if (favorited) await api(`/api/favorites/${helper.id}`, { method: "DELETE" });
            else await api(`/api/favorites/${helper.id}`, { method: "POST" });
            setFavorited(!favorited);
          }}
        >
          <Text style={ui.btnSecondaryText}>{favorited ? "Remove favorite" : "Favorite helper"}</Text>
        </Pressable>
      ) : null}
      {helper.services.map((item) => (
        <Pressable
          key={item.id}
          onPress={() => navigation.setParams({ serviceId: item.id, category: item.isCustom ? "other" : route.params.category })}
        >
          <Text style={ui.badge}>
            {item.isCustom ? item.title : item.category}: {formatMoney(item.rateAmount, item.currency, localeForCountry(helper.country))}
            {item.rateType === "hourly" ? "/hr" : " flat"}
          </Text>
        </Pressable>
      ))}
      {service ? (
        <Text>
          {service.isCustom ? `${service.title}: ` : ""}
          {formatMoney(service.rateAmount, service.currency, localeForCountry(helper.country))}
          {service.rateType === "hourly" ? "/hr" : " flat"}
        </Text>
      ) : null}
      {service?.isCustom ? <Text>{service.description}</Text> : null}
      <Text style={ui.h2}>Book Helper</Text>
      {user && !user.membershipActive ? (
        <Text>You can notify this helper that you want to hire them. Activate a {priceMoWithTax} membership to message and complete hiring.</Text>
      ) : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {notice ? <Text>{notice}</Text> : null}
      {notice ? (
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
          <Text style={ui.btnText}>Activate membership ($0.99 USD/month + applicable taxes) to message and hire</Text>
        </Pressable>
      ) : null}
      <TextInput style={ui.input} placeholder="What do you need done?" value={description} onChangeText={setDescription} />
      <Text style={ui.muted}>{MARKETPLACE_POLICY_NOTE}</Text>
      <ContactInfoWarning values={[description, neighborhood]} />
      <ProhibitedServicesWarning values={[description, neighborhood]} />
      <TextInput style={ui.input} placeholder="Date (YYYY-MM-DD)" value={preferredDate} onChangeText={setPreferredDate} />
      <TextInput style={ui.input} placeholder="Time (HH:MM)" value={preferredTime} onChangeText={setPreferredTime} />
      <TextInput style={ui.input} placeholder="Address" value={address} onChangeText={setAddress} />
      <TextInput style={ui.input} placeholder="Neighborhood" value={neighborhood} onChangeText={setNeighborhood} />
      <CountryPicker value={country} onChange={setCountry} />
      <TextInput style={ui.input} placeholder="City" value={city} onChangeText={setCity} />
      <TextInput style={ui.input} placeholder="Postal code" value={postalCode} onChangeText={setPostalCode} />
      {service?.rateType === "hourly" ? (
        <TextInput
          style={ui.input}
          placeholder="Hours (optional)"
          keyboardType="numeric"
          value={hours}
          onChangeText={(value) => {
            setHours(value);
            const nextHours = Number(value);
            if (!customOffer && service && nextHours > 0) {
              setAgreedAmount(String(service.rateType === "hourly" ? service.rateAmount * nextHours : service.rateAmount));
            }
          }}
        />
      ) : null}
      <TextInput
        style={ui.input}
        placeholder="Agreed job price"
        keyboardType="numeric"
        value={agreedAmount}
        onChangeText={(value) => {
          setCustomOffer(true);
          setAgreedAmount(value);
        }}
      />
      <Text style={ui.muted}>{NO_MINIMUM_HOURS_NOTE}. You can agree on a flat job price or any flexible duration.</Text>
      <Text>Agreed job price: {formatMoney(Number(agreedAmount) || 0, service?.currency || helper.currency, localeForCountry(helper.country))}</Text>
      <Text>$0 Bunny service fee — covered by your {priceMo} membership</Text>
      <Text style={ui.muted}>1. Funds held safely ($0 fee) · 2. Helper checks in with 4-digit PIN · 3. Proof photos saved 180 days; you approve payout</Text>
      <Pressable
        style={ui.btn}
        onPress={async () => {
          if (!user) {
            navigation.navigate("Login");
            return;
          }
          const blocked = contactInfoError(description, neighborhood) || prohibitedServicesError(description, neighborhood);
          if (blocked) {
            setError(blocked);
            return;
          }
          setError("");
          setNotice("");
          try {
            const data = await api<{ job: { id: string } }>("/api/bookings", {
              method: "POST",
              body: JSON.stringify({
                helperId: helper.id,
                category: category?.name || service?.category,
                serviceId: service?.id,
                description,
                preferredDate,
                preferredTime,
                address,
                neighborhood,
                city,
                postalCode,
                country,
                hours: Number(hours) > 0 ? Number(hours) : undefined,
                agreedAmount: Number(agreedAmount) || (service
                  ? service.rateType === "hourly" && Number(hours) > 0
                    ? service.rateAmount * Number(hours)
                    : service.rateAmount
                  : 0),
              }),
            });
            navigation.navigate("JobDetail", { id: data.job.id });
          } catch (err) {
            if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") setNotice(err.message);
            else if (err instanceof ApiError && err.code === "PAYMENT_METHOD_REQUIRED") navigation.navigate("Wallet");
            else setError(err instanceof Error ? err.message : "Could not book helper");
          }
        }}
      >
        <Text style={ui.btnText}>{user && !user.membershipActive ? "Notify helper I want to hire" : "Book and authorize payment"}</Text>
      </Pressable>
    </ScrollView>
  );
}
