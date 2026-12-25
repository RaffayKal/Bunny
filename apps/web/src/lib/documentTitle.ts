const HOME_TITLE = "Bunny — Need someone?";

const EXACT_TITLES: Record<string, string> = {
  "/": HOME_TITLE,
  "/dating": "Dating — Bunny",
  "/marketplace": "Marketplace — Bunny",
  "/marketplace/sell": "Sell an Item — Bunny",
  "/marketplace/mine": "My Listings — Bunny",
  "/marketplace/saved": "Saved Items — Bunny",
  "/job-board": "Job Board — Bunny",
  "/custom-requests": "Custom Requests — Bunny",
  "/custom-requests/new": "Post a Custom Job — Bunny",
  "/login": "Sign In — Bunny",
  "/signup": "Sign Up — Bunny",
  "/oauth/callback": "Signing In — Bunny",
  "/forgot-password": "Forgot Password — Bunny",
  "/reset-password": "Reset Password — Bunny",
  "/verify-email": "Verify Email — Bunny",
  "/terms": "Terms of Service — Bunny",
  "/guidelines": "Community Guidelines — Bunny",
  "/privacy": "Privacy Policy — Bunny",
  "/safety": "Safety — Bunny",
  "/membership": "Membership — Bunny",
  "/profile": "Profile — Bunny",
  "/settings": "Account Settings — Bunny",
  "/partners": "Advertise / Partners — Bunny",
  "/advertise": "Advertise / Partners — Bunny",
  "/help-offers/new": "Post Help Offered — Bunny",
  "/wallet": "Wallet — Bunny",
  "/admin": "Command Center — Bunny",
  "/my-jobs": "My Bookings — Bunny",
  "/favorites": "Favorites — Bunny",
};

export function titleForPath(pathname: string) {
  if (EXACT_TITLES[pathname]) return EXACT_TITLES[pathname];
  if (pathname.startsWith("/dating/chat/")) return "Dating Chat — Bunny";
  if (pathname.startsWith("/dating/")) return "Dating Profile — Bunny";
  if (pathname.startsWith("/help-offers/")) return "Help Offered — Bunny";
  if (pathname.startsWith("/marketplace/")) return "Marketplace Listing — Bunny";
  if (pathname.startsWith("/categories/")) return "Category — Bunny";
  if (pathname.startsWith("/helpers/")) return "Helper — Bunny";
  if (pathname.startsWith("/jobs/")) return "Booking — Bunny";
  if (pathname.startsWith("/custom-requests/") && pathname.endsWith("/edit")) return "Edit Custom Job — Bunny";
  if (pathname.startsWith("/custom-requests/")) return "Custom Request — Bunny";
  if (pathname.startsWith("/people/")) return "Profile — Bunny";
  return HOME_TITLE;
}

export function setDocumentTitle(title: string) {
  document.title = title;
}
