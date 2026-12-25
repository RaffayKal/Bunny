import { prisma } from "../db.js";
import { isMembershipActive } from "./users.js";

export async function listNotifications(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { count: 0, membershipActive: false, items: [] };

  const membershipActive = isMembershipActive(user);
  const [openRequests, pendingBookings, hireInterests, datingLikes] = await Promise.all([
    prisma.job.findMany({
      where: { posterId: userId, isCustomRequest: true, status: "open", offers: { some: { status: "pending" } } },
      include: {
        offers: { where: { status: "pending" }, include: { helper: true }, orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.job.findMany({
      where: { hiredHelperId: userId, status: "pending_acceptance" },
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
  ]);

  const items = [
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
      href: "/profile",
      interestId: interest.id,
      helperId: interest.helperId,
      cta: membershipActive
        ? "A hirer wants to hire you. Ask them to complete booking after you both have membership if needed."
        : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and accept the job",
    })),
    ...datingLikes.map((like) => ({
      id: `dating:${like.id}`,
      type: "dating_interest" as const,
      title: "Someone is interested in your Dating profile",
      body: like.introNote
        ? `${like.fromUser.name} liked your Dating profile and left an intro note. Seeing who liked you is free.`
        : `${like.fromUser.name} liked your Dating profile. Seeing who liked you is free.`,
      href: "/dating",
      cta: membershipActive
        ? "View Dating"
        : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to message and connect",
    })),
  ];

  return { count: items.length, membershipActive, items };
}
