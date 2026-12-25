import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { CATEGORY_GROUPS, formatMoney, localeForCountry, locationLabel, type CategorySummary, type CustomServiceListing } from "@bunny/shared";
import { api } from "../lib/api";
import { useMembershipPrice } from "../lib/membershipPrice";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

export function JobsScreen({ navigation }: { navigation: any }) {
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>([]);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const { priceUsdWithTax } = useMembershipPrice();

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    const data = await api<{ categories: CategorySummary[]; customServices: CustomServiceListing[] }>(`/api/categories?${params.toString()}`);
    setCategories(data.categories);
    setCustomServices(data.customServices || []);
  }, [q, country, city]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const groups = [...new Set([...CATEGORY_GROUPS, ...categories.map((category) => category.group)])];
    return groups
      .map((group) => ({
        group,
        categories: categories.filter((category) => category.group === group),
      }))
      .filter((entry) => entry.categories.length > 0);
  }, [categories]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFF5F8" }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={ui.title}>Categories</Text>
      <Pressable style={ui.btn} onPress={() => navigation.navigate("Custom")}>
        <Text style={ui.btnText}>Custom Requests</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("PostCustomRequest")}>
        <Text style={ui.btnSecondaryText}>Post Custom Job</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Favorites")}>
        <Text style={ui.btnSecondaryText}>Favorites</Text>
      </Pressable>
      <Text style={ui.muted}>Worldwide helpers, {priceUsdWithTax}. Protected Payment: payment held until you approve after arrival PIN, proof photos, and hirer sign-off. $0 Bunny per-job fee with membership.</Text>
      <TextInput style={ui.input} placeholder="Search categories or custom services" value={q} onChangeText={setQ} />
      <CountryPicker value={country} onChange={setCountry} allowEmpty />
      <TextInput style={ui.input} placeholder="City, town, or region" value={city} onChangeText={setCity} />
      <Pressable style={ui.btn} onPress={() => void load()}>
        <Text style={ui.btnText}>Filter helpers</Text>
      </Pressable>
      {customServices.length > 0 ? <Text style={ui.h2}>Custom services</Text> : null}
      {customServices.map((service) => (
        <Pressable
          key={service.id}
          style={ui.card}
          onPress={() => navigation.navigate("Helper", { id: service.helper.id, category: "other", serviceId: service.id })}
        >
          <Text style={ui.h2}>{service.title}</Text>
          <Text style={ui.muted}>{service.helper.name} · {locationLabel(service.helper)}</Text>
          <Text>{service.description}</Text>
          <Text>
            {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
            {service.rateType === "hourly" ? "/hr" : " flat"}
          </Text>
          <Text style={ui.badge}>{service.categoryGroup}</Text>
          <Text style={ui.btnText}>Book Helper</Text>
        </Pressable>
      ))}
      {grouped.map((entry) => (
        <View key={entry.group} style={{ gap: 12 }}>
          <Text style={ui.h2}>{entry.group}</Text>
          {entry.categories.map((item) => (
            <Pressable
              key={item.slug}
              style={ui.card}
              onPress={() => navigation.navigate("Category", { slug: item.slug, country, city })}
            >
              <Text style={{ fontSize: 24 }}>{item.icon}</Text>
              <Text style={ui.h2}>{item.name}</Text>
              <Text style={ui.muted}>{item.description}</Text>
              {item.helperCount ? <Text style={ui.badge}>{item.helperCount} {item.helperCount === 1 ? "helper" : "helpers"}</Text> : null}
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
