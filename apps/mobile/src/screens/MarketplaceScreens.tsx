import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
  MARKETPLACE_MAX_PHOTOS,
  MARKETPLACE_MIN_PHOTOS,
  formatMarketplacePrice,
  marketplaceContentError,
  marketplaceListedRecently,
  marketplacePhotoCounter,
  type MarketplaceListingDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

const API = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";

async function pickPhotos(limit: number) {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error("Photo library permission is required");
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    quality: 0.7,
    base64: true,
    selectionLimit: limit,
  });
  if (result.canceled) return [];
  return result.assets
    .filter((asset) => asset.base64)
    .map((asset) => `data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`);
}

export function MarketplaceScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const data = await api<{ listings: MarketplaceListingDto[] }>(`/api/marketplace/listings?${params.toString()}`);
    setListings(data.listings);
  }, [q]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFF5F8" }} contentContainerStyle={ui.page}>
      <Text style={ui.title}>Marketplace</Text>
      <Text style={ui.muted}>$0 listing fees. Every item needs at least 3 photos. Messaging and offers use membership.</Text>
      <Pressable style={ui.btn} onPress={() => navigation.navigate("MarketplaceSell")}>
        <Text style={ui.btnText}>Sell an Item</Text>
      </Pressable>
      {user ? (
        <View style={ui.row}>
          <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("MarketplaceMine")}>
            <Text style={ui.btnSecondaryText}>My Listings</Text>
          </Pressable>
          <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("MarketplaceSaved")}>
            <Text style={ui.btnSecondaryText}>Saved Items</Text>
          </Pressable>
        </View>
      ) : null}
      <TextInput style={ui.input} placeholder="Search Marketplace" value={q} onChangeText={setQ} />
      <Pressable style={ui.btn} onPress={() => void load()}>
        <Text style={ui.btnText}>Search</Text>
      </Pressable>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {listings.map((listing) => (
        <Pressable key={listing.id} style={ui.card} onPress={() => navigation.navigate("MarketplaceDetail", { id: listing.id })}>
          {listing.coverPhoto ? <Image source={{ uri: `${API}${listing.coverPhoto.url}` }} style={{ width: "100%", height: 160, borderRadius: 12 }} /> : null}
          <Text style={ui.h2}>{listing.title}</Text>
          <Text style={ui.badge}>{formatMarketplacePrice(listing.priceCents)}</Text>
          <Text style={ui.muted}>{listing.city} · {marketplaceListedRecently(listing.createdAt)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function MarketplaceSellScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sellerNote, setSellerNote] = useState("");
  const [price, setPrice] = useState("25");
  const [city, setCity] = useState(user?.city || "");
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState("");
  const blocked = marketplaceContentError(title, description, sellerNote);

  if (!user) {
    return (
      <View style={ui.page}>
        <Text style={ui.title}>Sell an Item</Text>
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Login")}>
          <Text style={ui.btnText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Sell an Item</Text>
      <Text style={{ fontWeight: "700" }}>{marketplacePhotoCounter(photos.length)}</Text>
      <Pressable
        style={ui.btnSecondary}
        onPress={() => {
          void pickPhotos(MARKETPLACE_MAX_PHOTOS - photos.length)
            .then((next) => setPhotos((current) => [...current, ...next].slice(0, MARKETPLACE_MAX_PHOTOS)))
            .catch((err) => setError(err.message));
        }}
      >
        <Text style={ui.btnSecondaryText}>Add photos</Text>
      </Pressable>
      {photos.map((photo, index) => (
        <View key={`${photo.slice(0, 24)}-${index}`} style={ui.card}>
          <Image source={{ uri: photo }} style={{ width: "100%", height: 140, borderRadius: 12 }} />
          <Pressable onPress={() => setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
            <Text style={ui.btnSecondaryText}>Delete photo</Text>
          </Pressable>
        </View>
      ))}
      <TextInput style={ui.input} placeholder="Title" value={title} onChangeText={setTitle} />
      <TextInput style={ui.input} placeholder="Description" value={description} onChangeText={setDescription} multiline />
      <TextInput style={ui.input} placeholder="Pickup or shipping instructions" value={sellerNote} onChangeText={setSellerNote} />
      <TextInput style={ui.input} placeholder="Price" value={price} onChangeText={setPrice} />
      <TextInput style={ui.input} placeholder="City" value={city} onChangeText={setCity} />
      {blocked ? <Text style={ui.error}>{blocked}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Pressable
        style={ui.btn}
        onPress={() => {
          if (photos.length < MARKETPLACE_MIN_PHOTOS) {
            setError(marketplacePhotoCounter(photos.length));
            return;
          }
          if (blocked) {
            setError(blocked);
            return;
          }
          void (async () => {
            const created = await api<{ listing: MarketplaceListingDto }>("/api/marketplace/listings", {
              method: "POST",
              body: JSON.stringify({
                title,
                description,
                sellerNote,
                priceCents: Math.round(Number(price || 0) * 100),
                negotiable: true,
                category: MARKETPLACE_CATEGORIES[1],
                condition: MARKETPLACE_CONDITIONS[2],
                fulfillment: "pickup",
                country: user.country || "US",
                city,
              }),
            });
            for (const photo of photos) {
              await api(`/api/marketplace/listings/${created.listing.id}/photos`, {
                method: "POST",
                body: JSON.stringify({ photo }),
              });
            }
            const published = await api<{ listing: MarketplaceListingDto }>(`/api/marketplace/listings/${created.listing.id}/publish`, { method: "POST" });
            navigation.navigate("MarketplaceDetail", { id: published.listing.id });
          })().catch((err) => setError(err instanceof Error ? err.message : "Could not publish listing"));
        }}
      >
        <Text style={ui.btnText}>{photos.length < MARKETPLACE_MIN_PHOTOS ? marketplacePhotoCounter(photos.length) : "Publish listing"}</Text>
      </Pressable>
    </ScrollView>
  );
}

export function MarketplaceDetailScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const [listing, setListing] = useState<MarketplaceListingDto | null>(null);
  const [offer, setOffer] = useState("");
  const [chat, setChat] = useState("");
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      void api<{ listing: MarketplaceListingDto }>(`/api/marketplace/listings/${route.params.id}`)
        .then((data) => setListing(data.listing))
        .catch((err) => setError(err.message));
    }, [route.params.id]),
  );

  if (!listing) {
    return (
      <View style={ui.page}>
        <Text>{error || "Loading listing…"}</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      {listing.photos.map((photo) => (
        <Image key={photo.id} source={{ uri: `${API}${photo.url}` }} style={{ width: "100%", height: 220, borderRadius: 16 }} />
      ))}
      <Text style={ui.title}>{listing.title}</Text>
      <Text style={ui.badge}>{formatMarketplacePrice(listing.priceCents)}</Text>
      <Text>{listing.description}</Text>
      <Text style={ui.muted}>{listing.seller.name} · {listing.city}</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {user?.id !== listing.seller.id ? (
        <>
          <TextInput style={ui.input} placeholder="Offer amount" value={offer} onChangeText={setOffer} />
          <Pressable
            style={ui.btn}
            onPress={() => {
              void api(`/api/marketplace/listings/${listing.id}/offers`, {
                method: "POST",
                body: JSON.stringify({ amountCents: Math.round(Number(offer || 0) * 100), message: chat }),
              }).catch((err) => {
                if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
                else setError(err.message);
              });
            }}
          >
            <Text style={ui.btnText}>Make Offer</Text>
          </Pressable>
          <TextInput style={ui.input} placeholder="Message Seller" value={chat} onChangeText={setChat} />
          {marketplaceContentError(chat) ? <Text style={ui.error}>{marketplaceContentError(chat)}</Text> : null}
          <Pressable
            style={ui.btnSecondary}
            onPress={() => {
              const blocked = marketplaceContentError(chat);
              if (blocked) {
                setError(blocked);
                return;
              }
              void api(`/api/marketplace/listings/${listing.id}/messages`, {
                method: "POST",
                body: JSON.stringify({ body: chat }),
              }).catch((err) => {
                if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
                else setError(err.message);
              });
            }}
          >
            <Text style={ui.btnSecondaryText}>Message Seller</Text>
          </Pressable>
          <Pressable
            style={ui.btnSecondary}
            onPress={() => {
              void api(`/api/marketplace/listings/${listing.id}/report`, {
                method: "POST",
                body: JSON.stringify({ reason: "misleading" }),
              }).catch((err) => setError(err.message));
            }}
          >
            <Text style={ui.btnSecondaryText}>Report</Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

export function MarketplaceMineScreen({ navigation }: { navigation: any }) {
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  useFocusEffect(
    useCallback(() => {
      void api<{ listings: MarketplaceListingDto[] }>("/api/marketplace/mine").then((data) => setListings(data.listings));
    }, []),
  );
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>My Listings</Text>
      {listings.map((listing) => (
        <View key={listing.id} style={ui.card}>
          <Text style={ui.h2}>{listing.title}</Text>
          <Text style={ui.muted}>{listing.status}</Text>
          <Pressable onPress={() => navigation.navigate("MarketplaceDetail", { id: listing.id })}>
            <Text style={ui.btnSecondaryText}>Open</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

export function MarketplaceSavedScreen({ navigation }: { navigation: any }) {
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  useFocusEffect(
    useCallback(() => {
      void api<{ listings: MarketplaceListingDto[] }>("/api/marketplace/saved").then((data) => setListings(data.listings));
    }, []),
  );
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Saved Items</Text>
      {listings.map((listing) => (
        <Pressable key={listing.id} style={ui.card} onPress={() => navigation.navigate("MarketplaceDetail", { id: listing.id })}>
          <Text style={ui.h2}>{listing.title}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
