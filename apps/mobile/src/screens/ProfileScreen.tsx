import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CATEGORY_GROUPS, CURRENCIES, CUSTOM_SERVICE_DEFAULT_GROUP, CUSTOM_SERVICE_GROUPS, MARKETPLACE_CONTENT_BLOCKED_MESSAGE, MARKETPLACE_POLICY_NOTE, NO_MINIMUM_HOURS_NOTE, contactInfoError, datingContactInfoError, findAdvertisingSpam, currencyForCountry, formatMoney, prohibitedServicesError, type CategorySummary, type HelperServiceDto, type SessionUser } from "@bunny/shared";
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
  const { items: alerts, dismiss, dismissAll } = useAvailabilityAlerts();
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

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(data.categories || []));
  }, []);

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
  }, [user]);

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
      <AvailabilityAlerts items={alerts.filter((item) => item.type !== "offer")} membershipActive={user.membershipActive} navigation={navigation} onDismiss={(id) => void dismiss(id)} onDismissAll={() => void dismissAll()} />
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Settings")}>
        <Text style={ui.btnSecondaryText}>Account Settings</Text>
      </Pressable>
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

      <Text style={ui.h2}>Offer Services</Text>
      <Text style={ui.muted}>Pick categories, set hourly or flat rates in {user.currency}, and describe your experience. {NO_MINIMUM_HOURS_NOTE}.</Text>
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
                  else next[category.name] = { rateType: "hourly", rateAmount: "30", experience: "" };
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
      <Text style={ui.muted}>Add a custom title, description, rate, currency, and optional category group. Custom services may include dating meetups. {NO_MINIMUM_HOURS_NOTE}.</Text>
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
      <Text style={ui.muted}>Complete Stripe Identity to receive a Verified badge. Local test mode simulates verification when Stripe is not configured.</Text>
      {user.verifiedBadge ? <Text style={ui.badge}>Verified</Text> : (
        <Pressable
          style={ui.btn}
          onPress={async () => {
            setError("");
            try {
              const data = await api<{ simulated: boolean; url?: string; user?: SessionUser }>("/api/verification/stripe-identity", { method: "POST" });
              if (data.user) setUser(data.user);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not start identity verification");
            }
          }}
        >
          <Text style={ui.btnText}>Verify with Stripe Identity</Text>
        </Pressable>
      )}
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
