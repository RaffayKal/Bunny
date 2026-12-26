import { prisma } from "../db.js";
import { blockedDatingUserIds } from "./dating.js";
import { isMembershipActive } from "./users.js";

export type NotificationItem = {
  id: string;
  type: "offer" | "booking_request" | "hire_interest" | "dating_interest" | "dating_match" | "verification_review";
  title: string;
  body: string;
  href: string;
  cta: string;
  requestId?: string;
  jobId?: string;
  interestId?: string;
  helperId?: string;
};

export async function listNotifications(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { count: 0, membershipActive: false, items: [] as NotificationItem[] };

  const membershipActive = isMembershipActive(user);
  if (!user.notifyInApp) {
    return { count: 0, membershipActive, items: [] as NotificationItem[] };
  }

  const hiddenDating = await blockedDatingUserIds(userId);
  const [openRequests, pendingBookings, hireInterests, datingLikes, datingMatches, dismissals, verificationReviews] = await Promise.all([
    prisma.job.findMany({
      where: { posterId: userId, isCustomRequest: true, status: "open", offers: { some: { status: "pending" } } },
      include: {
        offers: { where: { status: "pending" }, include: { helper: true }, orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.job.findMany({
      where: { hiredHelperId: userId, status: "pending_acceptance", NOT: { category: "Dating" } },
      include: { poster: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.hireInterest.findMany({
      where: { helperId: userId, status: "pending", NOT: { category: "Dating" } },
      include: { hirer: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.datingAction.findMany({
      where: { toUserId: userId, action: "interested" },
      include: { fromUser: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.datingMatch.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      include: {
        userA: true,
        userB: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.notificationDismissal.findMany({
      where: { userId },
      select: { notificationId: true },
    }),
    prisma.verificationSubmission.findMany({
      where: { userId, status: { in: ["approved", "rejected"] } },
      orderBy: { reviewedAt: "desc" },
      take: 3,
    }),
  ]);

  const dismissed = new Set(dismissals.map((item) => item.notificationId));
  const mutualLikeIds = new Set<string>();
  for (const like of datingLikes) {
    const reverse = await prisma.datingAction.findUnique({
      where: { fromUserId_toUserId: { fromUserId: userId, toUserId: like.fromUserId } },
    });
    if (reverse?.action === "interested") mutualLikeIds.add(like.fromUserId);
  }

  const items: NotificationItem[] = [
    ...openRequests.map((job) => ({
      id: `offer:${job.id}`,
      type: "offer" as const,
      title: job.offers.length === 1 ? "A helper is available for your job" : `${job.offers.length} helpers are available for your job`,
      body: `${job.offers.map((offer) => offer.helper.name).join(", ")} offered on "${job.title}".`,
      href: `/custom-requests/${job.id}`,
      requestId: job.id,
      cta: membershipActive
        ? "Review offers"
        : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and hire",
    })),
    ...pendingBookings.map((job) => ({
      id: `booking:${job.id}`,
      type: "booking_request" as const,
      title: "A hirer wants to hire you",
      body: `${job.poster.name} requested you for ${job.category}${job.city ? ` in ${job.city}` : ""}.`,
      href: `/jobs/${job.id}`,
      jobId: job.id,
      cta: membershipActive
        ? "Review booking"
        : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and accept the job",
    })),
    ...hireInterests.map((interest) => ({
      id: `interest:${interest.id}`,
      type: "hire_interest" as const,
      title: "An employer is interested in hiring you",
      body: `${interest.hirer.name} is interested in ${interest.category}${interest.city ? ` in ${interest.city}` : ""}.`,
      href: "/settings",
      interestId: interest.id,
      helperId: interest.helperId,
      cta: membershipActive
        ? "A hirer wants to hire you. Ask them to complete booking after you both have membership if needed."
        : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and accept the job",
    })),
    ...datingLikes
      .filter((like) => !hiddenDating.has(like.fromUserId) && !like.fromUser.suspended && !mutualLikeIds.has(like.fromUserId))
      .map((like) => ({
        id: `dating:${like.id}`,
        type: "dating_interest" as const,
        title: "Someone is interested in your Dating profile",
        body: like.introNote
          ? `${like.fromUser.name} liked your Dating profile and left an intro note. Seeing who liked you is free.`
          : `${like.fromUser.name} liked your Dating profile. Seeing who liked you is free.`,
        href: "/dating",
        cta: "View Dating",
      })),
    ...verificationReviews.map((submission) => ({
      id: `verification:${submission.id}:${submission.status}`,
      type: "verification_review" as const,
      title: submission.status === "approved" ? "Your verification was approved" : "Your verification photo was not approved",
      body:
        submission.status === "approved"
          ? "A Verified badge now appears on your Bunny profile."
          : submission.rejectionReason
            ? `Submit a new verification photo from Profile. Reason: ${submission.rejectionReason}`
            : "Submit a new verification photo from Profile.",
      href: "/profile#verification",
      cta: submission.status === "approved" ? "View Profile" : "Submit a new photo",
    })),
    ...datingMatches
      .filter((match) => {
        const other = match.userAId === userId ? match.userB : match.userA;
        return !hiddenDating.has(other.id) && !other.suspended;
      })
      .map((match) => {
        const other = match.userAId === userId ? match.userB : match.userA;
        return {
          id: `dating-match:${match.id}`,
          type: "dating_match" as const,
          title: "You have a Dating match",
          body: `You and ${other.name} liked each other. Open your private chat.`,
          href: `/dating/chat/${other.id}`,
          cta: membershipActive
            ? "Open Private Chat"
            : "Open Private Chat. Sending messages uses a Bunny membership ($0.99 USD/month + applicable taxes).",
        };
      }),
  ].filter((item) => !dismissed.has(item.id));

  return { count: items.length, membershipActive, items };
}

export async function dismissNotification(userId: string, notificationId: string) {
  const id = notificationId.trim();
  if (!id) return { ok: true };
  await prisma.notificationDismissal.upsert({
    where: { userId_notificationId: { userId, notificationId: id } },
    update: {},
    create: { userId, notificationId: id },
  });
  return { ok: true };
}

export async function dismissAllNotifications(userId: string) {
  const current = await listNotifications(userId);
  if (current.items.length) {
    await prisma.$transaction(
      current.items.map((item) =>
        prisma.notificationDismissal.upsert({
          where: { userId_notificationId: { userId, notificationId: item.id } },
          update: {},
          create: { userId, notificationId: item.id },
        }),
      ),
    );
  }
  return { ok: true, dismissed: current.items.length };
}
