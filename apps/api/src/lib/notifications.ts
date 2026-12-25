import { prisma } from "../db.js";
import { isMembershipActive } from "./users.js";
import { blockedDatingUserIds } from "./dating.js";
import type { NotificationItemDto } from "@bunny/shared";

export async function listNotifications(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { count: 0, membershipActive: false, items: [] as NotificationItemDto[] };

  const membershipActive = isMembershipActive(user);
  if (!user.notifyInApp) {
    return { count: 0, membershipActive, items: [] as NotificationItemDto[] };
  }

  const [openRequests, pendingBookings, hireInterests, datingLikes, dismissals, hiddenDating] = await Promise.all([
    prisma.job.findMany({
      where: { posterId: userId, isCustomRequest: true, status: "open", offers: { some: { status: "pending" } } },
      include: {
        offers: { where: { status: "pending" }, include: { helper: true }, orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.job.findMany({
      where: { hiredHelperId: userId, status: "pending_acceptance", category: { not: "Dating" } },
      include: { poster: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.hireInterest.findMany({
      where: { helperId: userId, status: "pending" },
      include: { hirer: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.datingAction.findMany({
      where: { toUserId: userId, action: "interested" },
      include: { fromUser: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.notificationDismissal.findMany({
      where: { userId },
      select: { notificationId: true },
    }),
    blockedDatingUserIds(userId),
  ]);

  const dismissed = new Set(dismissals.map((item) => item.notificationId));
  const outgoingLikes = await prisma.datingAction.findMany({
    where: { fromUserId: userId, action: "interested" },
    select: { toUserId: true },
  });
  const outgoingSet = new Set(outgoingLikes.map((item) => item.toUserId));

  const items: NotificationItemDto[] = [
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
      .filter((like) => !hiddenDating.has(like.fromUserId) && !like.fromUser.suspended)
      .map((like) => {
        const matched = outgoingSet.has(like.fromUserId);
        return {
          id: matched ? `dating-match:${like.id}` : `dating:${like.id}`,
          type: matched ? ("dating_match" as const) : ("dating_interest" as const),
          title: matched ? "You have a Dating match" : "Someone is interested in your Dating profile",
          body: matched
            ? `${like.fromUser.name} matched with you. Open the private chat to keep talking.`
            : like.introNote
              ? `${like.fromUser.name} liked your Dating profile and left an intro note. Seeing who liked you is free.`
              : `${like.fromUser.name} liked your Dating profile. Seeing who liked you is free.`,
          href: matched ? `/dating/chat/${like.fromUserId}` : "/dating",
          cta: membershipActive
            ? matched
              ? "Open private chat"
              : "View Dating"
            : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message in Dating",
        };
      }),
  ].filter((item) => !dismissed.has(item.id));

  return { count: items.length, membershipActive, items };
}

export async function dismissNotification(userId: string, notificationId: string) {
  await prisma.notificationDismissal.upsert({
    where: { userId_notificationId: { userId, notificationId } },
    update: {},
    create: { userId, notificationId },
  });
}

export async function dismissAllNotifications(userId: string) {
  const current = await listNotifications(userId);
  if (!current.items.length) return { dismissed: 0 };
  await prisma.$transaction(
    current.items.map((item) =>
      prisma.notificationDismissal.upsert({
        where: { userId_notificationId: { userId, notificationId: item.id } },
        update: {},
        create: { userId, notificationId: item.id },
      }),
    ),
  );
  return { dismissed: current.items.length };
}
