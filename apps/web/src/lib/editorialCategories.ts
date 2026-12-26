export type EditorialKind = "job" | "listing" | "marketplace" | "dating";

export const SERVICE_FALLBACK_IMAGE = "/editorial/service-fallback.jpg";
export const MARKETPLACE_FALLBACK_IMAGE = "/editorial/marketplace-fallback.jpg";
export const DATING_EDITORIAL_IMAGE = "/editorial/dating.jpg";
export const PET_CARE_EDITORIAL_IMAGE = "/editorial/care-lifestyle.jpg";

export const SERVICE_FALLBACK_ALT =
  "A smiling local helper with a small toolbox greeting a neighbor at her open front door.";
export const MARKETPLACE_FALLBACK_ALT =
  "A sunlit flat-lay of local goods on linen: a ceramic mug, potted plant, folded sweater, leather journal, wooden bowl, and woven basket.";
export const DATING_EDITORIAL_ALT = "Two latte cups and pink roses on a cafe table.";

type EditorialEntry = {
  slug: string;
  name: string;
  image: string;
  alt: string;
};

export const JOB_EDITORIAL_CATEGORIES: readonly EditorialEntry[] = [
  { slug: "handyman", name: "Handyman & Repairs", image: "/editorial/handyman-repairs.jpg", alt: "A smiling handyman with a tool belt using a cordless drill to fix a wooden cabinet hinge in a bright kitchen." },
  { slug: "plumbing", name: "Plumbing Basics", image: "/editorial/plumbing-basics.jpg", alt: "A plumber kneeling under a kitchen sink tightening chrome pipes with a pipe wrench, toolbox beside him." },
  { slug: "electrical", name: "Electrical Basics", image: "/editorial/electrical-basics.jpg", alt: "Hands using a screwdriver on a white wall light switch, with coiled yellow wire on a step ladder." },
  { slug: "painting", name: "Painting & Drywall", image: "/editorial/painting-drywall.jpg", alt: "A painter in white overalls rolling cream paint onto a wall, with a paint tray and drop cloth on the floor." },
  { slug: "furniture", name: "Furniture Assembly", image: "/editorial/furniture-assembly.jpg", alt: "A person assembling a flat-pack wooden bookshelf with an Allen key, with panels, screws, and a diagram on the rug." },
  { slug: "mounting", name: "Mounting & TV Install", image: "/editorial/mounting-tv.jpg", alt: "A technician on a step stool leveling a wall-mounted flat-screen TV on its bracket." },
  { slug: "appliance", name: "Appliance Setup", image: "/editorial/appliance-setup.jpg", alt: "A technician connecting hoses at the back of a stainless steel washing machine, with a toolbox nearby." },
  { slug: "smart-home", name: "Smart Home Setup", image: "/editorial/smart-home.jpg", alt: "A person installing a smart video doorbell and checking the camera view on a phone, with a smart thermostat on the wall." },
  { slug: "moving", name: "Moving & Heavy Lifting", image: "/editorial/moving-heavy-lifting.jpg", alt: "Two movers carrying a sofa up a ramp into a moving truck, with stacked moving boxes alongside." },
  { slug: "cleaning", name: "Home Cleaning", image: "/editorial/home-services.jpg", alt: "A bright, spotless cream living room with a sofa and fireplace." },
  { slug: "deep-cleaning", name: "Deep Cleaning & Move-Out", image: "/editorial/deep-cleaning.jpg", alt: "Gloved hands scrubbing a bathroom vessel sink with a sponge, next to a cleaning caddy with brushes and a spray bottle." },
  { slug: "organizing", name: "Organizing & Decluttering", image: "/editorial/organizing.jpg", alt: "A person arranging woven baskets of folded clothes on tidy closet shelves." },
  { slug: "yard", name: "Yard Work & Lawn Care", image: "/editorial/yard-lawn.jpg", alt: "A person mowing a green lawn with a push mower in a sunny garden." },
  { slug: "junk", name: "Snow & Junk Removal", image: "/editorial/snow-junk.jpg", alt: "A person shoveling snow from a walkway, with junk furniture and boxes at the curb behind them." },
  { slug: "pressure-washing", name: "Pressure Washing", image: "/editorial/pressure-washing.jpg", alt: "A pressure washer wand spraying a stone patio clean in front of a house." },
  { slug: "car-wash", name: "Car Wash & Detailing", image: "/editorial/car-wash.jpg", alt: "A person washing a white car with a soapy sponge, with a bucket and hose in a sunny driveway." },
  { slug: "roadside", name: "Roadside & Tire Help", image: "/editorial/roadside-tire.jpg", alt: "A person changing a tire on a car raised on a jack, with a spare tire and lug wrench on the roadside." },
  { slug: "courier", name: "Delivery & Courier", image: "/editorial/delivery-courier.jpg", alt: "A smiling courier with a delivery bag handing cardboard parcels to a woman at her front door." },
  { slug: "grocery", name: "Grocery & Shopping Errands", image: "/editorial/groceries-errands.jpg", alt: "A woven basket of fresh groceries, including a baguette, herbs, and citrus, on a marble counter." },
  { slug: "waiting", name: "Waiting in Line / Pickup", image: "/editorial/waiting-line.jpg", alt: "A woman holding a coffee while waiting in a short queue outside a sunny cafe storefront." },
  { slug: "rides", name: "Airport & Local Rides / Help", image: "/editorial/airport-rides.jpg", alt: "A driver lifting a suitcase into a car trunk at an airport terminal pickup, with an airplane overhead." },
  { slug: "tech", name: "Computer & Phone Tech Help", image: "/editorial/computer-phone-tech.jpg", alt: "A tech helper showing an older woman how to use a laptop, smartphone, and Wi-Fi router on the table." },
  { slug: "web", name: "Website & Social Media Help", image: "/editorial/website-social.jpg", alt: "A hand on a laptop showing a colorful website layout, with a phone beside it showing a photo social feed." },
  { slug: "assistant", name: "Virtual / Personal Assistant", image: "/editorial/virtual-assistant.jpg", alt: "An assistant at a bright desk reviewing papers beside a laptop, an open planner, and coffee." },
  { slug: "translation", name: "Translation & Interpretation", image: "/editorial/translation.jpg", alt: "An interpreter facilitating a conversation between two people at a table with notebooks." },
  { slug: "bookkeeping", name: "Bookkeeping & Tax Prep Help", image: "/editorial/bookkeeping.jpg", alt: "A person at a sunlit wooden desk sorting paper receipts beside a laptop with a spreadsheet, a ledger notebook, and coffee." },
  { slug: "pet-care", name: "Pet Care & Dog Walking", image: PET_CARE_EDITORIAL_IMAGE, alt: "A golden retriever sitting in a sunlit living room." },
  { slug: "babysitting", name: "Babysitting & Childcare", image: "/editorial/babysitting.jpg", alt: "A smiling babysitter sitting on a rug in a bright playroom, stacking colorful wooden blocks with a young child." },
  { slug: "senior", name: "Senior & Companion Help", image: "/editorial/senior-companion.jpg", alt: "A companion sharing tea with a smiling elderly woman on a cozy sofa in a sunlit living room." },
  { slug: "tutoring", name: "Tutoring & Homework Help", image: "/editorial/tutoring-homework.jpg", alt: "A tutor sitting beside a student at a desk, helping with open notebooks and textbooks." },
  { slug: "fitness", name: "Fitness & Personal Training", image: "/editorial/fitness.jpg", alt: "A personal trainer coaching someone doing a dumbbell curl in a bright home fitness studio." },
  { slug: "meal-prep", name: "Meal Prep & Home Cooking", image: "/editorial/meal-prep.jpg", alt: "A home cook in a linen apron chopping vegetables and herbs, with glass meal-prep containers on the counter." },
  { slug: "events", name: "Event Setup & Staffing", image: "/editorial/events-creative.jpg", alt: "An elegant outdoor event table set with florals, crystal glasses, and place settings." },
  { slug: "photo", name: "Photography & Video", image: "/editorial/camera-tech.jpg", alt: "A black camera with a leather strap on a stone surface." },
  { slug: "music", name: "Music / DJ & Entertainment", image: "/editorial/music-dj.jpg", alt: "A smiling DJ with headphones mixing on a DJ controller at a warm house party with string lights." },
  { slug: "grooming", name: "Hair, Makeup & Grooming", image: "/editorial/hair-makeup.jpg", alt: "A hairstylist brushing a smiling client's long hair at a bright salon vanity, with makeup brushes on the counter." },
  { slug: "dating", name: "Dating", image: DATING_EDITORIAL_IMAGE, alt: DATING_EDITORIAL_ALT },
  { slug: "other", name: "Custom / Anything Else", image: "/editorial/custom-anything.jpg", alt: "A friendly neighborhood helper carrying a cardboard box up the front steps while a neighbor smiles from her open front door." },
];

