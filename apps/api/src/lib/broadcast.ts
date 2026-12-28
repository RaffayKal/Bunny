import { prisma } from "../db.js";
import { isDeletedAccount } from "./accountDeletion.js";
import { notifyUsers } from "./email.js";
import { isMembershipActive } from "./users.js";

export type BroadcastAudience = "all_users" | "active_members";

export async function listBroadcastRecipients(audience: BroadcastAudience) {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      notifyEmail: true,
      suspended: true,
      membershipStatus: true,
      membershipExpiresAt: true,
      banned: true,
    },
  });

  return users.filter((user) => {
    if (isDeletedAccount(user) || user.suspended || user.banned) return false;
    if (user.notifyEmail === false) return false;
    if (audience === "active_members") return isMembershipActive(user);
    return true;
  });
}

export async function sendOwnerBroadcast(opts: {
  audience: BroadcastAudience;
  subject: string;
  message: string;
  dryRun?: boolean;
}) {
  const recipients = await listBroadcastRecipients(opts.audience);
  if (opts.dryRun) {
    return { recipientCount: recipients.length, sentCount: 0, dryRun: true as const };
  }
  await notifyUsers(
    recipients.map((user) => user.email),
    opts.subject,
    opts.message,
  );
  return { recipientCount: recipients.length, sentCount: recipients.length, dryRun: false as const };
}
