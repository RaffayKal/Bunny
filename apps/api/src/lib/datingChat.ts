import type { User } from "@prisma/client";
import type { DatingChatDto, DatingMessageDto } from "@bunny/shared";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { isDatingBlocked } from "./dating.js";
import { isMembershipActive } from "./users.js";
import { assertNoDatingContactInfo } from "./contactFilter.js";
import { assertNoProhibitedServices } from "./marketplacePolicy.js";

function orderedPair(userId: string, otherId: string) {
  return userId < otherId ? { userAId: userId, userBId: otherId } : { userAId: otherId, userBId: userId };
}

async function areMatched(userId: string, otherId: string) {
  const [mine, theirs] = await Promise.all([
    prisma.datingAction.findUnique({
      where: { fromUserId_toUserId: { fromUserId: userId, toUserId: otherId } },
    }),
    prisma.datingAction.findUnique({
      where: { fromUserId_toUserId: { fromUserId: otherId, toUserId: userId } },
    }),
  ]);
  return mine?.action === "interested" && theirs?.action === "interested";
}

export async function ensureDatingChat(userId: string, otherId: string) {
  if (userId === otherId) throw new HttpError(400, "You cannot open a Dating chat with yourself");
  if (await isDatingBlocked(userId, otherId)) throw new HttpError(404, "Dating match not found");
  if (!(await areMatched(userId, otherId))) throw new HttpError(404, "Dating match not found");
  const pair = orderedPair(userId, otherId);
  return prisma.datingChat.upsert({
    where: { userAId_userBId: pair },
    update: {},
    create: pair,
  });
}

async function serializeChat(chat: {
  id: string;
  userAId: string;
  userBId: string;
  updatedAt: Date;
  messages: Array<{ body: string }>;
}, viewer: User): Promise<DatingChatDto> {
  const otherId = chat.userAId === viewer.id ? chat.userBId : chat.userAId;
  const other = await prisma.user.findUnique({ where: { id: otherId }, select: { name: true } });
  const intro = await prisma.datingAction.findFirst({
    where: {
      action: "interested",
      OR: [
        { fromUserId: otherId, toUserId: viewer.id },
        { fromUserId: viewer.id, toUserId: otherId },
      ],
    },
    orderBy: { updatedAt: "desc" },
  });
  return {
    id: chat.id,
    otherUserId: otherId,
    otherName: other?.name || "Match",
    introNote: intro?.introNote || null,
    lastMessage: chat.messages[0]?.body || null,
    updatedAt: chat.updatedAt.toISOString(),
    membershipRequiredToMessage: !isMembershipActive(viewer),
  };
}

export async function listDatingChats(user: User) {
  const chats = await prisma.datingChat.findMany({
    where: { OR: [{ userAId: user.id }, { userBId: user.id }] },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    orderBy: { updatedAt: "desc" },
  });
  const visible = [];
  for (const chat of chats) {
    const otherId = chat.userAId === user.id ? chat.userBId : chat.userAId;
    if (await isDatingBlocked(user.id, otherId)) continue;
    visible.push(await serializeChat(chat, user));
  }
  return visible;
}

export async function getDatingChatForMatch(user: User, otherId: string) {
  const chat = await ensureDatingChat(user.id, otherId);
  const full = await prisma.datingChat.findUniqueOrThrow({
    where: { id: chat.id },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  return serializeChat(full, user);
}

export async function listDatingMessages(user: User, otherId: string) {
  const chat = await ensureDatingChat(user.id, otherId);
  const messages = await prisma.datingMessage.findMany({
    where: { chatId: chat.id },
    include: { sender: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return {
    chat: await getDatingChatForMatch(user, otherId),
    messages: messages.map(
      (message): DatingMessageDto => ({
        id: message.id,
        chatId: message.chatId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        sender: message.sender,
      }),
    ),
    canMessage: isMembershipActive(user),
  };
}

export async function sendDatingMessage(user: User, otherId: string, body: string) {
  if (!isMembershipActive(user)) {
    throw new HttpError(
      402,
      "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to send Dating messages",
      "MEMBERSHIP_REQUIRED",
    );
  }
  const text = body.trim();
  if (text.length < 1) throw new HttpError(400, "Enter a message");
  if (text.length > 1000) throw new HttpError(400, "Keep Dating messages under 1,000 characters");
  assertNoDatingContactInfo(text);
  assertNoProhibitedServices(text);
  const chat = await ensureDatingChat(user.id, otherId);
  const message = await prisma.datingMessage.create({
    data: { chatId: chat.id, senderId: user.id, body: text },
    include: { sender: { select: { id: true, name: true } } },
  });
  await prisma.datingChat.update({ where: { id: chat.id }, data: { updatedAt: new Date() } });
  return {
    id: message.id,
    chatId: message.chatId,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    sender: message.sender,
  } satisfies DatingMessageDto;
}
