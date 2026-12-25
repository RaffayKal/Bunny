import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, Text, View } from "react-native";
import { AuthProvider, useAuth } from "./src/lib/auth";
import { api } from "./src/lib/api";
import type { SessionUser } from "@bunny/shared";
import { colors } from "./src/theme";
import { JobsScreen } from "./src/screens/JobsScreen";
import { CategoryScreen } from "./src/screens/CategoryScreen";
import { HelperScreen } from "./src/screens/HelperScreen";
import { JobDetailScreen } from "./src/screens/JobDetailScreen";
import { MembershipScreen } from "./src/screens/MembershipScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { WalletScreen } from "./src/screens/WalletScreen";
import { AdminScreen } from "./src/screens/AdminScreen";
import { LoginScreen, SignupScreen } from "./src/screens/AuthScreens";
import { ForgotPasswordScreen, ResetPasswordScreen, VerifyEmailScreen } from "./src/screens/AccountScreens";
import { GuidelinesScreen, PrivacyScreen, SafetyScreen, TermsScreen } from "./src/screens/LegalScreens";
import { MyJobsScreen } from "./src/screens/MyJobsScreen";
import { CustomRequestsScreen } from "./src/screens/CustomRequestsScreen";
import { CustomRequestDetailScreen } from "./src/screens/CustomRequestDetailScreen";
import { PostCustomRequestScreen } from "./src/screens/PostCustomRequestScreen";
import { FavoritesScreen } from "./src/screens/FavoritesScreen";
import { JobBoardScreen } from "./src/screens/JobBoardScreen";
import { DatingScreen } from "./src/screens/DatingScreen";
import { DatingChatScreen } from "./src/screens/DatingChatScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { HelpOfferFormScreen } from "./src/screens/HelpOfferFormScreen";
import { PartnersScreen } from "./src/screens/PartnersScreen";
import {
  MarketplaceDetailScreen,
  MarketplaceMineScreen,
  MarketplaceSavedScreen,
  MarketplaceScreen,
  MarketplaceSellScreen,
} from "./src/screens/MarketplaceScreens";
import { useAvailabilityAlerts } from "./src/screens/AvailabilityAlerts";
import { BunnyAssistant } from "./src/screens/BunnyAssistant";
import { navigationRef } from "./src/lib/navigation";

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function Tabs() {
  const { user } = useAuth();
  const { items: alerts } = useAvailabilityAlerts();
  const jobAlertCount = alerts.filter((item) => item.type === "offer").length;
  const serviceAlertCount = alerts.filter((item) => item.type !== "offer").length;
  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        tabBarActiveTintColor: colors.forest,
        tabBarStyle: { backgroundColor: colors.card },
      }}
    >
      <Tab.Screen name="Browse" component={JobsScreen} options={{ title: "Bunny · Jobs & Dating", tabBarBadge: alerts.length > 0 ? alerts.length : undefined }} />
      <Tab.Screen name="DatingTab" component={DatingScreen} options={{ title: "Dating" }} />
      <Tab.Screen name="Marketplace" component={MarketplaceScreen} options={{ title: "Marketplace" }} />
      <Tab.Screen name="JobBoard" component={JobBoardScreen} options={{ title: "Job Board", tabBarBadge: jobAlertCount > 0 ? jobAlertCount : undefined }} />
      <Tab.Screen name="Custom" component={CustomRequestsScreen} options={{ title: "Custom Requests", tabBarBadge: jobAlertCount > 0 ? jobAlertCount : undefined }} />
      <Tab.Screen name="Member" component={MembershipScreen} options={{ title: "Membership" }} />
      <Tab.Screen name="Wallet" component={WalletScreen} options={{ title: "Wallet" }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: "Profile", tabBarBadge: serviceAlertCount > 0 ? serviceAlertCount : undefined }} />
      {user?.isAdmin ? <Tab.Screen name="Admin" component={AdminScreen} options={{ title: "Command Center" }} /> : null}
    </Tab.Navigator>
  );
}

