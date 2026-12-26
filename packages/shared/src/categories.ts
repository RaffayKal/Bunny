export const CATEGORY_GROUPS = [
  "Home & Repairs",
  "Moving, Cleaning & Outdoors",
  "Auto & Errands",
  "Tech, Business & Admin",
  "Care, Learning & Lifestyle",
  "Events & Creative",
] as const;

export type CategoryGroup = (typeof CATEGORY_GROUPS)[number];

export const JOB_CATEGORY_CATALOG = [
  { slug: "handyman", name: "Handyman & Repairs", icon: "🛠️", group: "Home & Repairs", description: "Shelves, doors, fixtures, and small household fixes." },
  { slug: "plumbing", name: "Plumbing Basics", icon: "🚰", group: "Home & Repairs", description: "Faucets, clogs, leaks, and simple fixture swaps." },
  { slug: "electrical", name: "Electrical Basics", icon: "💡", group: "Home & Repairs", description: "Bulbs, outlets, switches, and simple installs." },
  { slug: "painting", name: "Painting & Drywall", icon: "🎨", group: "Home & Repairs", description: "Rooms, touch-ups, trim, patches, and drywall repair." },
  { slug: "furniture", name: "Furniture Assembly", icon: "🪑", group: "Home & Repairs", description: "Flat-pack builds, desks, beds, and wardrobes." },
  { slug: "mounting", name: "Mounting & TV Install", icon: "📺", group: "Home & Repairs", description: "TV mounts, shelves, curtain rods, and wall hanging." },
  { slug: "appliance", name: "Appliance Setup", icon: "🔌", group: "Home & Repairs", description: "Washer, dryer, fridge, and kitchen appliance setup." },
  { slug: "smart-home", name: "Smart Home Setup", icon: "🏠", group: "Home & Repairs", description: "Cameras, thermostats, speakers, and connected devices." },
  { slug: "moving", name: "Moving & Heavy Lifting", icon: "📦", group: "Moving, Cleaning & Outdoors", description: "Sofas, boxes, stairs, and truck loading." },
  { slug: "cleaning", name: "Home Cleaning", icon: "✨", group: "Moving, Cleaning & Outdoors", description: "Regular home cleans, kitchens, baths, and resets." },
  { slug: "deep-cleaning", name: "Deep Cleaning & Move-Out", icon: "🧽", group: "Moving, Cleaning & Outdoors", description: "Move-out cleans, deep scrubs, and turnover resets." },
  { slug: "organizing", name: "Organizing & Decluttering", icon: "🗃️", group: "Moving, Cleaning & Outdoors", description: "Closets, garages, paperwork, and whole-home organizing." },
  { slug: "yard", name: "Yard Work & Lawn Care", icon: "🌿", group: "Moving, Cleaning & Outdoors", description: "Mowing, leaves, hedges, and garden tidy-ups." },
  { slug: "junk", name: "Snow & Junk Removal", icon: "❄️", group: "Moving, Cleaning & Outdoors", description: "Snow clearing, haul-away, and bulky junk pickup." },
  { slug: "pressure-washing", name: "Pressure Washing", icon: "💦", group: "Moving, Cleaning & Outdoors", description: "Driveways, siding, decks, patios, and outdoor surfaces." },
  { slug: "car-wash", name: "Car Wash & Detailing", icon: "🚗", group: "Auto & Errands", description: "Exterior wash, interior vacuum, and detailing." },
  { slug: "roadside", name: "Roadside & Tire Help", icon: "🛞", group: "Auto & Errands", description: "Jump starts, tire changes, lockouts, and roadside help." },
  { slug: "courier", name: "Delivery & Courier", icon: "📬", group: "Auto & Errands", description: "Local drop-offs, pickups, and same-day courier runs." },
  { slug: "grocery", name: "Grocery & Shopping Errands", icon: "🛒", group: "Auto & Errands", description: "Grocery shops, pharmacy runs, and store pickups." },
  { slug: "waiting", name: "Waiting in Line / Pickup", icon: "⏳", group: "Auto & Errands", description: "Queue holding, order pickup, and appointment waiting." },
  { slug: "rides", name: "Airport & Local Rides / Help", icon: "✈️", group: "Auto & Errands", description: "Airport help, local rides, and travel-day assistance." },
  { slug: "tech", name: "Computer & Phone Tech Help", icon: "💻", group: "Tech, Business & Admin", description: "Wi-Fi, printers, phones, laptops, and device setup." },
  { slug: "web", name: "Website & Social Media Help", icon: "🌐", group: "Tech, Business & Admin", description: "Simple sites, profiles, posts, and online setup." },
  { slug: "assistant", name: "Virtual / Personal Assistant", icon: "🗂️", group: "Tech, Business & Admin", description: "Admin help, scheduling, research, and everyday tasks." },
  { slug: "translation", name: "Translation & Interpretation", icon: "🗣️", group: "Tech, Business & Admin", description: "Document translation and in-person or remote interpreting." },
  { slug: "bookkeeping", name: "Bookkeeping & Tax Prep Help", icon: "🧾", group: "Tech, Business & Admin", description: "Receipts, books, invoices, and tax-prep organization." },
  { slug: "pet-care", name: "Pet Care & Dog Walking", icon: "🐾", group: "Care, Learning & Lifestyle", description: "Dog walks, feeding visits, and pet sitting." },
  { slug: "babysitting", name: "Babysitting & Childcare", icon: "🧸", group: "Care, Learning & Lifestyle", description: "Babysitting, after-school help, and short-term childcare." },
  { slug: "senior", name: "Senior & Companion Help", icon: "🤝", group: "Care, Learning & Lifestyle", description: "Companionship, errands, and everyday support for seniors." },
  { slug: "tutoring", name: "Tutoring & Homework Help", icon: "📚", group: "Care, Learning & Lifestyle", description: "Homework help, languages, test prep, and skills coaching." },
  { slug: "fitness", name: "Fitness & Personal Training", icon: "🏋️", group: "Care, Learning & Lifestyle", description: "Workouts, coaching, stretching, and fitness plans." },
  { slug: "meal-prep", name: "Meal Prep & Home Cooking", icon: "🍲", group: "Care, Learning & Lifestyle", description: "Meal prep, home cooking, and kitchen help." },
  { slug: "events", name: "Event Setup & Staffing", icon: "🎉", group: "Events & Creative", description: "Setup, serving, cleanup, and guest support." },
  { slug: "photo", name: "Photography & Video", icon: "📷", group: "Events & Creative", description: "Portraits, events, product shots, and short videos." },
  { slug: "music", name: "Music / DJ & Entertainment", icon: "🎧", group: "Events & Creative", description: "DJs, musicians, hosts, and party entertainment." },
  { slug: "grooming", name: "Hair, Makeup & Grooming", icon: "💇", group: "Events & Creative", description: "Hair, makeup, grooming, and at-home styling." },
  { slug: "dating", name: "Dating", icon: "☕", group: "Events & Creative", description: "Meet local people for coffee, dinner, and easy first dates." },
  { slug: "other", name: "Custom / Anything Else", icon: "⭐", group: "Events & Creative", description: "Any other local help that does not fit a listed category." },
] as const;

