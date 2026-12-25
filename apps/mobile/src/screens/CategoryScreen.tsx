import { useCallback, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { CUSTOM_CATEGORY_NAME, formatMoney, localeForCountry, locationLabel, type CategorySummary, type CustomServiceListing, type HelperListing } from "@bunny/shared";
import { api } from "../lib/api";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

export function CategoryScreen({ route, navigation }: { route: any; navigation: any }) {
  const [category, setCategory] = useState<CategorySummary | null>(null);
  const [helpers, setHelpers] = useState<HelperListing[]>([]);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>([]);
  const [country, setCountry] = useState(route.params.country || "");
  const [city, setCity] = useState(route.params.city || "");
  const [availableToday, setAvailableToday] = useState(false);
  const [bringsOwnTools, setBringsOwnTools] = useState(false);
  const [hasTruckVan, setHasTruckVan] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ category: route.params.slug });
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    if (availableToday) params.set("availableToday", "true");
    if (bringsOwnTools) params.set("bringsOwnTools", "true");
    if (hasTruckVan) params.set("hasTruckVan", "true");
    const data = await api<{ helpers: HelperListing[]; customServices: CustomServiceListing[]; category: CategorySummary | null }>(`/api/helpers?${params.toString()}`);
    setCategory(data.category);
    setHelpers(
      data.helpers.filter((helper) =>
        helper.services.some((service) => !service.isCustom && service.category === data.category?.name),
      ),
    );
    setCustomServices(data.customServices || []);
  }, [route.params.slug, country, city, availableToday, bringsOwnTools, hasTruckVan]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#FFF5F8" }}>
      <View style={{ padding: 16, gap: 8 }}>
        <Text style={ui.title}>{category?.icon} {category?.name}</Text>
        {category?.name === CUSTOM_CATEGORY_NAME ? (
          <>
            <Pressable style={ui.btn} onPress={() => navigation.navigate("PostCustomRequest")}>
              <Text style={ui.btnText}>Post Custom Job</Text>
            </Pressable>
            <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("CustomRequests")}>
              <Text style={ui.btnSecondaryText}>Browse Custom Requests</Text>
            </Pressable>
          </>
        ) : null}
        <CountryPicker value={country} onChange={setCountry} allowEmpty />
        <TextInput style={ui.input} placeholder="City, town, or region" value={city} onChangeText={setCity} />
        <Pressable style={ui.btnSecondary} onPress={() => setAvailableToday(!availableToday)}>
          <Text style={ui.btnSecondaryText}>{availableToday ? "✓ " : ""}Available Today</Text>
        </Pressable>
        <Pressable style={ui.btnSecondary} onPress={() => setBringsOwnTools(!bringsOwnTools)}>
          <Text style={ui.btnSecondaryText}>{bringsOwnTools ? "✓ " : ""}Brings own tools</Text>
        </Pressable>
        <Pressable style={ui.btnSecondary} onPress={() => setHasTruckVan(!hasTruckVan)}>
          <Text style={ui.btnSecondaryText}>{hasTruckVan ? "✓ " : ""}Has truck/van</Text>
        </Pressable>
        <Pressable style={ui.btn} onPress={() => void load()}>
          <Text style={ui.btnText}>Filter</Text>
        </Pressable>
      </View>
      <FlatList
        data={helpers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        renderItem={({ item }) => (
          <Pressable
            style={ui.card}
            onPress={() =>
              navigation.navigate("Helper", {
                id: item.id,
                category: route.params.slug,
                serviceId: item.matchedService?.isCustom ? item.matchedService.id : undefined,
              })
            }
          >
            <Text style={ui.h2}>{item.name}</Text>
            <Text style={ui.muted}>{locationLabel(item)}</Text>
            {item.topBunny ? <Text style={ui.badge}>Top Bunny</Text> : null}
            {item.verifiedBadge ? <Text style={ui.badge}>Verified</Text> : null}
            {item.backgroundCheckedBadge ? <Text style={ui.badge}>Background Checked</Text> : null}
            <Text style={ui.badge}>{item.reliabilityPercent}% reliable · {item.completedJobsCount} jobs</Text>
            {item.avgResponseMinutes != null ? <Text style={ui.badge}>~{item.avgResponseMinutes} min reply</Text> : null}
            {item.availableToday ? <Text style={ui.badge}>Available Today</Text> : null}
            {item.bringsOwnTools ? <Text style={ui.badge}>Brings own tools</Text> : null}
            {item.hasTruckVan ? <Text style={ui.badge}>Has truck/van</Text> : null}
            {item.matchedService ? (
              <Text>
                {formatMoney(item.matchedService.rateAmount, item.matchedService.currency, localeForCountry(item.country))}
                {item.matchedService.rateType === "hourly" ? "/hr" : " flat"}
              </Text>
            ) : null}
            <Text>{item.serviceExperience || item.bio}</Text>
            <Text style={ui.muted}>{item.availability}</Text>
            <Text style={ui.badge}>{item.averageRating ? `${item.averageRating}★` : "New"}</Text>
            <Text style={ui.btnText}>Book Helper</Text>
          </Pressable>
        )}
        ListFooterComponent={
          <View style={{ gap: 12, paddingBottom: 24 }}>
            {customServices.length > 0 ? <Text style={ui.h2}>Custom services</Text> : null}
            {customServices.map((service) => (
              <Pressable
                key={service.id}
                style={ui.card}
                onPress={() =>
                  navigation.navigate("Helper", { id: service.helper.id, category: route.params.slug, serviceId: service.id })
                }
              >
                <Text style={ui.h2}>{service.title}</Text>
                <Text style={ui.muted}>{service.helper.name} · {locationLabel(service.helper)}</Text>
                <Text>{service.description}</Text>
                <Text>
                  {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
                  {service.rateType === "hourly" ? "/hr" : " flat"}
                </Text>
                <Text style={ui.btnText}>Book Helper</Text>
              </Pressable>
            ))}
          </View>
        }
      />
    </View>
  );
}
