import bcrypt from "bcryptjs";
import zlib from "node:zlib";
import { PrismaClient } from "@prisma/client";
import { CUSTOM_CATEGORY_NAME, JOB_CATEGORY_CATALOG, bankRailForCountry, categoryByName, currencyForCountry } from "@bunny/shared";
import { ensurePlatformDefaults } from "../src/lib/settings.js";
import { bootstrapProductionAdmin } from "../src/lib/bootstrap.js";
import { shouldSeedDemoAccounts } from "../src/env.js";
import { storePhotoObject } from "../src/lib/storage.js";

const prisma = new PrismaClient();

function crc32(buf: Buffer) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length, 0);
  header.write(type, 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])), 0);
  return Buffer.concat([header, data, crc]);
}

function solidPng(width: number, height: number, rgb: [number, number, number], labelRows = 18) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0;
    const t = height <= 1 ? 0 : y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      const i = y * (width * 3 + 1) + 1 + x * 3;
      const stripe = y < labelRows || y > height - labelRows;
      const glow = Math.round(28 * Math.sin((x / Math.max(width, 1)) * Math.PI));
      raw[i] = stripe ? 255 : Math.min(255, Math.round(rgb[0] * (1 - t * 0.28) + 255 * t * 0.22 + glow * 0.15));
      raw[i + 1] = stripe ? 245 : Math.min(255, Math.round(rgb[1] * (1 - t * 0.18) + 236 * t * 0.28));
      raw[i + 2] = stripe ? 248 : Math.min(255, Math.round(rgb[2] * (1 - t * 0.12) + 248 * t * 0.35));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function seedJobPhoto(opts: { jobId: string; uploadedById: string; kind: "completion" | "dispute"; rgb: [number, number, number] }) {
  const buffer = solidPng(320, 220, opts.rgb);
  const filePath = await storePhotoObject({ jobId: opts.jobId, mimeType: "image/png", buffer });
  await prisma.jobPhoto.create({
    data: {
      jobId: opts.jobId,
      uploadedById: opts.uploadedById,
      kind: opts.kind,
      mimeType: "image/png",
      filePath,
      retentionExpiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
      legalHold: opts.kind === "dispute",
      legalHoldReason: opts.kind === "dispute" ? "Dispute evidence" : "",
    },
  });
}

type HelperSeed = {
  email: string;
  name: string;
  country: string;
  city: string;
  postalCode: string;
  bio: string;
  availability: string;
  experience: string;
  categories: Array<{ name: string; rateType: "hourly" | "flat"; rateAmount: number; experience: string }>;
  payoutBankName: string;
  payoutLast4: string;
};

function helper(
  email: string,
  name: string,
  country: string,
  city: string,
  postalCode: string,
  bio: string,
  availability: string,
  experience: string,
  categories: HelperSeed["categories"],
  payoutBankName: string,
  payoutLast4: string,
): HelperSeed {
  return { email, name, country, city, postalCode, bio, availability, experience, categories, payoutBankName, payoutLast4 };
}

