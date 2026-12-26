import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { notifyUsers } from "./email.js";

export const OPS_CATEGORIES = [
  "support",
  "hr",
  "management",
  "dispute",
  "safety",
  "billing",
  "partnership",
] as const;

export const OPS_PRIORITIES = ["normal", "high", "urgent"] as const;
export const OPS_STATUSES = ["open", "in_review", "resolved"] as const;

export type OpsCategory = (typeof OPS_CATEGORIES)[number];
export type OpsPriority = (typeof OPS_PRIORITIES)[number];
export type OpsStatus = (typeof OPS_STATUSES)[number];

export type OpsTranscriptTurn = {
  role: "user" | "assistant" | "owner";
  text: string;
  at: string;
};

export type OpsClassification = {
  needsOwner: boolean;
  category: OpsCategory;
  priority: OpsPriority;
  subject: string;
};

const OWNER_EMAIL = "raafaykal@gmail.com";
const ADMIN_QUEUE_URL = "https://playbunny.app/admin#escalations";

const CATEGORY_LABELS: Record<OpsCategory, string> = {
  support: "Support",
  hr: "HR",
  management: "Management",
  dispute: "Dispute",
  safety: "Safety",
  billing: "Billing",
  partnership: "Partnership",
};

export const OPS_SYSTEM_PROMPT = `You are Bunny Support & Ops, the 24/7 Bunny Desk for Support, HR, Management, and Operations.
Answer clearly, briefly, and calmly. Never invent phone numbers, emails, social handles, payment apps, or off-platform contact details.
Never mention internal tools, model names, or vendors. Speak only as Bunny Desk.
Bunny facts you must follow:
- Anyone can join and post jobs or services for free.
- Membership costs $0.99 USD/month + applicable taxes and unlocks messaging, sending or accepting offers, and hiring.
- Free hirers and workers still get match notifications. Contact details stay hidden until membership is active.
- Identity verification uses a selfie check from Profile. An admin reviews the photo before a Verified badge is granted. Dating is 18+ only.
- Protected Payment holds job funds until PIN check-in, completion proof photos, and hirer sign-off.
- Marketplace listings have $0 listing fees and require at least 3 photos.
- Account deletion is in Profile settings. Suspended accounts can ask Bunny Desk to escalate an appeal.
- Keep work, payment, and communication inside Bunny.
- Dating is a separate social tab for meeting people. It is not part of paid Jobs or Custom Requests.
If the visitor needs the owner — billing disputes, safety reports, HR, partnerships, bans, legal notices, or they ask for a human — acknowledge that Bunny Desk will escalate to the owner.`;

function asCategory(value: string | undefined): OpsCategory | undefined {
  return OPS_CATEGORIES.find((category) => category === value);
}

function includesAny(text: string, patterns: RegExp[]) {
  return patterns.some((pattern) => pattern.test(text));
}