export const MARKETPLACE_EDITORIAL_CATEGORIES: readonly EditorialEntry[] = [
  { slug: "electronics", name: "Electronics", image: "/editorial/marketplace-electronics.jpg", alt: "Modern electronics on a light oak table: an open laptop, over-ear headphones, smartphone, tablet, and smartwatch." },
  { slug: "furniture", name: "Furniture", image: "/editorial/marketplace.jpg", alt: "A cream sculptural armchair beside a stone side table." },
  { slug: "vehicles-and-parts", name: "Vehicles & Parts", image: "/editorial/marketplace-vehicles-and-parts.jpg", alt: "A clean silver sedan in a sunny driveway with a spare alloy wheel, tire, and car keys in the foreground." },
  { slug: "clothing-and-shoes", name: "Clothing & Shoes", image: "/editorial/marketplace-clothing-and-shoes.jpg", alt: "A clothing rack with shirts and trousers, folded knit sweaters on a wooden bench, and sneakers and leather shoes on the floor." },
  { slug: "home-and-garden", name: "Home & Garden", image: "/editorial/outdoor.jpg", alt: "A sunny garden patio with a wooden dining table, plants, and flowers." },
  { slug: "toys-and-games", name: "Toys & Games", image: "/editorial/marketplace-toys-and-games.jpg", alt: "Children's toys on a sunlit wood floor: wooden building blocks, a toy train, a teddy bear, a puzzle, and stacked game boxes." },
  { slug: "collectibles", name: "Collectibles", image: "/editorial/marketplace-collectibles.jpg", alt: "Vintage collectibles on a wooden table: vinyl records, a film camera, porcelain figurines, an ornate frame, and old coins." },
  { slug: "sports-and-outdoors", name: "Sports & Outdoors", image: "/editorial/marketplace-sports-and-outdoors.jpg", alt: "Sports and outdoor gear in a sunny room: a road bicycle, tennis racket, basketball, soccer ball, yoga mat, and duffel bag." },
  { slug: "tools-and-hardware", name: "Tools & Hardware", image: "/editorial/marketplace-tools-and-hardware.jpg", alt: "Hand tools on a wooden workbench: a cordless drill, claw hammer, wrenches, screwdriver, tape measure, pliers, and screws." },
  { slug: "free-stuff", name: "Free Stuff", image: "/editorial/marketplace-free-stuff.jpg", alt: "An open cardboard box of household items set out by a sunny front window for free pickup." },
  { slug: "other", name: "Other", image: "/editorial/marketplace-other.jpg", alt: "A neutral assortment of secondhand household goods on a wooden table: ceramic vases, a woven basket, a lamp, books, and folded linens." },
];

