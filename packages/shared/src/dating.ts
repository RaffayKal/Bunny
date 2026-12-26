export const DATING_MIN_AGE = 18;
export const DATING_MAX_AGE = 99;
export const DATING_AGE_RESTRICTED_CODE = "AGE_RESTRICTED";
export const DATING_AGE_RESTRICTED_MESSAGE =
  "Dating is only available to adults 18 and older. Confirm your date of birth to continue.";

export function parseDateOfBirth(value: string | null | undefined): Date | null {
  const raw = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [year, month, day] = raw.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

export function ageFromDateOfBirth(value: string | null | undefined, now = new Date()): number | null {
  const dob = parseDateOfBirth(value);
  if (!dob) return null;
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDelta = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  if (!Number.isInteger(age) || age < 0 || age > 120) return null;
  return age;
}

export function isAdultDateOfBirth(value: string | null | undefined, now = new Date()) {
  const age = ageFromDateOfBirth(value, now);
  return age != null && age >= DATING_MIN_AGE && age <= DATING_MAX_AGE;
}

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

export const DATING_GENDERS = ["man", "woman", "non_binary"] as const;
export type DatingGender = (typeof DATING_GENDERS)[number];

export const DATING_GENDER_LABELS: Record<DatingGender, string> = {
  man: "Man",
  woman: "Woman",
  non_binary: "Non-binary",
};

export const DATING_INTERESTED_IN_LABELS: Record<DatingGender, string> = {
  man: "Men",
  woman: "Women",
  non_binary: "Non-binary",
};

export const DATING_GENDER_SETUP_CODE = "GENDER_SETUP_REQUIRED";
export const DATING_GENDER_SETUP_MESSAGE =
  "Choose your gender and who you are interested in before browsing or liking Dating profiles.";

export const DATING_PHOTO_GUIDELINES =
  "Upload up to 6 photos. JPEG, PNG, or WebP, each under 4.5 MB.";

export const DATING_MEMBERSHIP_NOTE =
  "Create a profile, browse, like, and see who liked you for free. Matches open a private chat. Sending messages uses the $0.99/month membership.";

export const DATING_CHAT_MEMBERSHIP_NOTE =
  "You can open this private chat for free. Sending messages needs an active Bunny membership ($0.99 USD/month + applicable taxes).";

export function isDatingIntentTag(value: string): value is DatingIntentTag {
  return (DATING_INTENT_TAGS as readonly string[]).includes(value);
}

export function isDatingGender(value: unknown): value is DatingGender {
  return typeof value === "string" && (DATING_GENDERS as readonly string[]).includes(value);
}

export function parseDatingGender(value: unknown): DatingGender | null {
  const raw = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (raw === "nonbinary") return "non_binary";
  if (raw === "men" || raw === "male" || raw === "males") return "man";
  if (raw === "women" || raw === "female" || raw === "females") return "woman";
  return isDatingGender(raw) ? raw : null;
}

export function parseDatingInterestedIn(value: unknown): DatingGender[] {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? (() => {
          const trimmed = value.trim();
          if (!trimmed) return [];
          if (trimmed.startsWith("[")) {
            try {
              const parsed = JSON.parse(trimmed);
              return Array.isArray(parsed) ? parsed : [];
            } catch {
              return trimmed.split(",");
            }
          }
          return trimmed.split(",");
        })()
      : [];
  const unique: DatingGender[] = [];
  for (const item of items) {
    const gender = parseDatingGender(item);
    if (gender && !unique.includes(gender)) unique.push(gender);
  }
  return unique;
}

export function datingGenderSetupComplete(
  gender: unknown,
  interestedIn: unknown,
): boolean {
  return Boolean(parseDatingGender(gender) && parseDatingInterestedIn(interestedIn).length);
}

export function datingProfilesMutuallyCompatible(
  viewer: { gender?: unknown; interestedIn?: unknown },
  candidate: { gender?: unknown; interestedIn?: unknown },
): boolean {
  const viewerGender = parseDatingGender(viewer.gender);
  const candidateGender = parseDatingGender(candidate.gender);
  const viewerPrefs = parseDatingInterestedIn(viewer.interestedIn);
  const candidatePrefs = parseDatingInterestedIn(candidate.interestedIn);
  if (!viewerGender || !candidateGender || !viewerPrefs.length || !candidatePrefs.length) return false;
  return viewerPrefs.includes(candidateGender) && candidatePrefs.includes(viewerGender);
}

export function suggestDatingInterestedIn(lookingFor: string | null | undefined): DatingGender[] {
  const text = String(lookingFor || "").toLowerCase();
  if (!text.trim()) return [];
  if (/\b(everyone|anybody|anyone|all genders|any gender)\b/.test(text)) {
    return [...DATING_GENDERS];
  }
  const suggested: DatingGender[] = [];
  if (/\b(women|woman|female|females)\b/.test(text)) suggested.push("woman");
  if (/\b(men|man|male|males)\b/.test(text)) suggested.push("man");
  if (/\bnon[\s-]?binary\b/.test(text)) suggested.push("non_binary");
  return suggested;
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
  gender: DatingGender | "";
  interestedIn: DatingGender[];
  needsGenderSetup: boolean;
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
  distanceMiles?: number | null;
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