export function classifyOpsRequest(opts: {
  message: string;
  category?: string;
  requestOwner?: boolean;
}): OpsClassification {
  const message = opts.message.trim();
  const lower = message.toLowerCase();
  const requested = asCategory(opts.category);

  const safety = includesAny(lower, [
    /\b(safety|harass(?:ment|ed)?|underage|under[\s-]?age|minor|child|assault|threat(?:en(?:ed|ing)?)?|stalk(?:ing|er)?|abuse|unsafe)\b/,
    /\breport (?:a |this )?(?:user|person|profile|account|helper|hirer)\b/,
  ]);
  const billingDispute = includesAny(lower, [
    /\b(refund|chargeback|charged twice|unauthorized charge|billing dispute|payment dispute|didn't get paid|did not get paid|wrong charge)\b/,
    /\b(dispute).{0,40}\b(payment|billing|charge|refund|membership)\b/,
    /\b(payment|billing|charge|refund|membership).{0,40}\bdispute\b/,
  ]);
  const legal = includesAny(lower, [
    /\b(legal|lawyer|attorney|lawsuit|subpoena|compliance|gdpr|ccpa|court order)\b/,
  ]);
  const hr = includesAny(lower, [
    /\b(hr|human resources|hiring|hire me|job application|careers?|contractor|payroll|onboarding|worker management)\b/,
    /\b(apply(?:ing)? (?:for|to) (?:a )?(?:job|role|position|contractor))\b/,
  ]);
  const partnership = includesAny(lower, [
    /\b(partnership|partner with|press|media inquiry|business proposal|sponsor(?:ship)?|advertis(?:e|ing) with bunny)\b/,
  ]);
  const banAppeal = includesAny(lower, [
    /\b(banned|ban appeal|account (?:ban|banned|suspended|locked)|appeal (?:my )?(?:ban|suspension)|suspended account)\b/,
  ]);
  const asksOwner = Boolean(opts.requestOwner) || includesAny(lower, [
    /\b(speak|talk|escalate|connect).{0,24}\b(owner|manager|human|person|raafay)\b/,
    /\b(real person|human support|talk to (?:the )?owner|speak to (?:the )?manager)\b/,
  ]);

  let category: OpsCategory = requested || "support";
  if (safety) category = "safety";
  else if (billingDispute) category = requested === "billing" ? "billing" : "dispute";
  else if (legal) category = "management";
  else if (hr) category = "hr";
  else if (partnership) category = "partnership";
  else if (banAppeal) category = "management";
  else if (asksOwner && !requested) category = "management";
  else if (requested === "billing" && !billingDispute) category = "billing";

  const categoryForcesOwner =
    requested === "safety" ||
    requested === "dispute" ||
    requested === "hr" ||
    requested === "partnership" ||
    requested === "management";

  const needsOwner = Boolean(
    opts.requestOwner ||
      safety ||
      billingDispute ||
      legal ||
      hr ||
      partnership ||
      banAppeal ||
      asksOwner ||
      categoryForcesOwner,
  );

  let priority: OpsPriority = "normal";
  if (needsOwner) priority = "high";
  if (safety || /\b(underage|under[\s-]?age|assault|threat)\b/.test(lower)) priority = "urgent";

  const subjectBase = message.replace(/\s+/g, " ").slice(0, 80) || `${CATEGORY_LABELS[category]} request`;
  return {
    needsOwner,
    category,
    priority,
    subject: subjectBase,
  };
}

export function opsFallbackReply(opts: {
  message: string;
  classification: OpsClassification;
}) {
  const lower = opts.message.toLowerCase();
  if (opts.classification.needsOwner) {
    if (opts.classification.category === "safety") {
      return "Bunny Desk received your safety report. This is escalated to the Bunny owner for review. If anyone is in immediate danger, contact local emergency services first.";
    }
    return "Bunny Desk received this and escalated it to the Bunny owner. You will get a ticket number so you can refer to this conversation.";
  }
  if (/verif/.test(lower)) {
    return "To verify on Bunny, open Profile and submit a selfie. An admin reviews the photo before a Verified badge appears. Dating also needs a confirmed date of birth because Dating is 18+ only.";
  }
  if (/member|price|cost|\$0\.99|0\.99/.test(lower)) {
    return "Bunny membership costs $0.99 USD/month + applicable taxes. It unlocks messaging, sending or accepting offers, and hiring. Joining and posting stay free.";
  }
  if (/marketplace|sell|listing|buy/.test(lower)) {
    return "The Buy & Sell Marketplace has $0 listing fees and $0 seller commissions. Every listing needs at least 3 photos. Open Marketplace to browse or Sell an Item to post.";
  }
  if (/dat(e|ing)/.test(lower)) {
    return "Dating is a separate 18+ social tab for meeting people. It is not part of paid Jobs or Custom Requests. Confirm your date of birth, keep photos safe for work, and report unsafe behavior from Bunny Desk.";
  }
  if (/protect|pin|payment|escrow/.test(lower)) {
    return "Protected Payment holds the job amount until the helper checks in with the 4-digit PIN, uploads completion proof photos, and the hirer signs off.";
  }
  if (/delete/.test(lower)) {
    return "You can delete your Bunny account from Profile settings. Finish active jobs and Protected Payments first.";
  }
  if (/post|job|hire|offer|work/.test(lower)) {
    return "You can join Bunny and post jobs or services for free. Membership unlocks messaging, offers, and hiring. There are no minimum hours.";
  }
  return "Bunny Desk can help with verification, membership, Marketplace, Dating safety, hiring, and account questions. Ask a question, or escalate to the owner if you need a person to review it.";
}

export function buildOpsPrompt(opts: {
  message: string;
  history?: Array<{ role: string; text: string }>;
  category?: string;
}) {
  const history = (opts.history || [])
    .slice(-12)
    .map((turn) => `${turn.role === "assistant" ? "Bunny Desk" : "Visitor"}: ${turn.text}`)
    .join("\n");
  return [
    opts.category ? `Topic: ${opts.category}` : "",
    history ? `Previous conversation:\n${history}` : "",
    `Current message: ${opts.message}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function serializeEscalation(row: {
  id: string;
  userId: string | null;
  contactEmail: string | null;
  contactName: string | null;
  category: string;
  priority: string;
  subject: string;
  summary: string;
  transcriptJson: string;
  status: string;
  needsOwner: boolean;
  ownerNotifiedAt: Date | null;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  let transcript: OpsTranscriptTurn[] = [];
  try {
    const parsed = JSON.parse(row.transcriptJson);
    if (Array.isArray(parsed)) {
      transcript = parsed.map((item) => ({
        role: item?.role === "assistant" || item?.role === "owner" ? item.role : "user",
        text: String(item?.text || ""),
        at: String(item?.at || ""),
      }));
    }
  } catch {
    transcript = [];
  }
  return {
    id: row.id,
    userId: row.userId,
    contactEmail: row.contactEmail,
    contactName: row.contactName,
    category: row.category,
    priority: row.priority,
    subject: row.subject,
    summary: row.summary,
    transcript,
    status: row.status,
    needsOwner: row.needsOwner,
    ownerNotifiedAt: row.ownerNotifiedAt?.toISOString() ?? null,
    resolutionNote: row.resolutionNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function persistOpsEscalation(opts: {
  user?: User | null;
  contactEmail?: string;
  contactName?: string;
  classification: OpsClassification;
  summary: string;
  transcript: OpsTranscriptTurn[];
}) {
  const contactEmail = (opts.contactEmail || opts.user?.email || "").trim() || null;
  const contactName = (opts.contactName || opts.user?.name || "").trim() || null;
  const created = await prisma.opsEscalation.create({
    data: {
      userId: opts.user?.id ?? null,
      contactEmail,
      contactName,
      category: opts.classification.category,
      priority: opts.classification.priority,
      subject: opts.classification.subject,
      summary: opts.summary,
      transcriptJson: JSON.stringify(opts.transcript),
      status: "open",
      needsOwner: true,
    },
  });

  const admins = await prisma.user.findMany({
    where: { isAdmin: true },
    select: { email: true },
  });
  const recipients = [...admins.map((admin) => admin.email), OWNER_EMAIL];
  const priorityLabel = opts.classification.priority.toUpperCase();
  const categoryLabel = opts.classification.category.toUpperCase();
  await notifyUsers(
    recipients,
    `[Bunny Ops — ${priorityLabel} ${categoryLabel}] ${opts.classification.subject}`,
    [
      "A Bunny Desk conversation needs owner review.",
      "",
      `Ticket: ${created.id}`,
      `Priority: ${opts.classification.priority}`,
      `Category: ${opts.classification.category}`,
      `Subject: ${opts.classification.subject}`,
      `Summary: ${opts.summary}`,
      `Contact name: ${contactName || "Not provided"}`,
      `Contact email: ${contactEmail || "Not provided"}`,
      `User ID: ${opts.user?.id || "Signed out"}`,
      "",
      `Open the queue: ${ADMIN_QUEUE_URL}`,
    ].join("\n"),
  );

  const notified = await prisma.opsEscalation.update({
    where: { id: created.id },
    data: { ownerNotifiedAt: new Date() },
  });
  return serializeEscalation(notified);
}

export async function listOpsEscalations(query: { status?: string; needsOwner?: string }) {
  const status = OPS_STATUSES.find((value) => value === query.status);
  const needsOwner =
    query.needsOwner === "true" ? true : query.needsOwner === "false" ? false : undefined;
  const where = {
    ...(status ? { status } : {}),
    ...(needsOwner === undefined ? {} : { needsOwner }),
  };
  const [escalations, openCount, urgentCount] = await Promise.all([
    prisma.opsEscalation.findMany({
      where,
      orderBy: { createdAt: "desc" },
    }),
    prisma.opsEscalation.count({ where: { status: "open" } }),
    prisma.opsEscalation.count({
      where: { priority: "urgent", status: { not: "resolved" } },
    }),
  ]);
  return {
    escalations: escalations.map(serializeEscalation),
    openCount,
    urgentCount,
  };
}

export async function updateOpsEscalation(
  id: string,
  data: { status?: OpsStatus; resolutionNote?: string },
) {
  const existing = await prisma.opsEscalation.findUnique({ where: { id } });
  if (!existing) return null;
  const updated = await prisma.opsEscalation.update({
    where: { id },
    data: {
      ...(data.status ? { status: data.status } : {}),
      ...(data.resolutionNote !== undefined ? { resolutionNote: data.resolutionNote } : {}),
    },
  });
  return serializeEscalation(updated);
}

export async function replyOpsEscalation(
  id: string,
  data: { message: string; status?: OpsStatus },
) {
  const existing = await prisma.opsEscalation.findUnique({
    where: { id },
    include: { user: { select: { email: true } } },
  });
  if (!existing) return null;

  let transcript: OpsTranscriptTurn[] = [];
  try {
    const parsed = JSON.parse(existing.transcriptJson);
    if (Array.isArray(parsed)) {
      transcript = parsed.map((item) => ({
        role: item?.role === "assistant" || item?.role === "owner" ? item.role : "user",
        text: String(item?.text || ""),
        at: String(item?.at || ""),
      }));
    }
  } catch {
    transcript = [];
  }

  const replyAt = new Date().toISOString();
  transcript.push({ role: "owner", text: data.message, at: replyAt });

  const nextStatus: OpsStatus =
    data.status || (existing.status === "open" ? "in_review" : (existing.status as OpsStatus));

  const updated = await prisma.opsEscalation.update({
    where: { id },
    data: {
      transcriptJson: JSON.stringify(transcript),
      status: nextStatus,
      ...(nextStatus === "resolved" ? { resolutionNote: data.message } : {}),
    },
  });

  const recipient = (existing.contactEmail || existing.user?.email || "").trim();
  if (recipient) {
    await notifyUsers(
      [recipient],
      `Re: [Bunny Support] ${existing.subject}`,
      [
        "The Bunny owner replied to your support ticket.",
        "",
        `Ticket: ${existing.id}`,
        `Subject: ${existing.subject}`,
        "",
        data.message,
      ].join("\n"),
    );
  }

  return serializeEscalation(updated);
}
