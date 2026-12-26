import { useCallback, useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CATEGORY_GROUPS, CURRENCIES, CUSTOM_SERVICE_DEFAULT_GROUP, CUSTOM_SERVICE_GROUPS, MARKETPLACE_CONTENT_BLOCKED_MESSAGE, MARKETPLACE_POLICY_NOTE, NO_MINIMUM_HOURS_NOTE, contactInfoError, datingContactInfoError, findAdvertisingSpam, currencyForCountry, formatMoney, prohibitedServicesError, type CategorySummary, type HelperServiceDto, type SessionUser } from "@bunny/shared";
import * as ImagePicker from "expo-image-picker";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ContactInfoWarning } from "./ContactInfoWarning";
import { ProhibitedServicesWarning } from "./ProhibitedServicesWarning";
import { AvailabilityAlerts, useAvailabilityAlerts } from "./AvailabilityAlerts";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

type ServiceDraft = { rateType: "hourly" | "flat"; rateAmount: string; experience: string };

export function ProfileScreen({ navigation }: { navigation: any }) {
  const { user, loading, logout, setUser } = useAuth();
  const { items: alerts } = useAvailabilityAlerts();
  const [name, setName] = useState(user?.name || "");
  const [country, setCountry] = useState(user?.country || "US");
  const [city, setCity] = useState(user?.city || "");
  const [postalCode, setPostalCode] = useState(user?.postalCode || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [offerServices, setOfferServices] = useState(user?.offerServices || false);
  const [availableToday, setAvailableToday] = useState(user?.availableToday || false);
  const [bringsOwnTools, setBringsOwnTools] = useState(user?.bringsOwnTools || false);
  const [hasTruckVan, setHasTruckVan] = useState(user?.hasTruckVan || false);
  const [availability, setAvailability] = useState(user?.availability || "");
  const [serviceExperience, setServiceExperience] = useState(user?.serviceExperience || "");
  const [selected, setSelected] = useState<Record<string, ServiceDraft>>(
    Object.fromEntries(
      (user?.services || [])
        .filter((service) => !service.isCustom)
        .map((service) => [
          service.category,
          { rateType: service.rateType, rateAmount: String(service.rateAmount), experience: service.experience },
        ]),
    ),
  );
  const [customServices, setCustomServices] = useState<HelperServiceDto[]>(
    (user?.services || []).filter((service) => service.isCustom),
  );
  const [customId, setCustomId] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customDescription, setCustomDescription] = useState("");
  const [customRateType, setCustomRateType] = useState<"hourly" | "flat">("hourly");
  const [customRateAmount, setCustomRateAmount] = useState("40");
  const [customCurrency, setCustomCurrency] = useState(user?.currency || "USD");
  const [customGroup, setCustomGroup] = useState(CUSTOM_SERVICE_DEFAULT_GROUP);
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [contactMethod, setContactMethod] = useState<"email" | "phone">("email");
  const [contactValue, setContactValue] = useState(user?.email || "");
  const [selfiePreview, setSelfiePreview] = useState("");
  const [selfieBusy, setSelfieBusy] = useState(false);
  const [stripeBusy, setStripeBusy] = useState(false);
  const [refreshingIdentity, setRefreshingIdentity] = useState(false);
  const [saved, setSaved] = useState("");
  const [verificationStatus, setVerificationStatus] = useState<{
    status: "none" | "pending" | "approved" | "rejected";
    rejectionReason: string | null;
  } | null>(null);

  async function refreshVerificationStatus() {
    try {
      const data = await api<{ status: "none" | "pending" | "approved" | "rejected"; rejectionReason: string | null }>("/api/verification/status");
      setVerificationStatus(data);
    } catch {
      setVerificationStatus(null);
    }
  }

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(data.categories || []));
  }, []);

  useEffect(() => {
    if (!user) return;
    void refreshVerificationStatus();
  }, [user?.id, user?.verifiedBadge]);

  useFocusEffect(
    useCallback(() => {
      void AsyncStorage.getItem("bunny_custom_service_draft").then((raw) => {
        if (!raw) return;
        try {
          const draft = JSON.parse(raw) as { title?: string; description?: string; rateAmount?: number; categoryGroup?: string };
          if (draft.title) setCustomTitle(draft.title);
          if (draft.description) setCustomDescription(draft.description);
          if (draft.rateAmount) setCustomRateAmount(String(draft.rateAmount));
          if (draft.categoryGroup) setCustomGroup(draft.categoryGroup);
        } catch {
          // Ignore a malformed assistant draft.
        }
        void AsyncStorage.removeItem("bunny_custom_service_draft");
      });
    }, []),
  );

  useEffect(() => {
    if (!user) return;
    setName(user.name || "");
    setCountry(user.country || "US");
    setCity(user.city || "");
    setPostalCode(user.postalCode || "");
    setBio(user.bio || "");
    setOfferServices(user.offerServices || false);
    setAvailableToday(user.availableToday || false);
    setBringsOwnTools(user.bringsOwnTools || false);
    setHasTruckVan(user.hasTruckVan || false);
    setAvailability(user.availability || "");
    setServiceExperience(user.serviceExperience || "");
    setSelected(
      Object.fromEntries(
        (user.services || [])
          .filter((service) => !service.isCustom)
          .map((service) => [
            service.category,
            { rateType: service.rateType, rateAmount: String(service.rateAmount), experience: service.experience },
          ]),
      ),
    );
    setCustomServices((user.services || []).filter((service) => service.isCustom));
    setCustomCurrency(user.currency || "USD");
    setContactValue((current) => (contactMethod === "email" ? user.email || current : current));
  }, [user, contactMethod]);

  if (loading) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text style={ui.title}>Profile</Text>
        <Text>Loading profile…</Text>
      </ScrollView>
    );
  }

  if (!user) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text style={ui.title}>Profile</Text>
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Login")}>
          <Text style={ui.btnText}>Sign in</Text>
        </Pressable>
        <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Signup")}>
          <Text style={ui.btnSecondaryText}>Join Bunny</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>{user.name}</Text>
      {user.membershipActive ? <Text style={ui.badge}>Active member</Text> : <Text>Membership inactive</Text>}
      <AvailabilityAlerts items={alerts.filter((item) => item.type !== "offer")} membershipActive={user.membershipActive} navigation={navigation} />
      <Text style={ui.muted}>Email {user.emailVerified ? "verified" : "not verified yet"}{user.verifiedBadge ? " · Verified helper" : ""}{user.backgroundCheckedBadge ? " · Background Checked" : ""}</Text>
      {!user.emailVerified ? (
        <Pressable style={ui.btnSecondary} onPress={async () => { await api("/api/auth/resend-verification", { method: "POST" }); }}>
          <Text style={ui.btnSecondaryText}>Resend verification email</Text>
        </Pressable>
      ) : null}
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("VerifyEmail")}>
        <Text style={ui.btnSecondaryText}>Enter verification token</Text>
      </Pressable>
      <TextInput style={ui.input} value={name} onChangeText={setName} placeholder="Name" />
      <CountryPicker value={country} onChange={setCountry} />
      <TextInput style={ui.input} value={city} onChangeText={setCity} placeholder="City" />
      <TextInput style={ui.input} value={postalCode} onChangeText={setPostalCode} placeholder="Postal code" />
      <TextInput style={ui.input} value={bio} onChangeText={setBio} placeholder="Bio" />
      <ContactInfoWarning values={[name, bio, serviceExperience]} />
      <Pressable
        style={ui.btn}
        onPress={async () => {
          const blocked = contactInfoError(name, bio, serviceExperience) || (findAdvertisingSpam(bio).blocked ? MARKETPLACE_CONTENT_BLOCKED_MESSAGE : "") || datingContactInfoError(bio);
          if (blocked) {
            setError(blocked);
            return;
          }
          const data = await api<{ user: SessionUser }>("/api/users/me", {
            method: "PATCH",
            body: JSON.stringify({
              name,
              country,
              city,
              postalCode,
              currency: currencyForCountry(country),
              bio,
            }),
          });
          setUser(data.user);
        }}
      >
        <Text style={ui.btnText}>Save profile</Text>
      </Pressable>

      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Settings")}>
        <Text style={ui.btnSecondaryText}>Account Settings</Text>
      </Pressable>
      <Text style={ui.h2}>Offer Services</Text>
      <Text style={ui.muted}>Save a service to appear on the Job Board and in category listings. Pick categories, set hourly or flat rates in {user.currency}, and describe your experience. {NO_MINIMUM_HOURS_NOTE}.</Text>
      {!user.membershipActive ? <Text style={ui.muted}>Listing services is free. An active membership is required to send offers or accept bookings.</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Pressable style={ui.btnSecondary} onPress={() => setOfferServices(!offerServices)}>
        <Text style={ui.btnSecondaryText}>{offerServices ? "Offering services" : "Not offering services"}</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => setAvailableToday(!availableToday)}>
        <Text style={ui.btnSecondaryText}>{availableToday ? "✓ " : ""}Available Today</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => setBringsOwnTools(!bringsOwnTools)}>
        <Text style={ui.btnSecondaryText}>{bringsOwnTools ? "✓ " : ""}Brings own tools</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => setHasTruckVan(!hasTruckVan)}>
        <Text style={ui.btnSecondaryText}>{hasTruckVan ? "✓ " : ""}Has truck/van</Text>
      </Pressable>
      {user.offerServices ? (
        <Text style={ui.muted}>{user.reliabilityPercent}% reliable · {user.completedJobsCount} completed jobs{user.topBunny ? " · Top Bunny" : ""}</Text>
      ) : null}
      <TextInput style={ui.input} value={availability} onChangeText={setAvailability} placeholder="Availability" />
      <TextInput style={ui.input} value={serviceExperience} onChangeText={setServiceExperience} placeholder="Experience" />
      {[...new Set([...CATEGORY_GROUPS, ...catalog.map((category) => category.group)])].map((group) => (
        <View key={group} style={{ gap: 12 }}>
          <Text style={ui.h2}>{group}</Text>
          {catalog.filter((category) => category.group === group).map((category) => {
        const current = selected[category.name];
        return (
          <View key={category.slug} style={ui.card}>
            <Pressable
              onPress={() =>
                setSelected((existing) => {
                  const next = { ...existing };
                  if (next[category.name]) delete next[category.name];
                  else {
                    next[category.name] = { rateType: "hourly", rateAmount: "30", experience: "" };
                    setOfferServices(true);
                  }
                  return next;
                })
              }
            >
              <Text style={ui.h2}>
                {current ? "✓ " : ""}
                {category.icon} {category.name}
              </Text>
            </Pressable>
            {current ? (
              <>
                <Pressable
                  style={ui.btnSecondary}
                  onPress={() =>
                    setSelected({
                      ...selected,
                      [category.name]: { ...current, rateType: current.rateType === "hourly" ? "flat" : "hourly" },
                    })
                  }
                >
                  <Text style={ui.btnSecondaryText}>{current.rateType === "hourly" ? "Hourly rate" : "Flat rate"}</Text>
                </Pressable>
                <TextInput
                  style={ui.input}
                  keyboardType="numeric"
                  value={current.rateAmount}
                  onChangeText={(rateAmount) => setSelected({ ...selected, [category.name]: { ...current, rateAmount } })}
                  placeholder="Rate"
                />
                <Text style={ui.muted}>
                  {formatMoney(Number(current.rateAmount) || 0, user.currency)} {current.rateType === "hourly" ? "/hr" : "flat"}
                </Text>
                <TextInput
                  style={ui.input}
                  value={current.experience}
                  onChangeText={(experience) => setSelected({ ...selected, [category.name]: { ...current, experience } })}
                  placeholder="Category experience"
                />
              </>
            ) : null}
          </View>
        );
          })}
        </View>
      ))}
      <Text style={ui.muted}>{MARKETPLACE_POLICY_NOTE}</Text>
      <ContactInfoWarning values={[serviceExperience, ...Object.values(selected).map((service) => service.experience)]} />
      <ProhibitedServicesWarning values={[serviceExperience, ...Object.values(selected).map((service) => service.experience)]} />
      <Pressable
        style={ui.btn}
        onPress={async () => {
          const blocked = contactInfoError(serviceExperience, ...Object.values(selected).map((service) => service.experience))
            || prohibitedServicesError(serviceExperience, ...Object.values(selected).map((service) => service.experience));
          if (blocked) {
            setError(blocked);
            return;
          }
          setError("");
          try {
            const data = await api<{ user: SessionUser }>("/api/users/me/services", {
              method: "PATCH",
              body: JSON.stringify({
                offerServices,
                availability,
                serviceExperience,
                availableToday,
                bringsOwnTools,
                hasTruckVan,
                services: Object.entries(selected).map(([category, service]) => ({
                  category,
                  rateType: service.rateType,
                  rateAmount: Number(service.rateAmount) || 30,
                  experience: service.experience,
                })),
              }),
            });
            setUser(data.user);
            setCustomServices((data.user.services || []).filter((service) => service.isCustom));
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save services");
          }
        }}
      >
        <Text style={ui.btnText}>Save services</Text>
      </Pressable>
      <Text style={ui.h2}>Custom Services / Custom Jobs I Can Help With</Text>
      <Text style={ui.muted}>Add a custom title, description, rate, currency, and optional category group. Dating is a separate social tab, not a paid custom service. {NO_MINIMUM_HOURS_NOTE}.</Text>
      <Text style={ui.muted}>{MARKETPLACE_POLICY_NOTE}</Text>
      {!user.membershipActive ? <Text style={ui.muted}>Custom service listings are free. An active membership is required to send offers or accept bookings.</Text> : null}
      {customServices.map((service) => (
        <View key={service.id} style={ui.card}>
          <Text style={ui.h2}>{service.title}</Text>
          <Text>{service.description}</Text>
          <Text style={ui.muted}>
            {formatMoney(service.rateAmount, service.currency)} {service.rateType === "hourly" ? "/hr" : "flat"} · {service.categoryGroup}
          </Text>
          <Pressable
            style={ui.btnSecondary}
            onPress={() => {
              setCustomId(service.id);
              setCustomTitle(service.title);
              setCustomDescription(service.description);
              setCustomRateType(service.rateType);
              setCustomRateAmount(String(service.rateAmount));
              setCustomCurrency(service.currency);
              setCustomGroup(service.categoryGroup || CUSTOM_SERVICE_DEFAULT_GROUP);
            }}
          >
            <Text style={ui.btnSecondaryText}>Edit</Text>
          </Pressable>
          <Pressable
            style={ui.btnSecondary}
            onPress={async () => {
              try {
                const data = await api<{ user: SessionUser }>(`/api/users/me/custom-services/${service.id}`, { method: "DELETE" });
                setUser(data.user);
                setCustomServices((data.user.services || []).filter((item) => item.isCustom));
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not delete custom service");
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>Delete</Text>
          </Pressable>
        </View>
      ))}
      <TextInput style={ui.input} placeholder="Custom title" value={customTitle} onChangeText={setCustomTitle} />
      <TextInput style={ui.input} placeholder="Description" value={customDescription} onChangeText={setCustomDescription} />
      <ContactInfoWarning values={[customTitle, customDescription]} />
      <ProhibitedServicesWarning values={[customTitle, customDescription]} />
      <Pressable style={ui.btnSecondary} onPress={() => setCustomRateType(customRateType === "hourly" ? "flat" : "hourly")}>
        <Text style={ui.btnSecondaryText}>{customRateType === "hourly" ? "Hourly rate" : "Flat rate"}</Text>
      </Pressable>
      <TextInput style={ui.input} placeholder="Rate amount" keyboardType="numeric" value={customRateAmount} onChangeText={setCustomRateAmount} />
      <TextInput style={ui.input} placeholder="Currency" value={customCurrency} onChangeText={setCustomCurrency} autoCapitalize="characters" />
      <Text style={ui.muted}>Currency examples: {CURRENCIES.slice(0, 8).join(", ")}</Text>
      {CUSTOM_SERVICE_GROUPS.map((group) => (
        <Pressable key={group} style={ui.btnSecondary} onPress={() => setCustomGroup(group)}>
          <Text style={ui.btnSecondaryText}>{customGroup === group ? "✓ " : ""}{group}</Text>
        </Pressable>
      ))}
      <Pressable
        style={ui.btn}
        onPress={async () => {
          const blocked = contactInfoError(customTitle, customDescription) || prohibitedServicesError(customTitle, customDescription);
          if (blocked) {
            setError(blocked);
            return;
          }
          setError("");
          try {
            const payload = {
              title: customTitle,
              description: customDescription,
              rateType: customRateType,
              rateAmount: Number(customRateAmount),
              currency: customCurrency,
              categoryGroup: customGroup,
            };
            const data = customId
              ? await api<{ user: SessionUser }>(`/api/users/me/custom-services/${customId}`, {
                  method: "PATCH",
                  body: JSON.stringify(payload),
                })
              : await api<{ user: SessionUser }>("/api/users/me/custom-services", {
                  method: "POST",
                  body: JSON.stringify(payload),
                });
            setUser(data.user);
            setCustomServices((data.user.services || []).filter((service) => service.isCustom));
            setCustomId("");
            setCustomTitle("");
            setCustomDescription("");
            setCustomRateAmount("40");
            setCustomGroup(CUSTOM_SERVICE_DEFAULT_GROUP);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save custom service");
          }
        }}
      >
        <Text style={ui.btnText}>{customId ? "Update custom service" : "Add custom service"}</Text>
      </Pressable>
      <Text style={ui.h2}>Identity verification</Text>
      <Text style={ui.muted}>Submit a free selfie for admin review, or use Stripe Identity. A Verified badge appears only after an admin approves your photo, or after Stripe Identity completes.</Text>
      {saved ? <Text style={ui.muted}>{saved}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {user.verifiedBadge || verificationStatus?.status === "approved" ? <Text style={ui.badge}>Verified</Text> : verificationStatus?.status === "pending" ? (
        <>
          <Text style={ui.badge}>Pending admin review</Text>
          <Text style={ui.muted}>Your verification photo was submitted and is pending admin review.</Text>
        </>
      ) : (
        <>
          {verificationStatus?.status === "rejected" ? (
            <Text style={ui.error}>
              Your verification photo was not approved.{verificationStatus.rejectionReason ? ` Reason: ${verificationStatus.rejectionReason}.` : ""} Submit a new photo to try again.
            </Text>
          ) : null}
          <Text style={ui.h2}>{verificationStatus?.status === "rejected" ? "Submit a new verification photo" : "Submit verification photo"}</Text>
          <Text style={ui.muted}>Confirm an email or phone number, then take or upload a live selfie. An admin reviews the photo before a Verified badge is granted. No membership is required.</Text>
          <View style={ui.row}>
            <Pressable
              style={contactMethod === "email" ? ui.btn : ui.btnSecondary}
              onPress={() => {
                setContactMethod("email");
                setContactValue(user.email || "");
              }}
            >
              <Text style={contactMethod === "email" ? ui.btnText : ui.btnSecondaryText}>Email</Text>
            </Pressable>
            <Pressable
              style={contactMethod === "phone" ? ui.btn : ui.btnSecondary}
              onPress={() => {
                setContactMethod("phone");
                setContactValue("");
              }}
            >
              <Text style={contactMethod === "phone" ? ui.btnText : ui.btnSecondaryText}>Phone</Text>
            </Pressable>
          </View>
          <TextInput
            style={ui.input}
            value={contactValue}
            onChangeText={setContactValue}
            placeholder={contactMethod === "email" ? "Email" : "Phone number"}
            keyboardType={contactMethod === "email" ? "email-address" : "phone-pad"}
            autoCapitalize="none"
          />
          <Pressable
            style={ui.btnSecondary}
            onPress={async () => {
              setError("");
              try {
                const permission = await ImagePicker.requestCameraPermissionsAsync();
                if (!permission.granted) throw new Error("Camera permission is required for a live selfie");
                const result = await ImagePicker.launchCameraAsync({
                  mediaTypes: ["images"],
                  cameraType: ImagePicker.CameraType.front,
                  quality: 0.6,
                  base64: true,
                });
                const asset = result.canceled ? null : result.assets[0];
                if (!asset?.base64) return;
                setSelfiePreview(`data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not capture a selfie");
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>Take live selfie</Text>
          </Pressable>
          <Pressable
            style={ui.btnSecondary}
            onPress={async () => {
              setError("");
              try {
                const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
                if (!permission.granted) throw new Error("Photo library permission is required");
                const result = await ImagePicker.launchImageLibraryAsync({
                  mediaTypes: ["images"],
                  quality: 0.6,
                  base64: true,
                });
                const asset = result.canceled ? null : result.assets[0];
                if (!asset?.base64) return;
                setSelfiePreview(`data:${asset.mimeType || "image/jpeg"};base64,${asset.base64}`);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not read that selfie photo");
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>Upload selfie photo</Text>
          </Pressable>
          {selfiePreview ? <Image source={{ uri: selfiePreview }} style={{ width: 128, height: 128, borderRadius: 16 }} /> : null}
          <Pressable
            style={ui.btn}
            disabled={selfieBusy}
            onPress={async () => {
              setError("");
              setSaved("");
              if (!selfiePreview) {
                setError("Take or upload a live selfie to verify");
                return;
              }
              setSelfieBusy(true);
              try {
                const data = await api<{ verified: boolean; status: string; message?: string; user: SessionUser }>("/api/verification/selfie", {
                  method: "POST",
                  body: JSON.stringify({
                    contactMethod,
                    contactValue,
                    selfieDataUrl: selfiePreview,
                  }),
                });
                setUser(data.user);
                await refreshVerificationStatus();
                setSaved(data.message || "Your verification photo was submitted and is pending admin review.");
                setSelfiePreview("");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not submit selfie verification");
              } finally {
                setSelfieBusy(false);
              }
            }}
          >
            <Text style={ui.btnText}>{selfieBusy ? "Submitting…" : verificationStatus?.status === "rejected" ? "Submit a new verification photo" : "Submit verification photo"}</Text>
          </Pressable>
          <Text style={ui.h2}>Verify with Stripe Identity</Text>
          <Text style={ui.muted}>Use Stripe Identity as an alternative document check.</Text>
          <Pressable
            style={ui.btnSecondary}
            disabled={stripeBusy}
            onPress={async () => {
              setError("");
              setSaved("");
              setStripeBusy(true);
              try {
                const data = await api<{ simulated: boolean; url?: string; user?: SessionUser }>("/api/verification/stripe-identity", { method: "POST" });
                if (data.url) await Linking.openURL(data.url);
                if (data.user) setUser(data.user);
                if (!data.url) setSaved("Identity verification started");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not start identity verification");
              } finally {
                setStripeBusy(false);
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>{stripeBusy ? "Starting Stripe Identity…" : "Verify with Stripe Identity"}</Text>
          </Pressable>
        </>
      )}
      <Pressable
        style={ui.btnSecondary}
        disabled={refreshingIdentity}
        onPress={async () => {
          setError("");
          setSaved("");
          setRefreshingIdentity(true);
          try {
            const data = await api<{ user: SessionUser }>("/api/verification/stripe-identity/sync", { method: "POST" });
            setUser(data.user);
            await refreshVerificationStatus();
            setSaved(data.user.verifiedBadge ? "Verification status refreshed" : "Verification is not complete yet");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not refresh verification status");
          } finally {
            setRefreshingIdentity(false);
          }
        }}
      >
        <Text style={ui.btnSecondaryText}>{refreshingIdentity ? "Refreshing…" : "Refresh verification status"}</Text>
      </Pressable>
      {user.offerServices ? (
        <>
          <Text style={ui.h2}>Background check</Text>
          <Text style={ui.muted}>Optional Checkr background check for workers. This check is worker-only.</Text>
          {user.backgroundCheckedBadge ? <Text style={ui.badge}>Background Checked (Checkr, worker-only)</Text> : (
            <Pressable
              style={ui.btn}
              onPress={async () => {
                setError("");
                try {
                  const data = await api<{ simulated: boolean; invitationUrl?: string; user?: SessionUser }>("/api/verification/background-check", { method: "POST" });
                  if (data.invitationUrl) await Linking.openURL(data.invitationUrl);
                  if (data.user) setUser(data.user);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not start background check");
                }
              }}
            >
              <Text style={ui.btnText}>Start optional background check</Text>
            </Pressable>
          )}
        </>
      ) : null}
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Terms")}>
        <Text style={ui.btnSecondaryText}>Terms of Service</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Guidelines")}>
        <Text style={ui.btnSecondaryText}>Community Guidelines</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Privacy")}>
        <Text style={ui.btnSecondaryText}>Privacy Policy</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Safety")}>
        <Text style={ui.btnSecondaryText}>Payment Protection & Safety</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("MyJobs")}>
        <Text style={ui.btnSecondaryText}>My bookings</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Favorites")}>
        <Text style={ui.btnSecondaryText}>Favorites</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("CustomRequests")}>
        <Text style={ui.btnSecondaryText}>Custom Requests</Text>
      </Pressable>
      <Pressable style={ui.btn} onPress={() => navigation.navigate("PostCustomRequest")}>
        <Text style={ui.btnText}>Post Custom Job</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => void logout()}>
        <Text style={ui.btnSecondaryText}>Sign out</Text>
      </Pressable>
      <View style={ui.card}>
        <Text style={ui.h2}>Danger Zone — Delete Account</Text>
        <Text style={ui.muted}>Deleting your account cancels any active $0.99 USD/month membership, permanently removes your account and listings, and signs you out. You cannot delete an account while you have active jobs, open disputes, or unsettled Protected Payments.</Text>
        {deleteError ? <Text style={ui.error}>{deleteError}</Text> : null}
        <TextInput style={ui.input} secureTextEntry value={deletePassword} onChangeText={setDeletePassword} placeholder="Current password" />
        <TextInput style={ui.input} autoCapitalize="characters" value={deleteConfirmation} onChangeText={setDeleteConfirmation} placeholder="Type DELETE to confirm" />
        <Pressable
          style={ui.btn}
          onPress={async () => {
            setDeleteError("");
            if (deleteConfirmation !== "DELETE") {
              setDeleteError("Type DELETE to confirm account deletion");
              return;
            }
            setDeleting(true);
            try {
              await api("/api/auth/delete-account", {
                method: "POST",
                body: JSON.stringify({ password: deletePassword, confirmation: deleteConfirmation }),
              });
              await AsyncStorage.setItem("bunny_account_deleted", "1");
              await logout();
              navigation.navigate("Home", { screen: "Browse" });
            } catch (err) {
              setDeleteError(err instanceof Error ? err.message : "Could not delete account");
            } finally {
              setDeleting(false);
            }
          }}
        >
          <Text style={ui.btnText}>{deleting ? "Deleting…" : "Delete Account"}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