function Root() {
  const { loading, applySession } = useAuth();
  const [banner, setBanner] = useState("");

  useEffect(() => {
    async function handleUrl(url: string | null | undefined) {
      if (!url) return;
      try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get("code");
        if (!code || !url.includes("oauth/callback")) return;
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/oauth/exchange", {
          method: "POST",
          body: JSON.stringify({ code }),
        });
        await applySession(data.token, data.user);
      } catch {
        // The sign-in screen shows provider errors after the browser returns.
      }
    }
    void Linking.getInitialURL().then((url) => void handleUrl(url));
    const sub = Linking.addEventListener("url", ({ url }) => void handleUrl(url));
    return () => sub.remove();
  }, [applySession]);

  useEffect(() => {
    const refresh = () => {
      void api<{ announcementBanner?: string }>("/api/meta")
        .then((data) => setBanner(data.announcementBanner || ""))
        .catch(() => setBanner(""));
    };
    refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper }}>
        <ActivityIndicator color={colors.forest} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
      {banner ? (
        <View style={{ backgroundColor: "#e11d74", paddingHorizontal: 16, paddingVertical: 10 }}>
          <Text style={{ color: "white", fontWeight: "700", textAlign: "center" }}>{banner}</Text>
        </View>
      ) : null}
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.paper } }}>
      <Stack.Screen name="Home" component={Tabs} options={{ headerShown: false }} />
      <Stack.Screen name="Category" component={CategoryScreen} options={{ title: "Helpers" }} />
      <Stack.Screen name="Dating" component={DatingScreen} options={{ title: "Dating" }} />
      <Stack.Screen name="DatingChat" component={DatingChatScreen} options={{ title: "Private chat" }} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Account Settings" }} />
      <Stack.Screen name="HelpOfferForm" component={HelpOfferFormScreen} options={{ title: "Offer Help" }} />
      <Stack.Screen name="Partners" component={PartnersScreen} options={{ title: "Advertise / Partners" }} />
      <Stack.Screen name="Helper" component={HelperScreen} options={{ title: "Book Helper" }} />
      <Stack.Screen name="JobDetail" component={JobDetailScreen} options={{ title: "Booking" }} />
      <Stack.Screen name="MyJobs" component={MyJobsScreen} options={{ title: "My bookings" }} />
      <Stack.Screen name="Favorites" component={FavoritesScreen} options={{ title: "Favorites" }} />
      <Stack.Screen name="CustomRequests" component={CustomRequestsScreen} options={{ title: "Custom Requests" }} />
      <Stack.Screen name="CustomRequestDetail" component={CustomRequestDetailScreen} options={{ title: "Custom Request" }} />
      <Stack.Screen name="PostCustomRequest" component={PostCustomRequestScreen} options={{ title: "Post Custom Job" }} />
      <Stack.Screen name="MarketplaceSell" component={MarketplaceSellScreen} options={{ title: "Sell an Item" }} />
      <Stack.Screen name="MarketplaceDetail" component={MarketplaceDetailScreen} options={{ title: "Listing" }} />
      <Stack.Screen name="MarketplaceMine" component={MarketplaceMineScreen} options={{ title: "My Listings" }} />
      <Stack.Screen name="MarketplaceSaved" component={MarketplaceSavedScreen} options={{ title: "Saved Items" }} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Signup" component={SignupScreen} options={{ title: "Join Bunny" }} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ title: "Forgot password" }} />
      <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} options={{ title: "Reset password" }} />
      <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} options={{ title: "Verify email" }} />
      <Stack.Screen name="Terms" component={TermsScreen} options={{ title: "Terms of Service" }} />
      <Stack.Screen name="Guidelines" component={GuidelinesScreen} options={{ title: "Community Guidelines" }} />
      <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: "Privacy Policy" }} />
      <Stack.Screen name="Safety" component={SafetyScreen} options={{ title: "Payment Protection & Safety" }} />
    </Stack.Navigator>
      <BunnyAssistant />
    </View>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <NavigationContainer ref={navigationRef}>
        <StatusBar style="dark" />
        <Root />
      </NavigationContainer>
    </AuthProvider>
  );
}