const JOB_KEYWORD_RULES: ReadonlyArray<{ pattern: RegExp; slug: string }> = [
  { pattern: /\b(handyman|odd jobs?|household repairs?)\b/, slug: "handyman" },
  { pattern: /\b(plumb(?:ing|er)?|faucets?|leaks?|clogs?|dripping)\b/, slug: "plumbing" },
  { pattern: /\b(electrical|electrician|outlets?|light switch(?:es)?|wiring)\b/, slug: "electrical" },
  { pattern: /\b(paint(?:ing|er)?|drywall|spackle)\b/, slug: "painting" },
  { pattern: /\b(furniture assembly|assemble furniture|flat[- ]?pack|ikea)\b/, slug: "furniture" },
  { pattern: /\b(tv mount(?:ing)?|wall mount(?:ing)?|curtain rods?|hang(?:ing)? (?:a )?tv)\b/, slug: "mounting" },
  { pattern: /\b(appliances?|washer|dryer|refrigerator|fridge|dishwasher)\b/, slug: "appliance" },
  { pattern: /\b(smart home|thermostat|video doorbell|smart lock)\b/, slug: "smart-home" },
  { pattern: /\b(mov(?:e|ing)|movers?|heavy lifting|u[- ]?haul)\b/, slug: "moving" },
  { pattern: /\b(deep clean(?:ing)?|move[- ]?out clean|turnover clean)\b/, slug: "deep-cleaning" },
  { pattern: /\b(home cleaning|house cleaning|housekeep(?:ing|er)?|maid service)\b/, slug: "cleaning" },
  { pattern: /\b(organiz(?:e|ing)|declutter(?:ing)?|closet organiz)/, slug: "organizing" },
  { pattern: /\b(yard work|lawn(?: care| mowing)?|mowing|hedges?|weeding)\b/, slug: "yard" },
  { pattern: /\b(snow remov(?:al|ing)|junk remov(?:al|ing)|haul[- ]away|snow shovel)/, slug: "junk" },
  { pattern: /\b(pressure wash(?:ing)?|power wash(?:ing)?)\b/, slug: "pressure-washing" },
  { pattern: /\b(car wash|auto detailing|car detailing)\b/, slug: "car-wash" },
  { pattern: /\b(roadside|flat tire|jump start|lockout|tire change)\b/, slug: "roadside" },
  { pattern: /\b(courier|package delivery|drop[- ]?off delivery)\b/, slug: "courier" },
  { pattern: /\b(grocer(?:y|ies)|shopping errands?|pharmacy run)\b/, slug: "grocery" },
  { pattern: /\b(waiting in line|hold my place|order pickup)\b/, slug: "waiting" },
  { pattern: /\b(airport|local rides?|ride to)\b/, slug: "rides" },
  { pattern: /\b(computer help|phone tech|wi-?fi|laptop setup|printer setup)\b/, slug: "tech" },
  { pattern: /\b(website|social media|instagram setup)\b/, slug: "web" },
  { pattern: /\b(virtual assistant|personal assistant|admin help)\b/, slug: "assistant" },
  { pattern: /\b(translat(?:e|ion|or)|interpret(?:er|ation|ing))\b/, slug: "translation" },
  { pattern: /\b(bookkeep(?:ing|er)?|tax prep|invoices?|receipts?)\b/, slug: "bookkeeping" },
  { pattern: /\b(pet care|dog walk(?:ing|er)?|pet sit(?:ting|ter)?|cat sit(?:ting|ter)?|dogs?|cats?|pets?)\b/, slug: "pet-care" },
  { pattern: /\b(babysit(?:ting|ter)?|childcare|nanny|after[- ]school)\b/, slug: "babysitting" },
  { pattern: /\b(senior(?:s| care)?|elder(?:ly)?|companion help)\b/, slug: "senior" },
  { pattern: /\b(tutor(?:ing)?|homework|test prep)\b/, slug: "tutoring" },
  { pattern: /\b(fitness|personal train(?:ing|er)|workout)\b/, slug: "fitness" },
  { pattern: /\b(meal prep|home cook(?:ing)?|personal chef)\b/, slug: "meal-prep" },
  { pattern: /\b(event setup|event staffing|party setup)\b/, slug: "events" },
  { pattern: /\b(photograph(?:y|er)|videograph(?:y|er)|photo shoot)\b/, slug: "photo" },
  { pattern: /\b(music|dj|disc jockey|live band)\b/, slug: "music" },
  { pattern: /\b(haircut|hairstyl|makeup|grooming|barber)\b/, slug: "grooming" },
  { pattern: /\b(dating|coffee date|dinner date)\b/, slug: "dating" },
];

