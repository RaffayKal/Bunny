import { Link } from "react-router-dom";
import { CUSTOM_JOB_POLICY_NOTE, PROHIBITED_SERVICES_NOTE } from "@bunny/shared";
import { useMembershipPrice } from "../lib/membershipPrice";

export function TermsPage() {
  const { priceUsd, priceUsdWithTax } = useMembershipPrice();
  return (
    <article className="card legal">
      <h1>Terms of Service</h1>
      <p className="muted">Last updated December 25, 2026</p>
      <p>Bunny is a marketplace that connects independent helpers and hirers for local jobs. Helpers are independent contractors, not Bunny employees. Bunny does not employ helpers, set their hours, or supervise how they perform work.</p>
      <h2>Membership</h2>
      <p>Hirers and helpers need an active Bunny membership to book, offer services, or message. Membership is {priceUsdWithTax} and renews automatically until you cancel. The {priceUsd} base price does not include applicable taxes. Stripe Tax is added exclusively at checkout. You can cancel from the Membership page. Cancellation stops future renewals. The current paid period stays active until it ends.</p>
      <h2>Bookings and Protected Payment</h2>
      <p>When a hirer books a helper, Bunny places the agreed amount in Protected Payment. The payment is held until you approve. The helper checks in with the arrival PIN, uploads completion proof photos, and the hirer has a 48-hour sign-off window to approve and release payment.</p>
      <h2>Cancellations, no-shows, and refunds</h2>
      <p>If a helper declines, cancels, or is reported as a no-show before PIN check-in, the held payment is refunded to the hirer. Hirer cancellations do not penalize the helper. After work is underway, refunds are handled through the dispute process.</p>
      <h2>Disputes</h2>
      <p>A hirer can report an issue and freeze the Protected Payment. Bunny reviews photos, messages, and booking records, then releases payment, issues a partial refund, or refunds the hirer in full.</p>
      <h2>Allowed services</h2>
      <p>Bunny lists everyday local and remote help, plus a Marketplace for buying and selling. Dating is a separate social tab for meeting people. It is not part of paid Jobs or Custom Requests. See the <Link to="/guidelines">Community Guidelines</Link> for Dating photo and conduct rules.</p>
      <p>Custom jobs may cover one-off local help that does not fit a listed category. Dating meetups are not posted as paid jobs or custom requests. See the <Link to="/guidelines">Community Guidelines</Link> for posting rules.</p>
      <h2>Acceptable use</h2>
      <p>Do not use Bunny for illegal work, harassment, or fraud. See the <Link to="/guidelines">Community Guidelines</Link> for what you can post. Bunny may suspend accounts that break these terms.</p>
      <p><Link to="/guidelines">Community Guidelines</Link> · <Link to="/privacy">Privacy Policy</Link> · <Link to="/safety">Payment Protection & Safety</Link></p>
    </article>
  );
}

export function GuidelinesPage() {
  return (
    <article className="card legal">
      <h1>Community Guidelines</h1>
      <p className="muted">Last updated December 25, 2026</p>
      <p>Bunny is a local-help marketplace for lawful, everyday jobs. These guidelines apply to category listings, custom services, custom job requests, bookings, profiles, Dating, and messages.</p>
      <h2>What you can post</h2>
      <p>You may offer or request listed job categories. Custom jobs may also cover one-off lawful help that does not fit a listed category.</p>
      <p>{CUSTOM_JOB_POLICY_NOTE}</p>
      <h2>Dating</h2>
      <p>Dating is strictly its own social tab. Use Dating to create a profile, browse, like, match, and chat. Do not post paid dating jobs, paid coffee dates, paid dinner dates, or paid dating custom requests. Dating is not a Jobs category and is not a Custom Request category.</p>
      <h2>What is not allowed</h2>
      <p>{PROHIBITED_SERVICES_NOTE} Do not post, offer, request, or message about adult services, erotic services, sexual services, escort services of a sexual nature, or prostitution. Do not use a listed category or a custom job to disguise that activity.</p>
      <p>Dating photos must be safe for work. Do not upload nudity, explicit content, or photos of anyone under 18. Intro notes must stay respectful and non-sexual. Bunny may hide reported or blocked Dating profiles and photos.</p>
      <p>Do not use Bunny for illegal work, harassment, fraud, or sharing phone numbers, emails, or outside payment links before a booking is protected in the app. Marketplace buyers and sellers must meet and pay in person after inspecting the item. Do not ask for deposits, gift cards, wire transfers, crypto, or off-app prepayments.</p>
      <h2>Enforcement</h2>
      <p>Bunny may hide listings, cancel jobs, freeze Protected Payments, or suspend accounts that break these guidelines or the Terms of Service.</p>
      <p><Link to="/terms">Terms of Service</Link> · <Link to="/privacy">Privacy Policy</Link> · <Link to="/safety">Payment Protection & Safety</Link></p>
    </article>
  );
}