async function main() {
  if (!shouldSeedDemoAccounts()) {
    await bootstrapProductionAdmin();
    await ensurePlatformDefaults();
    console.log("Skipped demo seed because NODE_ENV=production. Set ALLOW_DEMO_SEED=true to seed demo accounts.");
    return;
  }
  await prisma.authToken.deleteMany();
  await prisma.marketplaceMessage.deleteMany();
  await prisma.marketplaceReport.deleteMany();
  await prisma.marketplaceOffer.deleteMany();
  await prisma.marketplaceSave.deleteMany();
  await prisma.marketplaceListingPhoto.deleteMany();
  await prisma.marketplaceListing.deleteMany();
  await prisma.review.deleteMany();
  await prisma.message.deleteMany();
  await prisma.jobPhoto.deleteMany();
  await prisma.dispute.deleteMany();
  await prisma.datingMessage.deleteMany();
  await prisma.datingMatch.deleteMany();
  await prisma.notificationDismissal.deleteMany();
  await prisma.partnerInquiry.deleteMany();
  await prisma.datingReport.deleteMany();
  await prisma.datingBlock.deleteMany();
  await prisma.datingAction.deleteMany();
  await prisma.datingPhoto.deleteMany();
  await prisma.datingProfile.deleteMany();
  await prisma.favorite.deleteMany();
  await prisma.jobPayment.deleteMany();
  await prisma.offer.deleteMany();
  await prisma.job.deleteMany();
  await prisma.helperService.deleteMany();
  await prisma.savedPaymentMethod.deleteMany();
  await prisma.membershipPayment.deleteMany();
  await prisma.ownerPayout.deleteMany();
  await prisma.ownerBankAccount.deleteMany();
  await prisma.adminAuditLog.deleteMany();
  await prisma.verificationSubmission.deleteMany();
  await prisma.user.deleteMany();
  await prisma.platformCategory.deleteMany();
  await prisma.appSetting.deleteMany();

  const passwordHash = await bcrypt.hash("password123", 10);
  const inThirtyDays = new Date();
  inThirtyDays.setDate(inThirtyDays.getDate() + 30);

  await prisma.user.create({
    data: {
      email: "admin@bunny.app",
      passwordHash,
      name: "Raafay Kaleem",
      country: "US",
      city: "Austin",
      postalCode: "78701",
      currency: "USD",
      bio: "Bunny owner. I keep the marketplace running and can revoke memberships if needed.",
      isAdmin: true,
      membershipStatus: "active",
      membershipExpiresAt: inThirtyDays,
      membershipSource: "in_app",
    },
  });

  const maya = await prisma.user.create({
    data: {
      email: "maya@bunny.app",
      passwordHash,
      name: "Maya Chen",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      currency: "USD",
      bio: "South Austin homeowner. I book nearby helpers for moves, yard days, and weekend projects.",
      membershipStatus: "active",
      membershipExpiresAt: inThirtyDays,
      membershipSource: "in_app",
    },
  });

  await prisma.user.create({
    data: {
      email: "sam@bunny.app",
      passwordHash,
      name: "Sam Brooks",
      country: "US",
      city: "Austin",
      postalCode: "78703",
      bio: "New to Bunny. Browsing categories before joining.",
      membershipStatus: "none",
    },
  });

  await prisma.user.create({
    data: {
      email: "alex@bunny.app",
      passwordHash,
      name: "Alex Rivera",
      country: "US",
      city: "Austin",
      postalCode: "78741",
      bio: "Ready to pay $0.99/month in-app and start booking helpers.",
      membershipStatus: "none",
    },
  });

  await prisma.savedPaymentMethod.create({
    data: {
      userId: maya.id,
      type: "card",
      brand: "Demo Visa",
      last4: "4242",
      isDemo: true,
      isDefault: false,
    },
  });
  await prisma.savedPaymentMethod.create({
    data: {
      userId: maya.id,
      type: "bank_account",
      brand: "Chase",
      bankName: "Chase",
      accountType: "checking",
      country: "US",
      rail: "ach",
      last4: "4321",
      isDemo: true,
      isDefault: true,
      stripePaymentMethodId: "BA-MAYA0001",
    },
  });

  const internationalHirers = [
    {
      email: "olivia@bunny.app",
      name: "Olivia Hart",
      country: "GB",
      city: "London",
      postalCode: "SW1A 2AA",
      bio: "London renter. I post custom jobs when a category listing does not quite fit.",
      last4: "1111",
      bankName: "Barclays",
    },
    {
      email: "lerato@bunny.app",
      name: "Lerato Nkosi",
      country: "ZA",
      city: "Cape Town",
      postalCode: "8001",
      bio: "Cape Town homeowner booking nearby helpers for weekend projects.",
      last4: "2222",
      bankName: "FNB",
    },
    {
      email: "chioma@bunny.app",
      name: "Chioma Adeyemi",
      country: "NG",
      city: "Lagos",
      postalCode: "101241",
      bio: "Lagos small-business owner. I hire helpers for shop and apartment jobs.",
      last4: "3333",
      bankName: "GTBank",
    },
  ];

  const createdHirers = [maya];
  for (const item of internationalHirers) {
    const hirer = await prisma.user.create({
      data: {
        email: item.email,
        passwordHash,
        name: item.name,
        country: item.country,
        city: item.city,
        postalCode: item.postalCode,
        currency: currencyForCountry(item.country),
        bio: item.bio,
        membershipStatus: "active",
        membershipExpiresAt: inThirtyDays,
        membershipSource: "in_app",
      },
    });
    await prisma.savedPaymentMethod.create({
      data: {
        userId: hirer.id,
        type: "card",
        brand: "Demo Visa",
        last4: item.last4,
        isDemo: true,
        isDefault: true,
      },
    });
    createdHirers.push(hirer);
  }

  const helpers: HelperSeed[] = [
    helper("jordan@bunny.app", "Jordan Hale", "US", "Austin", "78702", "Reliable helper for lifting, furniture assembly, and yard cleanups. Truck available.", "Weekdays after 3pm and weekends", "Four years helping Austin neighbors move apartments and assemble furniture.", [
      { name: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40, experience: "Apartment moves and stair carries." },
      { name: "Furniture Assembly", rateType: "flat", rateAmount: 70, experience: "IKEA and article builds." },
      { name: "Yard Work & Lawn Care", rateType: "hourly", rateAmount: 35, experience: "Leaf cleanup and hedge trim." },
    ], "Chase", "6789"),
    helper("priya@bunny.app", "Priya Shah", "US", "Austin", "78745", "Detail-oriented cleaner, organizer, and personal assistant.", "Evenings and weekends", "Home resets, closet organizing, and errand support.", [
      { name: "Home Cleaning", rateType: "hourly", rateAmount: 38, experience: "Kitchens, baths, and weekly resets." },
      { name: "Organizing & Decluttering", rateType: "hourly", rateAmount: 36, experience: "Closets, garages, and paperwork." },
      { name: "Virtual / Personal Assistant", rateType: "hourly", rateAmount: 32, experience: "Scheduling, returns, and admin help." },
    ], "Bank of America", "2211"),
    helper("luis@bunny.app", "Luis Ortega", "US", "Austin", "78751", "Tech help, smart-home setup, and handy repairs.", "Most evenings", "Smart-home installs and small household repairs.", [
      { name: "Computer & Phone Tech Help", rateType: "hourly", rateAmount: 45, experience: "Wi-Fi mesh, printers, and laptops." },
      { name: "Handyman & Repairs", rateType: "hourly", rateAmount: 42, experience: "Shelves, doors, and fixtures." },
      { name: "Smart Home Setup", rateType: "flat", rateAmount: 90, experience: "Cameras, thermostats, and speakers." },
    ], "Ally", "3344"),
    helper("casey@bunny.app", "Casey Nguyen", "US", "Austin", "78704", "Painter and basic plumbing/electrical helper for small home projects.", "Weekends", "Interior rooms, faucets, and light fixtures.", [
      { name: "Painting & Drywall", rateType: "hourly", rateAmount: 40, experience: "Bedrooms, trim, and patch repair." },
      { name: "Plumbing Basics", rateType: "flat", rateAmount: 85, experience: "Faucets, clogs, and fixture swaps." },
      { name: "Electrical Basics", rateType: "flat", rateAmount: 75, experience: "Bulbs, switches, and simple installs." },
    ], "Chase", "9090"),
    helper("riley@bunny.app", "Riley Brooks", "US", "Austin", "78703", "Pet walks, car washes, and grocery runs around central Austin.", "Mornings and weekends", "Daily dog walks and driveway detailing.", [
      { name: "Pet Care & Dog Walking", rateType: "flat", rateAmount: 25, experience: "30-minute neighborhood walks." },
      { name: "Car Wash & Detailing", rateType: "flat", rateAmount: 55, experience: "Exterior wash and interior vacuum." },
      { name: "Grocery & Shopping Errands", rateType: "hourly", rateAmount: 28, experience: "Grocery and pharmacy runs." },
    ], "Capital One", "1212"),
    helper("morgan@bunny.app", "Morgan Ellis", "US", "Austin", "78705", "Tutor, trainer, DJ, and event helper.", "Weeknights", "Study sessions, workouts, and small parties.", [
      { name: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 50, experience: "Math, writing, and test prep." },
      { name: "Event Setup & Staffing", rateType: "hourly", rateAmount: 30, experience: "Setup, serving, and cleanup." },
      { name: "Fitness & Personal Training", rateType: "hourly", rateAmount: 55, experience: "Strength and mobility sessions." },
      { name: "Music / DJ & Entertainment", rateType: "flat", rateAmount: 180, experience: "Small parties and backyard sets." },
    ], "Wells Fargo", "5656"),
    helper("noah@bunny.app", "Noah Patel", "CA", "Toronto", "M5V 2B6", "Toronto tech helper, tutor, and courier around Queen West.", "Evenings", "Home office setup and downtown pickups.", [
      { name: "Computer & Phone Tech Help", rateType: "hourly", rateAmount: 48, experience: "Wi-Fi and laptop setup." },
      { name: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 45, experience: "French and high school science." },
      { name: "Delivery & Courier", rateType: "hourly", rateAmount: 26, experience: "Downtown pickups." },
    ], "RBC", "2468"),
    helper("chloe@bunny.app", "Chloe Martin", "CA", "Toronto", "M4Y 1X5", "Toronto helper for childcare, senior visits, meal prep, and winter junk runs.", "Weekdays", "Family support and condo cleanouts.", [
      { name: "Babysitting & Childcare", rateType: "hourly", rateAmount: 28, experience: "After-school care and evenings." },
      { name: "Senior & Companion Help", rateType: "hourly", rateAmount: 30, experience: "Companionship and appointment help." },
      { name: "Meal Prep & Home Cooking", rateType: "hourly", rateAmount: 34, experience: "Weekly meal prep." },
      { name: "Snow & Junk Removal", rateType: "hourly", rateAmount: 36, experience: "Walkway snow and bulky pickup." },
    ], "TD", "7781"),
    helper("sofia@bunny.app", "Sofia Alvarez", "MX", "Mexico City", "06700", "Roma Norte helper for deep cleans, events, and apartment setups.", "Weekends", "Apartment cleans and small gatherings.", [
      { name: "Deep Cleaning & Move-Out", rateType: "hourly", rateAmount: 180, experience: "Move-out and turnover cleans." },
      { name: "Event Setup & Staffing", rateType: "hourly", rateAmount: 160, experience: "Setup and guest support." },
      { name: "Furniture Assembly", rateType: "flat", rateAmount: 450, experience: "Wardrobes and desks." },
    ], "BBVA Mexico", "1357"),
    helper("diego@bunny.app", "Diego Ramos", "MX", "Mexico City", "03100", "Roadside help, airport runs, and pressure washing in Del Valle.", "Most days", "Tire changes and driveway washing.", [
      { name: "Roadside & Tire Help", rateType: "flat", rateAmount: 350, experience: "Jump starts and tire changes." },
      { name: "Airport & Local Rides / Help", rateType: "flat", rateAmount: 420, experience: "Airport pickup assistance." },
      { name: "Pressure Washing", rateType: "flat", rateAmount: 500, experience: "Driveways and patios." },
    ], "Banorte", "8640"),
    helper("ana@bunny.app", "Ana Souza", "BR", "Sao Paulo", "01310-100", "Sao Paulo helper for cleans, meal prep, and at-home grooming.", "Weekdays", "Apartment resets and event styling.", [
      { name: "Home Cleaning", rateType: "hourly", rateAmount: 55, experience: "Apartment cleans." },
      { name: "Meal Prep & Home Cooking", rateType: "hourly", rateAmount: 60, experience: "Weekly Brazilian meal prep." },
      { name: "Hair, Makeup & Grooming", rateType: "flat", rateAmount: 180, experience: "Event hair and makeup." },
    ], "Itau", "4419"),
    helper("camila@bunny.app", "Camila Rojas", "CO", "Bogota", "110111", "Bogota translator, assistant, and bookkeeping helper.", "Weekdays", "Bilingual admin and receipt tracking.", [
      { name: "Translation & Interpretation", rateType: "hourly", rateAmount: 45000, experience: "Spanish-English interpreting." },
      { name: "Virtual / Personal Assistant", rateType: "hourly", rateAmount: 38000, experience: "Inbox and scheduling help." },
      { name: "Bookkeeping & Tax Prep Help", rateType: "hourly", rateAmount: 50000, experience: "Receipts and invoice tracking." },
    ], "Bancolombia", "2290"),
    helper("emma@bunny.app", "Emma Walsh", "GB", "London", "SW1A 1AA", "London helper for flat moves, furniture builds, and weekend tidy-ups.", "Weekends and Friday evenings", "Shoreditch and Camden flat moves.", [
      { name: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 28, experience: "Stairs and van loading." },
      { name: "Furniture Assembly", rateType: "flat", rateAmount: 55, experience: "Wardrobes and desks." },
      { name: "Home Cleaning", rateType: "hourly", rateAmount: 22, experience: "End-of-tenancy tidy-ups." },
    ], "Barclays", "4412"),
    helper("owen@bunny.app", "Owen Clarke", "GB", "London", "E1 6AN", "East London handyman, painter, and TV mounter for rented flats.", "Weekdays", "Landlord repairs and room refreshes.", [
      { name: "Handyman & Repairs", rateType: "hourly", rateAmount: 30, experience: "Doors, shelves, and curtain rails." },
      { name: "Painting & Drywall", rateType: "hourly", rateAmount: 26, experience: "Rental refresh painting." },
      { name: "Plumbing Basics", rateType: "flat", rateAmount: 60, experience: "Taps and leaks." },
      { name: "Mounting & TV Install", rateType: "flat", rateAmount: 70, experience: "TV mounts and shelves." },
    ], "Lloyds", "7788"),
    helper("lea@bunny.app", "Lea Moreau", "FR", "Paris", "75011", "Paris translator, tutor, and photographer.", "Evenings and weekends", "Bilingual sessions and small event shoots.", [
      { name: "Translation & Interpretation", rateType: "hourly", rateAmount: 40, experience: "French-English interpreting." },
      { name: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 38, experience: "French and exam prep." },
      { name: "Photography & Video", rateType: "flat", rateAmount: 160, experience: "Portraits and small events." },
    ], "BNP Paribas", "5521"),
    helper("hans@bunny.app", "Hans Becker", "DE", "Berlin", "10115", "Berlin handyman for furniture, repairs, appliances, and courtyard tidy-ups.", "Weekdays", "Altbau repairs and IKEA builds.", [
      { name: "Furniture Assembly", rateType: "flat", rateAmount: 55, experience: "PAX wardrobes and desks." },
      { name: "Handyman & Repairs", rateType: "hourly", rateAmount: 32, experience: "Shelves and door adjustments." },
      { name: "Yard Work & Lawn Care", rateType: "hourly", rateAmount: 28, experience: "Courtyard tidy-ups." },
      { name: "Appliance Setup", rateType: "flat", rateAmount: 65, experience: "Washer and fridge setup." },
    ], "N26", "6677"),
    helper("lucia@bunny.app", "Lucia Fernandez", "ES", "Madrid", "28013", "Madrid organizer, cook, and event helper.", "Weekends", "Apartment organizing and small gatherings.", [
      { name: "Organizing & Decluttering", rateType: "hourly", rateAmount: 24, experience: "Closets and paperwork." },
      { name: "Event Setup & Staffing", rateType: "hourly", rateAmount: 22, experience: "Setup and pack-down." },
      { name: "Meal Prep & Home Cooking", rateType: "hourly", rateAmount: 26, experience: "Weekly meal prep." },
    ], "Santander", "3188"),
    helper("naledi@bunny.app", "Naledi Dlamini", "ZA", "Cape Town", "8001", "Cape Town helper for apartment moves, courier runs, and move-out cleans.", "Weekdays and Saturday mornings", "Gardens and CBD apartment help.", [
      { name: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 180, experience: "Flat moves and stairs." },
      { name: "Delivery & Courier", rateType: "hourly", rateAmount: 120, experience: "Same-day local drops." },
      { name: "Deep Cleaning & Move-Out", rateType: "hourly", rateAmount: 140, experience: "Move-out cleans." },
    ], "FNB", "5520"),
    helper("thabo@bunny.app", "Thabo Mokoena", "ZA", "Cape Town", "8005", "Yard work, car care, and pet walks in the southern suburbs.", "Mornings", "Garden tidy-ups and weekend dog walks.", [
      { name: "Yard Work & Lawn Care", rateType: "hourly", rateAmount: 150, experience: "Lawns, leaves, and hedges." },
      { name: "Car Wash & Detailing", rateType: "flat", rateAmount: 280, experience: "Driveway wash and vacuum." },
      { name: "Pet Care & Dog Walking", rateType: "flat", rateAmount: 90, experience: "Neighborhood dog walks." },
    ], "Standard Bank", "8642"),
    helper("chinedu@bunny.app", "Chinedu Okafor", "NG", "Lagos", "101241", "Lagos tech helper for devices, websites, and courier runs.", "Evenings", "Phone setup and small business pages.", [
      { name: "Computer & Phone Tech Help", rateType: "hourly", rateAmount: 8000, experience: "Phones, laptops, and Wi-Fi." },
      { name: "Website & Social Media Help", rateType: "hourly", rateAmount: 9000, experience: "Simple sites and social profiles." },
      { name: "Delivery & Courier", rateType: "hourly", rateAmount: 4500, experience: "Island and mainland drops." },
    ], "GTBank", "1904"),
    helper("amina@bunny.app", "Amina Bello", "NG", "Lagos", "100001", "Lagos helper for home cleans, grocery runs, and waiting in line.", "Weekdays", "Market runs and apartment resets.", [
      { name: "Home Cleaning", rateType: "hourly", rateAmount: 5000, experience: "Apartment cleans." },
      { name: "Grocery & Shopping Errands", rateType: "hourly", rateAmount: 4000, experience: "Market and pharmacy runs." },
      { name: "Waiting in Line / Pickup", rateType: "hourly", rateAmount: 3500, experience: "Queue holding and pickups." },
    ], "Access Bank", "6733"),
    helper("wanjiku@bunny.app", "Wanjiku Mwangi", "KE", "Nairobi", "00100", "Nairobi tutor, companion, and personal assistant.", "Weekdays", "Homework help and senior visits.", [
      { name: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 1200, experience: "Math and English homework." },
      { name: "Senior & Companion Help", rateType: "hourly", rateAmount: 900, experience: "Companionship and errands." },
      { name: "Virtual / Personal Assistant", rateType: "hourly", rateAmount: 1000, experience: "Admin and scheduling." },
    ], "Equity Bank", "4482"),
    helper("otieno@bunny.app", "Otieno Odhiambo", "KE", "Nairobi", "00200", "Nairobi helper for moves, appliance setup, and TV mounting.", "Weekends", "Apartment setups and wall mounts.", [
      { name: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 1100, experience: "Flat moves and stairs." },
      { name: "Appliance Setup", rateType: "flat", rateAmount: 2500, experience: "Washer and cooker setup." },
      { name: "Mounting & TV Install", rateType: "flat", rateAmount: 2800, experience: "TV mounts and shelves." },
    ], "KCB", "9012"),
    helper("fatima@bunny.app", "Fatima Al Mansoori", "AE", "Dubai", "00000", "Dubai helper for events, photography, and grooming.", "Evenings and weekends", "Villa events and at-home styling.", [
      { name: "Event Setup & Staffing", rateType: "hourly", rateAmount: 80, experience: "Setup and guest support." },
      { name: "Photography & Video", rateType: "flat", rateAmount: 450, experience: "Portraits and small events." },
      { name: "Hair, Makeup & Grooming", rateType: "flat", rateAmount: 280, experience: "Event hair and makeup." },
    ], "Emirates NBD", "3340"),
    helper("omar@bunny.app", "Omar Haddad", "AE", "Dubai", "00000", "Dubai helper for airport assistance, courier runs, and smart-home setup.", "Most days", "Marina and Downtown support.", [
      { name: "Airport & Local Rides / Help", rateType: "flat", rateAmount: 180, experience: "Airport arrival help." },
      { name: "Delivery & Courier", rateType: "hourly", rateAmount: 70, experience: "Same-day Dubai drops." },
      { name: "Smart Home Setup", rateType: "flat", rateAmount: 220, experience: "Cameras and speakers." },
    ], "ADCB", "7811"),
    helper("ananya@bunny.app", "Ananya Iyer", "IN", "Mumbai", "400001", "Mumbai tutor, bookkeeper, and translator.", "Evenings", "Exam prep and small-business books.", [
      { name: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 700, experience: "Math and science tutoring." },
      { name: "Bookkeeping & Tax Prep Help", rateType: "hourly", rateAmount: 800, experience: "Receipts and GST paperwork." },
      { name: "Translation & Interpretation", rateType: "hourly", rateAmount: 750, experience: "Hindi-English interpreting." },
    ], "HDFC", "2208"),
    helper("arjun@bunny.app", "Arjun Mehta", "IN", "Mumbai", "400050", "Mumbai tech helper for devices, appliances, and basic electrical work.", "Weekdays", "Bandra apartment setups.", [
      { name: "Computer & Phone Tech Help", rateType: "hourly", rateAmount: 650, experience: "Wi-Fi and laptop setup." },
      { name: "Appliance Setup", rateType: "flat", rateAmount: 1200, experience: "AC and washer setup." },
      { name: "Electrical Basics", rateType: "flat", rateAmount: 900, experience: "Switches and light installs." },
    ], "ICICI", "5591"),
    helper("maria@bunny.app", "Maria Santos", "PH", "Manila", "1000", "Manila helper for cleans, childcare, and meal prep.", "Weekdays", "Condo resets and family support.", [
      { name: "Home Cleaning", rateType: "hourly", rateAmount: 250, experience: "Condo cleans." },
      { name: "Babysitting & Childcare", rateType: "hourly", rateAmount: 220, experience: "After-school care." },
      { name: "Meal Prep & Home Cooking", rateType: "hourly", rateAmount: 280, experience: "Weekly meal prep." },
    ], "BDO", "4477"),
    helper("jose@bunny.app", "Jose Reyes", "PH", "Manila", "1200", "Manila helper for moves, courier runs, and roadside tire help.", "Most days", "Makati and BGC support.", [
      { name: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 300, experience: "Condo moves." },
      { name: "Delivery & Courier", rateType: "hourly", rateAmount: 220, experience: "Same-day metro drops." },
      { name: "Roadside & Tire Help", rateType: "flat", rateAmount: 800, experience: "Jump starts and tire changes." },
    ], "BPI", "6620"),
    helper("yuki@bunny.app", "Yuki Tanaka", "JP", "Tokyo", "150-0001", "Tokyo organizer, tech helper, and translator.", "Evenings", "Apartment organizing and device setup.", [
      { name: "Organizing & Decluttering", rateType: "hourly", rateAmount: 3500, experience: "Small-space organizing." },
      { name: "Computer & Phone Tech Help", rateType: "hourly", rateAmount: 4000, experience: "Wi-Fi and phone setup." },
      { name: "Translation & Interpretation", rateType: "hourly", rateAmount: 4500, experience: "Japanese-English interpreting." },
    ], "MUFG", "1188"),
    helper("haruto@bunny.app", "Haruto Sato", "JP", "Tokyo", "160-0022", "Tokyo helper for furniture, repairs, and junk removal.", "Weekends", "Apartment setups and haul-away.", [
      { name: "Furniture Assembly", rateType: "flat", rateAmount: 6000, experience: "Desks and wardrobes." },
      { name: "Handyman & Repairs", rateType: "hourly", rateAmount: 3800, experience: "Shelves and fixtures." },
      { name: "Snow & Junk Removal", rateType: "hourly", rateAmount: 3600, experience: "Bulky junk pickup." },
    ], "SMBC", "9044"),
    helper("wei@bunny.app", "Wei Ling Tan", "SG", "Singapore", "018956", "Singapore helper for courier runs, groceries, and assistant tasks.", "Weekdays", "CBD errands and admin help.", [
      { name: "Delivery & Courier", rateType: "hourly", rateAmount: 22, experience: "Same-day islandwide drops." },
      { name: "Grocery & Shopping Errands", rateType: "hourly", rateAmount: 20, experience: "Grocery and pharmacy runs." },
      { name: "Virtual / Personal Assistant", rateType: "hourly", rateAmount: 28, experience: "Admin and scheduling." },
    ], "DBS", "3301"),
    helper("nurul@bunny.app", "Nurul Rahman", "SG", "Singapore", "238859", "Singapore helper for pets, tutoring, and fitness sessions.", "Evenings", "Park walks and home workouts.", [
      { name: "Pet Care & Dog Walking", rateType: "flat", rateAmount: 28, experience: "Neighborhood walks." },
      { name: "Tutoring & Homework Help", rateType: "hourly", rateAmount: 45, experience: "Primary school homework." },
      { name: "Fitness & Personal Training", rateType: "hourly", rateAmount: 60, experience: "Home workouts." },
    ], "OCBC", "7725"),
    helper("amelia@bunny.app", "Amelia Grant", "AU", "Sydney", "2000", "Sydney helper for events, pets, assistant tasks, and custom jobs.", "Weekends", "Harbour-side events and weekday errands.", [
      { name: "Event Setup & Staffing", rateType: "hourly", rateAmount: 38, experience: "Setup and pack-down." },
      { name: "Pet Care & Dog Walking", rateType: "flat", rateAmount: 30, experience: "Park walks." },
      { name: "Virtual / Personal Assistant", rateType: "hourly", rateAmount: 36, experience: "Admin and waiting in line." },
      { name: "Custom / Anything Else", rateType: "hourly", rateAmount: 34, experience: "Flexible local help." },
    ], "CommBank", "3141"),
    helper("jack@bunny.app", "Jack Nguyen", "AU", "Sydney", "2010", "Sydney helper for yards, pressure washing, and junk removal.", "Weekdays", "Eastern suburbs outdoor jobs.", [
      { name: "Yard Work & Lawn Care", rateType: "hourly", rateAmount: 40, experience: "Lawns and hedges." },
      { name: "Pressure Washing", rateType: "flat", rateAmount: 160, experience: "Driveways and decks." },
      { name: "Snow & Junk Removal", rateType: "hourly", rateAmount: 42, experience: "Garage cleanouts." },
    ], "Westpac", "8802"),
  ];

  const createdHelpers = [];
  for (const item of helpers) {
    const currency = currencyForCountry(item.country);
    const rail = bankRailForCountry(item.country);
    const user = await prisma.user.create({
      data: {
        email: item.email,
        passwordHash,
        name: item.name,
        country: item.country,
        city: item.city,
        postalCode: item.postalCode,
        currency,
        bio: item.bio,
        skills: JSON.stringify(item.categories.map((category) => category.name)),
        offerServices: true,
        availability: item.availability,
        serviceExperience: item.experience,
        membershipStatus: "active",
        membershipExpiresAt: inThirtyDays,
        membershipSource: "demo",
        payoutAccountStatus: "active",
        payoutBankName: item.payoutBankName,
        payoutAccountType: "checking",
        payoutLast4: item.payoutLast4,
        payoutCountry: item.country,
        payoutRail: rail,
        payoutBankNickname: `${item.payoutBankName} ${rail}`,
        payoutBankToken: `BA-${item.payoutLast4}${item.country}`,
        availableToday: ["jordan", "priya", "emma", "naledi", "chinedu", "owen"].includes(item.email.split("@")[0]),
        bringsOwnTools: ["jordan", "luis", "casey", "owen", "hans"].includes(item.email.split("@")[0]),
        hasTruckVan: ["jordan", "luis", "naledi", "jose"].includes(item.email.split("@")[0]),
      },
    });
    for (const category of item.categories) {
      await prisma.helperService.create({
        data: {
          userId: user.id,
          category: category.name,
          title: category.name,
          description: category.experience,
          isCustom: false,
          categoryGroup: categoryByName(category.name)?.group || "",
          rateType: category.rateType,
          rateAmount: category.rateAmount,
          currency,
          experience: category.experience,
        },
      });
    }
    createdHelpers.push(user);
  }

  const jordan = createdHelpers.find((item) => item.email === "jordan@bunny.app")!;
  await prisma.user.update({
    where: { id: jordan.id },
    data: {
      verifiedBadge: true,
      backgroundCheckedBadge: true,
      backgroundCheckStatus: "clear",
      checkrCandidateId: `sim_candidate_${jordan.id}`,
      checkrReportId: `sim_report_${jordan.id}`,
    },
  });
  const pending = await prisma.job.create({
    data: {
      posterId: maya.id,
      hiredHelperId: jordan.id,
      title: "Moving & Heavy Lifting with Jordan Hale",
      category: "Moving & Heavy Lifting",
      description: "Need help moving a sofa and two bookcases this Saturday morning.",
      country: "US",
      city: "Austin",
      neighborhood: "Zilker",
      postalCode: "78704",
      address: "1200 Barton Springs Rd",
      preferredDate: "2026-12-27",
      preferredTime: "09:00",
      budgetType: "hourly",
      budgetAmount: 80,
      hours: 2,
      currency: "USD",
      agreedAmount: 80,
      status: "pending_acceptance",
    },
  });
  await prisma.jobPayment.create({
    data: {
      jobId: pending.id,
      hirerId: maya.id,
      workerId: jordan.id,
      amount: 80,
      currency: "USD",
      status: "held_in_escrow",
      receiptNumber: "RCPT-MOVE80A",
    },
  });

  const completedAt = new Date();
  completedAt.setDate(completedAt.getDate() - 4);
  const acceptedAt = new Date(completedAt.getTime() - 10 * 60 * 1000);
  const completed = await prisma.job.create({
    data: {
      posterId: maya.id,
      hiredHelperId: jordan.id,
      title: "Furniture Assembly with Jordan Hale",
      category: "Furniture Assembly",
      description: "Assembled a desk and two bookcases in the spare room.",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      address: "1200 Barton Springs Rd",
      budgetType: "flat",
      budgetAmount: 70,
      currency: "USD",
      agreedAmount: 70,
      status: "completed",
      acceptedAt,
      checkedInAt: completedAt,
      completionNote: "Desk and bookcases assembled and packed away.",
      createdAt: new Date(acceptedAt.getTime() - 8 * 60 * 1000),
    },
  });
  await prisma.jobPayment.create({
    data: {
      jobId: completed.id,
      hirerId: maya.id,
      workerId: jordan.id,
      amount: 70,
      currency: "USD",
      status: "released",
      receiptNumber: "RCPT-DESK70A",
      releasedAt: completedAt,
    },
  });
  await prisma.review.create({
    data: {
      jobId: completed.id,
      reviewerId: maya.id,
      revieweeId: jordan.id,
      rating: 5,
      comment: "Careful assembly and fast replies.",
    },
  });
  await seedJobPhoto({ jobId: completed.id, uploadedById: jordan.id, kind: "completion", rgb: [225, 29, 116] });
  await seedJobPhoto({ jobId: completed.id, uploadedById: jordan.id, kind: "completion", rgb: [236, 72, 153] });
  await prisma.favorite.create({
    data: { hirerId: maya.id, helperId: jordan.id },
  });

  const disputed = await prisma.job.create({
    data: {
      posterId: maya.id,
      hiredHelperId: jordan.id,
      title: "Handyman & Repairs with Jordan Hale",
      category: "Handyman & Repairs",
      description: "Hang two shelves in the hallway and patch the old holes.",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      address: "1200 Barton Springs Rd",
      budgetType: "flat",
      budgetAmount: 55,
      currency: "USD",
      agreedAmount: 55,
      status: "disputed",
      checkInPin: "4821",
      acceptedAt: new Date(Date.now() - 6 * 60 * 60 * 1000),
      checkedInAt: new Date(Date.now() - 5 * 60 * 60 * 1000),
      completionNote: "Shelves are up, but one bracket still feels loose.",
    },
  });
  await prisma.jobPayment.create({
    data: {
      jobId: disputed.id,
      hirerId: maya.id,
      workerId: jordan.id,
      amount: 55,
      currency: "USD",
      status: "disputed",
      receiptNumber: "RCPT-SHELF55A",
    },
  });
  await prisma.message.createMany({
    data: [
      { jobId: disputed.id, senderId: maya.id, body: "The left shelf is tilting toward the door." },
      { jobId: disputed.id, senderId: jordan.id, body: "I can come back this evening with a longer anchor." },
    ],
  });
  await prisma.dispute.create({
    data: {
      jobId: disputed.id,
      hirerId: maya.id,
      reason: "incomplete_work",
      details: "The left shelf is not level and one wall anchor is missing.",
      status: "open",
    },
  });
  await seedJobPhoto({ jobId: disputed.id, uploadedById: jordan.id, kind: "completion", rgb: [190, 24, 93] });
  await seedJobPhoto({ jobId: disputed.id, uploadedById: maya.id, kind: "dispute", rgb: [157, 23, 77] });
  await prisma.jobPhoto.updateMany({
    where: { jobId: disputed.id },
    data: { legalHold: true, legalHoldReason: "Open dispute" },
  });

  const customServices = [
    {
      email: "jordan@bunny.app",
      title: "Piano moving and tight staircases",
      description: "Two-person piano and antique furniture moves through narrow Austin stairwells.",
      rateType: "flat" as const,
      rateAmount: 220,
      categoryGroup: "Moving, Cleaning & Outdoors",
    },
    {
      email: "priya@bunny.app",
      title: "Airbnb turnover restock",
      description: "Same-day linen reset, toiletry restock, and photo-ready staging between guests.",
      rateType: "flat" as const,
      rateAmount: 95,
      categoryGroup: "Custom / Anything Else",
    },
    {
      email: "emma@bunny.app",
      title: "Flat viewing companion",
      description: "Join London flat viewings, take notes and photos, and flag damp or repair issues.",
      rateType: "hourly" as const,
      rateAmount: 26,
      categoryGroup: "Custom / Anything Else",
    },
    {
      email: "chinedu@bunny.app",
      title: "POS and small-shop setup",
      description: "Install card readers, receipt printers, and a simple inventory sheet for Lagos shops.",
      rateType: "flat" as const,
      rateAmount: 25000,
      categoryGroup: "Tech, Business & Admin",
    },
    {
      email: "amelia@bunny.app",
      title: "Harbour picnic setup",
      description: "Collect supplies, set up a picnic, and pack down after a Sydney harbour afternoon.",
      rateType: "flat" as const,
      rateAmount: 140,
      categoryGroup: "Events & Creative",
    },
  ];

  for (const item of customServices) {
    const helperUser = createdHelpers.find((entry) => entry.email === item.email);
    if (!helperUser) throw new Error(`Missing helper for custom service ${item.title}`);
    await prisma.helperService.create({
      data: {
        userId: helperUser.id,
        category: CUSTOM_CATEGORY_NAME,
        title: item.title,
        description: item.description,
        isCustom: true,
        categoryGroup: item.categoryGroup,
        rateType: item.rateType,
        rateAmount: item.rateAmount,
        currency: helperUser.currency,
        experience: item.description,
      },
    });
  }

  const missing = JOB_CATEGORY_CATALOG.filter(
    (category) =>
      category.slug !== "dating" &&
      !helpers.some((item) => item.categories.some((entry) => entry.name === category.name)),
  );
  if (missing.length) {
    throw new Error(`Seed is missing helpers for: ${missing.map((item) => item.name).join(", ")}`);
  }

  const requiredCountries = ["US", "CA", "MX", "BR", "CO", "GB", "FR", "DE", "ES", "ZA", "NG", "KE", "AE", "IN", "PH", "JP", "SG", "AU"];
  const missingCountries = requiredCountries.filter((code) => !helpers.some((item) => item.country === code));
  if (missingCountries.length) {
    throw new Error(`Seed is missing helpers for countries: ${missingCountries.join(", ")}`);
  }

  const olivia = createdHirers.find((item) => item.email === "olivia@bunny.app")!;
  const lerato = createdHirers.find((item) => item.email === "lerato@bunny.app")!;
  const chioma = createdHirers.find((item) => item.email === "chioma@bunny.app")!;
  const emma = createdHelpers.find((item) => item.email === "emma@bunny.app")!;

  const customRequests = [
    {
      posterId: maya.id,
      title: "Hold a spot in the Saturday farmers market line",
      description: "Need someone to wait in the Barton Springs farmers market line from 7:30am and text me when the pastry stall opens.",
      categoryGroup: "Custom / Anything Else",
      country: "US",
      city: "Austin",
      county: "Travis County",
      postalCode: "78704",
      preferredDate: "2026-12-27",
      preferredTime: "07:30",
      budgetType: "flat",
      budgetAmount: 35,
      currency: "USD",
    },
    {
      posterId: olivia.id,
      title: "Collect keys and wait for a sofa delivery",
      description: "Please collect spare keys from the concierge in Pimlico, wait for the sofa delivery, and send photos once it is in the lounge.",
      categoryGroup: "Moving, Cleaning & Outdoors",
      country: "GB",
      city: "London",
      county: "Greater London",
      postalCode: "SW1V 3EN",
      preferredDate: "2026-12-29",
      preferredTime: "11:00",
      budgetType: "hourly",
      budgetAmount: 22,
      hours: 3,
      currency: "GBP",
    },
    {
      posterId: lerato.id,
      title: "Assemble a patio set before New Year guests",
      description: "Need help assembling a four-seat patio set and moving the old chairs into the garage before family arrives.",
      categoryGroup: "Home & Repairs",
      country: "ZA",
      city: "Cape Town",
      county: "City of Cape Town",
      postalCode: "8001",
      preferredDate: "2026-12-30",
      preferredTime: "10:00",
      budgetType: "flat",
      budgetAmount: 650,
      currency: "ZAR",
    },
    {
      posterId: chioma.id,
      title: "Queue at the bank and drop off shop receipts",
      description: "Need a helper to queue at the bank on Lagos Island, deposit the weekend takings, and drop stamped receipts back at the shop.",
      categoryGroup: "Tech, Business & Admin",
      country: "NG",
      city: "Lagos",
      county: "Lagos Island",
      postalCode: "101241",
      preferredDate: "2026-12-28",
      preferredTime: "09:00",
      budgetType: "flat",
      budgetAmount: 18000,
      currency: "NGN",
    },
    {
      posterId: maya.id,
      title: "Photograph a rental listing this weekend",
      description: "Need clear phone photos of a two-bedroom rental, including kitchen, bathrooms, and the backyard, for a listing update.",
      categoryGroup: "Events & Creative",
      country: "US",
      city: "Austin",
      county: "Travis County",
      postalCode: "78702",
      preferredDate: "2026-12-28",
      preferredTime: "14:00",
      budgetType: "flat",
      budgetAmount: 90,
      currency: "USD",
    },
    {
      posterId: maya.id,
      title: "Help unload a moving truck in Towson",
      description: "Need two hours of help unloading boxes and a sofa from a moving truck into a townhouse in Towson.",
      categoryGroup: "Moving, Cleaning & Outdoors",
      country: "US",
      city: "Towson",
      county: "Baltimore County",
      postalCode: "21204",
      preferredDate: "2026-12-28",
      preferredTime: "09:00",
      budgetType: "hourly",
      budgetAmount: 32,
      hours: 2,
      currency: "USD",
    },
    {
      posterId: maya.id,
      title: "Assemble a crib in Columbia",
      description: "Need a helper to assemble a crib and dresser in a nursery before family arrives this weekend.",
      categoryGroup: "Home & Repairs",
      country: "US",
      city: "Columbia",
      county: "Howard County",
      postalCode: "21044",
      preferredDate: "2026-12-29",
      preferredTime: "13:00",
      budgetType: "flat",
      budgetAmount: 85,
      currency: "USD",
    },
    {
      posterId: maya.id,
      title: "Yard cleanup in Annapolis",
      description: "Need leaves bagged and a small hedge trimmed at a house near downtown Annapolis.",
      categoryGroup: "Moving, Cleaning & Outdoors",
      country: "US",
      city: "Annapolis",
      county: "Anne Arundel County",
      postalCode: "21401",
      preferredDate: "2026-12-30",
      preferredTime: "10:00",
      budgetType: "flat",
      budgetAmount: 70,
      currency: "USD",
    },
    {
      posterId: maya.id,
      title: "Grocery drop-off in Los Angeles",
      description: "Need a helper to pick up a grocery order in Hollywood and drop it at an apartment in Los Feliz.",
      categoryGroup: "Auto & Errands",
      country: "US",
      city: "Los Angeles",
      county: "Los Angeles County",
      postalCode: "90027",
      preferredDate: "2026-12-27",
      preferredTime: "16:00",
      budgetType: "flat",
      budgetAmount: 40,
      currency: "USD",
    },
    {
      posterId: maya.id,
      title: "Furniture assembly in Brooklyn",
      description: "Need a helper to assemble a bed frame and two nightstands in a walk-up apartment in Brooklyn.",
      categoryGroup: "Home & Repairs",
      country: "US",
      city: "Brooklyn",
      county: "Kings County",
      postalCode: "11215",
      preferredDate: "2026-12-28",
      preferredTime: "11:30",
      budgetType: "flat",
      budgetAmount: 95,
      currency: "USD",
    },
    {
      posterId: maya.id,
      title: "Coffee date companion this Sunday",
      description: "Looking for a dating companion for a casual coffee meetup and conversation in Austin.",
      category: "Dating",
      categoryGroup: "Events & Creative",
      country: "US",
      city: "Austin",
      county: "Travis County",
      postalCode: "78704",
      preferredDate: "2026-12-27",
      preferredTime: "11:00",
      budgetType: "flat",
      budgetAmount: 40,
      currency: "USD",
    },
  ];

  const createdRequests = [];
  for (const item of customRequests) {
    createdRequests.push(
      await prisma.job.create({
        data: {
          ...item,
          category: "category" in item && item.category ? item.category : CUSTOM_CATEGORY_NAME,
          isCustomRequest: true,
          status: "open",
        },
      }),
    );
  }

  await prisma.offer.create({
    data: {
      jobId: createdRequests[0].id,
      helperId: jordan.id,
      message: "I can hold the pastry line and text photos when the stall opens.",
      rateNote: "Includes a 45-minute wait",
      proposedAmount: 35,
      status: "pending",
    },
  });
  await prisma.offer.create({
    data: {
      jobId: createdRequests[1].id,
      helperId: emma.id,
      message: "I can collect the keys, wait for the sofa, and send lounge photos.",
      rateNote: "Three hours on site",
      proposedAmount: 66,
      status: "pending",
    },
  });

  const activeMembers = await prisma.user.findMany({ where: { membershipStatus: "active" } });
  for (const member of activeMembers) {
    await prisma.membershipPayment.create({
      data: {
        userId: member.id,
        referenceCode: `BN-${member.id.slice(-6).toUpperCase()}`,
        status: "approved",
        source: member.membershipSource || "in_app",
        amount: 0.99,
        currency: "USD",
        methodLabel: "In-app checkout",
        receiptNumber: `RCPT-MEM-${member.id.slice(-6).toUpperCase()}`,
        note: "Bunny $0.99 USD membership",
        submittedAt: member.createdAt,
        paidAt: member.createdAt,
        reviewedAt: member.createdAt,
      },
    });
  }

  await prisma.ownerBankAccount.create({
    data: {
      bankName: "Chase",
      holderName: "Raafay Kaleem",
      country: "US",
      currency: "USD",
      rail: "ach",
      accountType: "checking",
      last4: "4242",
      bankToken: "BA-OWNER4242",
      isPrimary: true,
    },
  });

  const datingSeeds = [
    {
      email: "amelia@bunny.app",
      age: 29,
      bio: "Sydney local who likes harbour walks, live music, and easy Sunday coffee.",
      interests: ["Coffee", "Live music", "Harbour walks"],
      intentTags: ["Coffee / Casual Date", "Friends First"],
      lookingFor: "Casual coffee or dinner dates and friendly social introductions.",
      gender: "woman",
      interestedIn: ["man", "woman", "non_binary"],
      promptQuestion: "A perfect Sunday looks like",
      promptAnswer: "A harbour walk, then coffee somewhere quiet.",
      county: "City of Sydney",
      colors: [[225, 29, 116], [236, 72, 153], [249, 168, 212]] as Array<[number, number, number]>,
    },
    {
      email: "maya@bunny.app",
      age: 31,
      bio: "Austin homeowner who likes farmers markets, live music, and low-key first dates.",
      interests: ["Farmers markets", "Tacos", "Live music"],
      intentTags: ["Coffee / Casual Date", "Activity Date"],
      lookingFor: "Casual dating meetups and coffee conversations.",
      gender: "woman",
      interestedIn: ["man", "woman", "non_binary"],
      promptQuestion: "Ask me about",
      promptAnswer: "The best breakfast taco within walking distance.",
      county: "Travis County",
      colors: [[190, 24, 93], [244, 114, 182], [253, 242, 248]] as Array<[number, number, number]>,
    },
    {
      email: "lea@bunny.app",
      age: 27,
      bio: "Paris translator who likes galleries, bookshops, and evening walks.",
      interests: ["Galleries", "Books", "Evening walks"],
      intentTags: ["Long-Term Dating", "Friends First"],
      lookingFor: "Social introductions and relaxed dinner dates.",
      gender: "woman",
      interestedIn: ["man", "woman", "non_binary"],
      promptQuestion: "I geek out about",
      promptAnswer: "Tiny bookshops and neighborhood galleries.",
      county: "Paris",
      colors: [[157, 23, 77], [251, 113, 133], [255, 241, 242]] as Array<[number, number, number]>,
    },
  ];
  for (const item of datingSeeds) {
    const person = [...createdHelpers, ...createdHirers].find((entry) => entry.email === item.email);
    if (!person) continue;
    const dateOfBirth = `${new Date().getFullYear() - item.age}-06-15`;
    await prisma.user.update({
      where: { id: person.id },
      data: { dateOfBirth, ageVerifiedAt: new Date() },
    });
    const profile = await prisma.datingProfile.create({
      data: {
        userId: person.id,
        bio: item.bio,
        age: item.age,
        dateOfBirth,
        ageVerifiedAt: new Date(),
        interests: JSON.stringify(item.interests),
        intentTags: JSON.stringify(item.intentTags),
        lookingFor: item.lookingFor,
        gender: item.gender,
        interestedIn: JSON.stringify(item.interestedIn),
        lastActiveAt: new Date(),
        promptQuestion: item.promptQuestion,
        promptAnswer: item.promptAnswer,
        country: person.country,
        city: person.city,
        county: item.county,
        active: true,
      },
    });
    for (const [index, rgb] of item.colors.entries()) {
      const filePath = await storePhotoObject({
        jobId: `dating-${profile.id}`,
        mimeType: "image/png",
        buffer: solidPng(640, 800, rgb, 28),
      });
      await prisma.datingPhoto.create({
        data: {
          profileId: profile.id,
          mimeType: "image/png",
          filePath,
          sortOrder: index,
          isPrimary: index === 0,
        },
      });
    }
  }

  const marketplaceSeeds = [
    {
      sellerId: jordan.id,
      title: "Oak dining table with 6 chairs",
      description: "Solid oak dining set in good condition. Small wear on one chair leg. Pickup in Austin.",
      priceCents: 22000,
      category: "Furniture",
      condition: "good",
      county: "Travis",
      city: "Austin",
      rgb: [196, 149, 106] as [number, number, number],
    },
    {
      sellerId: maya.id,
      title: "Mirrorless camera kit",
      description: "Camera body, 35mm lens, and bag. Lightly used, includes original strap.",
      priceCents: 48000,
      category: "Electronics",
      condition: "like_new",
      county: "Travis",
      city: "Austin",
      rgb: [80, 90, 110] as [number, number, number],
    },
    {
      sellerId: jordan.id,
      title: "Kids bike, free pickup",
      description: "Kids bike ready for a new rider. Free stuff, pickup only this weekend.",
      priceCents: 0,
      category: "Free Stuff",
      condition: "fair",
      county: "Travis",
      city: "Austin",
      rgb: [225, 29, 116] as [number, number, number],
    },
  ];

  for (const item of marketplaceSeeds) {
    const listing = await prisma.marketplaceListing.create({
      data: {
        sellerId: item.sellerId,
        title: item.title,
        description: item.description,
        priceCents: item.priceCents,
        negotiable: item.priceCents > 0,
        category: item.category,
        condition: item.condition,
        fulfillment: "pickup",
        country: "US",
        state: "TX",
        county: item.county,
        city: item.city,
        status: "active",
      },
    });
    for (let index = 0; index < 3; index += 1) {
      const buffer = solidPng(640, 420, item.rgb);
      const filePath = await storePhotoObject({ jobId: `market-${listing.id}`, mimeType: "image/png", buffer });
      await prisma.marketplaceListingPhoto.create({
        data: {
          listingId: listing.id,
          uploadedById: item.sellerId,
          mimeType: "image/png",
          filePath,
          sortOrder: index,
          isCover: index === 0,
        },
      });
    }
  }
  const mayaDater = await prisma.user.findUnique({ where: { email: "maya@bunny.app" } });
  const leaDater = await prisma.user.findUnique({ where: { email: "lea@bunny.app" } });
  const ameliaDater = await prisma.user.findUnique({ where: { email: "amelia@bunny.app" } });
  if (mayaDater && leaDater) {
    await prisma.datingAction.createMany({
      data: [
        { fromUserId: mayaDater.id, toUserId: leaDater.id, action: "interested", introNote: "Coffee this weekend?" },
        { fromUserId: leaDater.id, toUserId: mayaDater.id, action: "interested", introNote: "Yes, a quiet cafe works." },
      ],
    });
  }
  if (ameliaDater && leaDater) {
    await prisma.datingReport.create({
      data: {
        reporterId: ameliaDater.id,
        reportedId: leaDater.id,
        reason: "safety",
        details: "Please review this Dating profile.",
      },
    });
  }
  await prisma.marketplaceListing.updateMany({
    where: { title: "Kids bike, free pickup" },
    data: { status: "pending" },
  });
  const cameraListing = await prisma.marketplaceListing.findFirst({ where: { title: "Mirrorless camera kit" } });
  if (cameraListing && jordan) {
    await prisma.marketplaceReport.create({
      data: {
        listingId: cameraListing.id,
        reporterId: jordan.id,
        reason: "misleading",
        details: "Please confirm the camera kit photos match the listing.",
      },
    });
    await prisma.marketplaceOffer.create({
      data: {
        listingId: cameraListing.id,
        buyerId: jordan.id,
        amountCents: 42000,
        message: "Would you take this offer for pickup this weekend?",
      },
    });
  }

  await prisma.user.update({ where: { email: "amelia@bunny.app" }, data: { verifiedBadge: true } });

  await prisma.user.updateMany({ data: { emailVerified: true, emailVerifiedAt: new Date() } });
  await ensurePlatformDefaults();

  console.log("Seeded Bunny with worldwide category helpers, custom services, custom job requests, a pending booking, and in-app membership data.");
  console.log("Demo logins (password123):");
  console.log("  admin@bunny.app   owner / admin");
  console.log("  maya@bunny.app    Austin hirer, active member");
  console.log("  olivia@bunny.app  London hirer, active member");
  console.log("  lerato@bunny.app  Cape Town hirer, active member");
  console.log("  chioma@bunny.app  Lagos hirer, active member");
  console.log("  jordan@bunny.app  Austin helper");
  console.log("  emma@bunny.app    London helper, GBP");
  console.log("  chinedu@bunny.app Lagos helper, NGN");
  console.log("  naledi@bunny.app  Cape Town helper, ZAR");
  console.log("  sam@bunny.app     non-member");
  console.log("  alex@bunny.app    non-member ready for in-app checkout");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