const MARKETPLACE_KEYWORD_RULES: ReadonlyArray<{ pattern: RegExp; slug: string }> = [
  { pattern: /\b(electronics?|laptops?|smartphones?|tablets?|headphones?|computers?)\b/, slug: "electronics" },
  { pattern: /\b(furniture|sofas?|couches?|armchairs?|dressers?|bookshelves?)\b/, slug: "furniture" },
  { pattern: /\b(vehicles?|sedans?|car parts|alloy wheels?|motorcycles?)\b/, slug: "vehicles-and-parts" },
  { pattern: /\b(clothing|clothes|shoes|sneakers?|apparel)\b/, slug: "clothing-and-shoes" },
  { pattern: /\b(home and garden|garden(?:ing)?|patio furniture|planters?)\b/, slug: "home-and-garden" },
  { pattern: /\b(toys?|board games?|puzzles?|teddy bears?)\b/, slug: "toys-and-games" },
  { pattern: /\b(collectibles?|vintage|vinyl records?|coins?)\b/, slug: "collectibles" },
  { pattern: /\b(sports?|outdoors?|bicycles?|bikes?|tennis|basketballs?)\b/, slug: "sports-and-outdoors" },
  { pattern: /\b(tools?|hardware|drills?|hammers?|wrenches?)\b/, slug: "tools-and-hardware" },
  { pattern: /\b(free stuff|for free|free pickup|curb alert)\b/, slug: "free-stuff" },
];