export const JOB_CATEGORIES = JOB_CATEGORY_CATALOG.map((category) => category.name) as unknown as readonly [
  "Handyman & Repairs",
  "Plumbing Basics",
  "Electrical Basics",
  "Painting & Drywall",
  "Furniture Assembly",
  "Mounting & TV Install",
  "Appliance Setup",
  "Smart Home Setup",
  "Moving & Heavy Lifting",
  "Home Cleaning",
  "Deep Cleaning & Move-Out",
  "Organizing & Decluttering",
  "Yard Work & Lawn Care",
  "Snow & Junk Removal",
  "Pressure Washing",
  "Car Wash & Detailing",
  "Roadside & Tire Help",
  "Delivery & Courier",
  "Grocery & Shopping Errands",
  "Waiting in Line / Pickup",
  "Airport & Local Rides / Help",
  "Computer & Phone Tech Help",
  "Website & Social Media Help",
  "Virtual / Personal Assistant",
  "Translation & Interpretation",
  "Bookkeeping & Tax Prep Help",
  "Pet Care & Dog Walking",
  "Babysitting & Childcare",
  "Senior & Companion Help",
  "Tutoring & Homework Help",
  "Fitness & Personal Training",
  "Meal Prep & Home Cooking",
  "Event Setup & Staffing",
  "Photography & Video",
  "Music / DJ & Entertainment",
  "Hair, Makeup & Grooming",
  "Dating",
  "Custom / Anything Else",
];

export type JobCategory = (typeof JOB_CATEGORIES)[number];
export type JobCategorySlug = (typeof JOB_CATEGORY_CATALOG)[number]["slug"];

export const DATING_CATEGORY_SLUG = "dating";
export const DATING_CATEGORY_NAME = "Dating";
export const DATING_PAID_JOB_REJECTED_MESSAGE =
  "Dating is a separate social tab. It is not a paid Job or Custom Request category.";

export const PAID_JOB_CATEGORY_CATALOG = JOB_CATEGORY_CATALOG.filter(
  (category) => category.slug !== DATING_CATEGORY_SLUG,
);

export function isDatingJobCategory(value?: string | null) {
  const normalized = (value || "").trim().toLowerCase();
  return normalized === DATING_CATEGORY_SLUG || normalized === DATING_CATEGORY_NAME.toLowerCase();
}

export function isPaidJobCategory(category: { slug?: string | null; name?: string | null }) {
  return !isDatingJobCategory(category.slug) && !isDatingJobCategory(category.name);
}

export function paidJobCategories<T extends { slug?: string | null; name?: string | null }>(categories: T[]) {
  return categories.filter((category) => isPaidJobCategory(category));
}

export function categoryBySlug(slug: string) {
  return JOB_CATEGORY_CATALOG.find((category) => category.slug === slug);
}

export function categoryByName(name: string) {
  return JOB_CATEGORY_CATALOG.find((category) => category.name === name);
}

export function searchCategories(query: string) {
  const q = query.trim().toLowerCase();
  const catalog = PAID_JOB_CATEGORY_CATALOG;
  if (!q) return [...catalog];
  return catalog.filter((category) =>
    category.name.toLowerCase().includes(q) ||
    category.description.toLowerCase().includes(q) ||
    category.slug.includes(q) ||
    category.group.toLowerCase().includes(q),
  );
}

export const CUSTOM_SERVICE_DEFAULT_GROUP = "Custom / Anything Else";
export const CUSTOM_CATEGORY_NAME = "Custom / Anything Else";
export const CUSTOM_SERVICE_GROUPS = [CUSTOM_SERVICE_DEFAULT_GROUP, ...CATEGORY_GROUPS] as const;
export type CustomServiceGroup = (typeof CUSTOM_SERVICE_GROUPS)[number];

export function isCustomServiceGroup(value: string): value is CustomServiceGroup {
  return (CUSTOM_SERVICE_GROUPS as readonly string[]).includes(value);
}

export function customServiceVisibleOnCategory(
  service: { isCustom?: boolean; categoryGroup?: string | null },
  category: { name: string; group: string },
) {
  if (!service.isCustom) return false;
  if (category.name === CUSTOM_CATEGORY_NAME) return true;
  return Boolean(service.categoryGroup && service.categoryGroup === category.group);
}
