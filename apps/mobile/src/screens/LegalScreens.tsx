import { ScrollView, Text } from "react-native";
import { CUSTOM_JOB_POLICY_NOTE, PROHIBITED_SERVICES_NOTE } from "@bunny/shared";
import { useMembershipPrice } from "../lib/membershipPrice";
import { ui } from "./ui";

export function TermsScreen() {
  const { priceUsd, priceUsdWithTax } = useMembershipPrice();
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Terms of Service</Text>
      <Text>Bunny is a marketplace that connects independent helpers and hirers. Helpers are independent contractors, not Bunny employees.</Text>
      <Text style={ui.h2}>Membership</Text>
      <Text>Membership is {priceUsdWithTax} and renews automatically until you cancel from the Membership screen. The {priceUsd} base price does not include applicable taxes.</Text>
      <Text style={ui.h2}>Protected Payment</Text>
      <Text>Booking payments are held until you approve. The helper checks in with the arrival PIN, uploads proof photos, and the hirer has 48 hours to sign off.</Text>
      <Text style={ui.h2}>Cancellations and no-shows</Text>
      <Text>If a helper declines, cancels, or is a no-show before PIN check-in, the held payment is refunded.</Text>
      <Text style={ui.h2}>Disputes</Text>
      <Text>A hirer can freeze the Protected Payment. Bunny reviews the booking and can release payment, issue a partial refund, or refund the hirer in full.</Text>
      <Text style={ui.h2}>Allowed services</Text>
      <Text>Dating is a separate social tab for meeting people. It is not part of paid Jobs or Custom Requests. See Community Guidelines for Dating photo and conduct rules.</Text>
      <Text style={ui.h2}>Acceptable use</Text>
      <Text>Do not use Bunny for illegal work, harassment, or fraud. See Community Guidelines for what you can post.</Text>
    </ScrollView>
  );
}

export function GuidelinesScreen() {
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Community Guidelines</Text>
      <Text>Bunny is a local-help marketplace for lawful, everyday jobs. These guidelines apply to category listings, custom services, custom job requests, bookings, profiles, and messages.</Text>
      <Text style={ui.h2}>What you can post</Text>
      <Text>You may offer or request listed job categories. Custom jobs may cover one-off lawful help that does not fit a listed category.</Text>
      <Text>{CUSTOM_JOB_POLICY_NOTE}</Text>
      <Text>Dating is strictly its own social tab. Do not post paid dating jobs, paid coffee dates, paid dinner dates, or paid dating custom requests.</Text>
      <Text style={ui.h2}>What is not allowed</Text>
      <Text>{PROHIBITED_SERVICES_NOTE} Do not use a listed category or a custom job to disguise adult, erotic, or sexual services.</Text>
      <Text>Do not use Bunny for illegal work, harassment, fraud, or sharing contact details or outside payment links before a booking is protected in the app.</Text>
      <Text>Dating photos must be safe for work. Do not upload nudity, explicit content, or photos of anyone under 18.</Text>
    </ScrollView>
  );
}

export function PrivacyScreen() {
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Privacy Policy</Text>
      <Text>Bunny collects account, booking, payment, message, and photo records needed to run the marketplace. Stripe processes card and bank payments. Bunny stores masked payment metadata only. Helpers may submit Quick Selfie Verification with an email or phone number and a live selfie, or complete Stripe Identity, and may complete an optional Checkr background check. Selfie photos are stored for admin review and are not used as profile photos. A Verified badge is granted only after an admin approves the submitted photo, or after Stripe Identity completes.</Text>
      <Text>We use this information to verify email, process payments, send booking notifications, and resolve disputes. We do not sell personal information.</Text>
      <Text style={ui.h2}>Photo retention</Text>
      <Text>Completion proof and dispute photos are kept only for the minimum 180-day payment and dispute window, or longer while a dispute or legal hold is active. After that window ends and no legal hold remains, Bunny purges the photos.</Text>
      <Text>You can delete your account directly from Profile settings. Deletion cancels any active membership, removes listings, and wipes personal details.</Text>
    </ScrollView>
  );
}

export function SafetyScreen() {
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Payment Protection & Safety</Text>
      <Text>Protected Payment holds the job amount until the hirer approves. Helpers remain independent contractors.</Text>
      <Text>The helper checks in with the arrival PIN, uploads completion proof, and the hirer has 48 hours to sign off or report an issue. A no-show before check-in is refunded. Disputes freeze payment until the owner resolves them.</Text>
      <Text>See Community Guidelines for Dating photo and conduct rules.</Text>
    </ScrollView>
  );
}
