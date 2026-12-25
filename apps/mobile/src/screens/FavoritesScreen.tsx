import { useCallback, useState } from "react";
import { FlatList, Pressable, Text } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { formatMoney, localeForCountry, locationLabel, type HelperListing } from "@bunny/shared";
import { api } from "../lib/api";
import { ui } from "./ui";

export function FavoritesScreen({ navigation }: { navigation: any }) {
  const [favorites, setFavorites] = useState<HelperListing[]>([]);

  useFocusEffect(
    useCallback(() => {
      api<{ favorites: HelperListing[] }>("/api/favorites")
        .then((data) => setFavorites(data.favorites))
        .catch(() => setFavorites([]));
    }, []),
  );

  return (
    <FlatList
      data={favorites}
      keyExtractor={(item) => item.id}
      contentContainerStyle={ui.page}
      ListHeaderComponent={<Text style={ui.title}>Favorites</Text>}
      ListEmptyComponent={<Text style={ui.muted}>Favorite a helper from their profile to rebook quickly.</Text>}
      renderItem={({ item }) => (
        <Pressable style={ui.card} onPress={() => navigation.navigate("Helper", { id: item.id })}>
          <Text style={ui.h2}>{item.name}</Text>
          {item.topBunny ? <Text style={ui.badge}>Top Bunny</Text> : null}
          {item.backgroundCheckedBadge ? <Text style={ui.badge}>Background Checked</Text> : null}
          <Text style={ui.muted}>{locationLabel(item)}</Text>
          <Text>{item.reliabilityPercent}% reliable · {item.completedJobsCount} jobs</Text>
          {item.matchedService ? (
            <Text>
              {formatMoney(item.matchedService.rateAmount, item.matchedService.currency, localeForCountry(item.country))}
              {item.matchedService.rateType === "hourly" ? "/hr" : " flat"}
            </Text>
          ) : null}
          <Text style={ui.btnText}>Book Again</Text>
        </Pressable>
      )}
    />
  );
}