export function PrivacyPage() {
  return (
    <article className="card legal">
      <h1>Privacy Policy</h1>
      <p className="muted">Last updated December 25, 2026</p>
      <p>Bunny collects the account details you provide, including name, email, country, city, and postal code, plus booking, payment, message, Dating profile, age, and photo records needed to run the marketplace. Dating is for adults 18 and older.</p>
      <h2>How we use information</h2>
      <p>We use this information to create accounts, verify email, process membership and booking payments, hold Protected Payments until approval, send booking notifications, prevent fraud, and provide support.</p>
      <h2>Payments and identity</h2>
      <p>Card, bank, and Cash App Pay details are handled by Stripe. Bunny stores masked payment metadata such as brand and last 4 digits. Helpers may submit Quick Selfie Verification with an email or phone number and a live selfie, or complete Stripe Identity verification, to receive a Verified badge. Selfie photos are stored for admin review and are not used as profile photos. A Verified badge is granted only after an admin approves the submitted photo, or after Stripe Identity completes. Helpers may also complete an optional Checkr background check to receive a Background Checked badge.</p>
      <h2>Sharing</h2>
      <p>Hirers and helpers see the profile and booking details needed to complete a job. We share payment data with Stripe to process charges and payouts. We do not sell personal information.</p>
      <h2>Photo retention</h2>
      <p>Completion proof and dispute photos are kept only for the minimum payment and dispute window needed to handle card chargebacks and booking disputes. By default that window is 180 days from upload. Photos stay longer only while a dispute or legal hold is active. After the retention window ends and no legal hold remains, Bunny purges the photos. Removing a photo from a booking hides it from users and does not shorten this retention period.</p>
      <h2>Retention and contact</h2>
      <p>We keep account and booking records while the account is active and as needed for disputes, taxes, and legal obligations. You can delete your account directly from Profile settings. Deletion cancels any active membership, removes listings, and wipes personal details. Bunny may keep completed payment, dispute, and photo records when tax, chargeback, or the 180-day photo-retention window still requires them. Accounts with active jobs, open disputes, or unsettled Protected Payments cannot be deleted until those are finished.</p>
      <p><Link to="/terms">Terms of Service</Link> · <Link to="/guidelines">Community Guidelines</Link> · <Link to="/safety">Payment Protection & Safety</Link></p>
    </article>
  );
}

export function SafetyPage() {
  return (
    <article className="card legal">
      <h1>Payment Protection & Safety Policy</h1>
      <p className="muted">Last updated December 25, 2026</p>
      <p>Bunny uses Protected Payment for job bookings. The hirer’s payment is held until you approve. Bunny is a marketplace, not the helper’s employer, and helpers remain independent contractors.</p>
      <h2>How Protected Payment works</h2>
      <ol>
        <li>The hirer books a helper and the agreed amount is held.</li>
        <li>The helper accepts and receives a 4-digit arrival PIN known to the hirer.</li>
        <li>On arrival the helper enters the PIN.</li>
        <li>The helper uploads completion proof photos and a note.</li>
        <li>The hirer has 48 hours to inspect the work and approve release, or report an issue.</li>
      </ol>
      <h2>Refunds and no-shows</h2>
      <p>If the helper does not arrive and the hirer reports a no-show before PIN check-in, the held payment is refunded. Helper cancellations before the job starts are also refunded.</p>
      <h2>Disputes</h2>
      <p>Reporting an issue freezes the Protected Payment. Both sides can share photos and messages. The Bunny owner reviews the booking and can release payment, refund part of the amount, or refund the hirer in full.</p>
      <h2>Marketplace item sales</h2>
      <p>Local Marketplace pickups can be paid in person after inspecting the item. Never send deposits, gift cards, wire transfers, crypto, or off-app prepayments. When a buyer and seller agree to meet, Bunny creates a 4-digit handoff PIN. The seller enters that PIN after the in-person exchange to record a verified sale.</p>
      <p>For shipped items, or whenever a buyer chooses Bunny Protection, the buyer pays through Bunny and the amount is held until delivery or verified handoff. The seller can add tracking, the buyer can confirm receipt and release payout, and an open dispute freezes the payment. Listing and seller fees stay $0.</p>
      <h2>Safety</h2>
      <p>Meet in appropriate places, keep communication in Bunny, and do not share full bank or card numbers in chat. Report unsafe behavior through a dispute or by contacting the owner. Report Marketplace scam attempts from the listing so photos stay on legal hold during review.</p>
      <p>Dating stays on its own social tab and is not booked as a paid job. Meet in appropriate public places. See the <Link to="/guidelines">Community Guidelines</Link> for Dating photo and conduct rules.</p>
      <p><Link to="/terms">Terms of Service</Link> · <Link to="/guidelines">Community Guidelines</Link> · <Link to="/privacy">Privacy Policy</Link></p>
    </article>
  );
}