export function normalizeEditorialKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function isMarketplaceKind(kind: EditorialKind) {
  return kind === "listing" || kind === "marketplace";
}

function catalogForKind(kind: EditorialKind) {
  return isMarketplaceKind(kind) ? MARKETPLACE_EDITORIAL_CATEGORIES : JOB_EDITORIAL_CATEGORIES;
}

function lookupByKey(catalog: readonly EditorialEntry[], value: string) {
  const raw = value.trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const normalized = normalizeEditorialKey(raw);
  return catalog.find((entry) =>
    entry.slug === lower ||
    entry.slug === normalized.replace(/\s+/g, "-") ||
    entry.name === raw ||
    entry.name.toLowerCase() === lower ||
    normalizeEditorialKey(entry.name) === normalized ||
    normalizeEditorialKey(entry.slug) === normalized,
  );
}

function lookupContainedCategory(catalog: readonly EditorialEntry[], value: string) {
  const haystack = ` ${normalizeEditorialKey(value)} `;
  if (haystack === "  ") return undefined;
  const ranked = [...catalog].sort(
    (a, b) => normalizeEditorialKey(b.name).length - normalizeEditorialKey(a.name).length,
  );
  return ranked.find((entry) => haystack.includes(` ${normalizeEditorialKey(entry.name)} `));
}

function lookupByKeywords(
  catalog: readonly EditorialEntry[],
  rules: ReadonlyArray<{ pattern: RegExp; slug: string }>,
  value: string,
) {
  const text = normalizeEditorialKey(value);
  if (!text) return undefined;
  const match = rules.find((rule) => rule.pattern.test(text));
  return match ? catalog.find((entry) => entry.slug === match.slug) : undefined;
}

function resolveEntry(kind: EditorialKind, category = "", title = "") {
  if (kind === "dating") {
    return JOB_EDITORIAL_CATEGORIES.find((entry) => entry.slug === "dating");
  }

  const catalog = catalogForKind(kind);
  const rules = isMarketplaceKind(kind) ? MARKETPLACE_KEYWORD_RULES : JOB_KEYWORD_RULES;

  return (
    lookupByKey(catalog, category) ||
    lookupContainedCategory(catalog, category) ||
    lookupByKeywords(catalog, rules, category) ||
    lookupByKey(catalog, title) ||
    lookupByKeywords(catalog, rules, title)
  );
}

export function editorialForKind(kind: EditorialKind, category = "", title = "") {
  if (kind === "dating") return DATING_EDITORIAL_IMAGE;
  const entry = resolveEntry(kind, category, title);
  if (entry) return entry.image;
  return isMarketplaceKind(kind) ? MARKETPLACE_FALLBACK_IMAGE : SERVICE_FALLBACK_IMAGE;
}

export function editorialAltForKind(kind: EditorialKind, category = "", title = "") {
  if (kind === "dating") return DATING_EDITORIAL_ALT;
  const entry = resolveEntry(kind, category, title);
  if (entry) return entry.alt;
  return isMarketplaceKind(kind) ? MARKETPLACE_FALLBACK_ALT : SERVICE_FALLBACK_ALT;
}
