export const DATING_PHOTO_LIMIT = 6;
export const DATING_PHOTO_MAX_BYTES = 4_500_000;
export const DATING_PHOTO_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"] as const;
export const DATING_INTRO_NOTE_MAX = 140;
export const DATING_INACTIVE_HIDE_DAYS = 30;

export const DATING_INTENT_TAGS = [
  "Coffee / Casual Date",
  "Long-Term Dating",
  "Activity Date",
  "Friends First",
] as const;
export type DatingIntentTag = (typeof DATING_INTENT_TAGS)[number];

export const DATING_PHOTO_GUIDELINES =
  "Upload up to 6 photos. JPEG, PNG, or WebP, each under 4.5 MB.";

export const DATING_MEMBERSHIP_NOTE =
  "Create a profile, browse, like, and see who liked you for free. Matches open a private chat. Sending messages uses the $0.99/month membership.";

export const DATING_CHAT_MEMBERSHIP_NOTE =
  "You can open this private chat for free. Sending messages needs an active Bunny membership ($0.99 USD/month + applicable taxes).";

export function isDatingIntentTag(value: string): value is DatingIntentTag {
  return (DATING_INTENT_TAGS as readonly string[]).includes(value);
}

export function datingActivityLabel(lastActiveAt: string | Date | null | undefined, now = Date.now()) {
  if (!lastActiveAt) return "Active a while ago";
  const then = new Date(lastActiveAt).getTime();
  if (Number.isNaN(then)) return "Active a while ago";
  const hours = (now - then) / 3_600_000;
  if (hours < 24) return "Active recently";
  if (hours < 72) return "Active this week";
  if (hours < 24 * 14) return "Active this month";
  return "Active a while ago";
}

export type DatingPhotoDto = {
  id: string;
  url: string;
  mimeType: string;
  isPrimary: boolean;
  sortOrder: number;
};

export type DatingMessageDto = {
  id: string;
  matchId: string;
  body: string;
  createdAt: string;
  sender: { id: string; name: string };
};

export type DatingChatDto = {
  matchId: string;
  otherUser: DatingProfileDto;
  messages: DatingMessageDto[];
  canSend: boolean;
};

export type DatingProfileDto = {
  id: string;
  userId: string;
  name: string;
  age: number | null;
  bio: string;
  interests: string[];
  intentTags: string[];
  lookingFor: string;
  promptQuestion: string;
  promptAnswer: string;
  country: string;
  city: string;
  county: string;
  verifiedBadge: boolean;
  lastActiveAt: string;
  activityLabel: string;
  photos: DatingPhotoDto[];
  viewerAction: "interested" | "pass" | null;
  matched: boolean;
  interestedInYou: boolean;
  introNote: string | null;
};

export const DATING_REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;
export type DatingReportStatus = (typeof DATING_REPORT_STATUSES)[number];

export type AdminDatingProfileDto = {
  id: string;
  userId: string;
  name: string;
  email: string;
  age: number | null;
  bio: string;
  country: string;
  city: string;
  county: string;
  active: boolean;
  hidden: boolean;
  photoCount: number;
  reportCount: number;
  openReportCount: number;
  suspended: boolean;
  lastActiveAt: string;
  createdAt: string;
  photos: DatingPhotoDto[];
};

export type AdminDatingReportDto = {
  id: string;
  reason: string;
  details: string;
  status: DatingReportStatus | string;
  createdAt: string;
  reporter: { id: string; name: string; email: string };
  reported: { id: string; name: string; email: string; suspended: boolean };
  profile: { id: string; active: boolean; city: string; county: string } | null;
};
