import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { usePlatformControls } from "./lib/platformControls";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { CategoryPage } from "./pages/CategoryPage";
import { HelperPage } from "./pages/HelperPage";
import { JobDetailPage } from "./pages/JobDetailPage";
import { LoginPage, SignupPage } from "./pages/AuthPages";
import { OAuthCallbackPage } from "./pages/OAuthCallbackPage";
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from "./pages/AccountPages";
import { GuidelinesPage, PrivacyPage, SafetyPage, TermsPage } from "./pages/LegalPages";
import { MembershipPage } from "./pages/MembershipPage";
import { ProfilePage } from "./pages/ProfilePage";
import { WalletPage } from "./pages/WalletPage";
import { AdminControlCenter } from "./pages/AdminControlCenter";
import { MyJobsPage } from "./pages/MyJobsPage";
import { PublicProfilePage } from "./pages/PublicProfilePage";
import { CustomRequestsPage } from "./pages/CustomRequestsPage";
import { CustomRequestFormPage } from "./pages/CustomRequestFormPage";
import { CustomRequestDetailPage } from "./pages/CustomRequestDetailPage";
import { FavoritesPage } from "./pages/FavoritesPage";
import { JobBoardPage } from "./pages/JobBoardPage";
import { DatingPage, DatingProfilePage } from "./pages/DatingPage";
import { DatingChatPage } from "./pages/DatingChatPage";
import { SettingsPage } from "./pages/SettingsPage";
import { PartnersPage } from "./pages/PartnersPage";
import { OfferHelpFormPage } from "./pages/OfferHelpFormPage";
import { useParams } from "react-router-dom";
import { MarketplacePage } from "./pages/MarketplacePage";
import { MarketplaceSellPage } from "./pages/MarketplaceSellPage";
import { MarketplaceDetailPage } from "./pages/MarketplaceDetailPage";
import { MarketplaceMinePage } from "./pages/MarketplaceMinePage";
import { MarketplaceSavedPage } from "./pages/MarketplaceSavedPage";

function DatingGate({ children }: { children: ReactNode }) {
  const { datingEnabled, loaded } = usePlatformControls();
  if (!loaded) return null;
  if (!datingEnabled) return <Navigate to="/" replace />;
  return children;
}

function DatingProfileRoute() {
  const { userId } = useParams();
  return (
    <DatingGate>
      <DatingProfilePage userId={userId || ""} />
    </DatingGate>
  );
}

function DatingChatRoute() {
  return (
    <DatingGate>
      <DatingChatPage />
    </DatingGate>
  );
}

function DatingHomeRoute() {
  return (
    <DatingGate>
      <DatingPage />
    </DatingGate>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/dating" element={<DatingHomeRoute />} />
        <Route path="/dating/chat/:userId" element={<DatingChatRoute />} />
        <Route path="/dating/:userId" element={<DatingProfileRoute />} />
        <Route path="/categories/dating" element={<DatingHomeRoute />} />
        <Route path="/categories/:slug" element={<CategoryPage />} />
        <Route path="/helpers/:id" element={<HelperPage />} />
        <Route path="/jobs/:id" element={<JobDetailPage />} />
        <Route path="/jobs" element={<Navigate to="/" replace />} />
        <Route path="/post" element={<Navigate to="/custom-requests/new" replace />} />
        <Route path="/job-board" element={<JobBoardPage />} />
        <Route path="/marketplace" element={<MarketplacePage />} />
        <Route path="/marketplace/sell" element={<MarketplaceSellPage />} />
        <Route path="/marketplace/mine" element={<MarketplaceMinePage />} />
        <Route path="/marketplace/saved" element={<MarketplaceSavedPage />} />
        <Route path="/marketplace/:id" element={<MarketplaceDetailPage />} />
        <Route path="/custom-requests" element={<CustomRequestsPage />} />
        <Route path="/custom-requests/new" element={<CustomRequestFormPage />} />
        <Route path="/custom-requests/offer" element={<OfferHelpFormPage />} />
        <Route path="/custom-requests/:id/edit" element={<CustomRequestFormPage />} />
        <Route path="/custom-requests/:id" element={<CustomRequestDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/guidelines" element={<GuidelinesPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/safety" element={<SafetyPage />} />
        <Route path="/membership" element={<MembershipPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/partners" element={<PartnersPage />} />
        <Route path="/people/:id" element={<PublicProfilePage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/admin" element={<AdminControlCenter />} />
        <Route path="/my-jobs" element={<MyJobsPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
