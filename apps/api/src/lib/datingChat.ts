import type { User } from "@prisma/client";
import type { DatingChatDto, DatingMessageDto, DatingProfileDto } from "@bunny/shared";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { assertNoDatingContactInfo } from "./contactFilter.js";
import { assertNoProhibitedServices } from "./marketplacePolicy.js";
import { isMembershipActive } from "./users.js";
import {
  ensureDatingMatch,
  getDatingProfileByUserId,
  listDatingMatches,
} from "./dating.js";

function serializeMessage(message: {
  id: string;
  matchId: string;
  body: string;
  createdAt: Date;
  sender: { id: string; name: string };
}): DatingMessageDto {
  return {
    id: message.id,
    matchId: message.matchId,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    sender: { id: message.sender.id, name: message.sender.name },
  };
}

async function otherProfile(viewerId: string, otherId: string): Promise<DatingProfileDto> {
  const profile = await getDatingProfileByUserId(otherId, viewerId);
  if (profile) return profile;
  const user = await prisma.user.findUnique({ where: { id: otherId } });
  if (!user || user.suspended) throw new HttpError(404, "Dating match not found");
  return {
    id: user.id,
    userId: user.id,
    name: user.name,
    age: null,
    bio: user.bio || "",
    interests: [],
    intentTags: [],
    lookingFor: "",
    gender: "",
    interestedIn: [],
    needsGenderSetup: true,
    promptQuestion: "",
    promptAnswer: "",
    country: user.country,
    city: user.city,
    county: "",
    verifiedBadge: user.verifiedBadge,
    lastActiveAt: new Date().toISOString(),
    activityLabel: "Active recently",
    photos: [],
    viewerAction: "interested",
    matched: true,
    interestedInYou: true,
    introNote: null,
  };
}

export async function listDatingChats(userId: string) {
  const matches = await listDatingMatches(userId);
  const chats = [];
  for (const profile of matches) {
    const match = await ensureDatingMatch(userId, profile.userId);
    const last = await prisma.datingMessage.findFirst({
      where: { matchId: match.id },
      orderBy: { createdAt: "desc" },
      include: { sender: { select: { id: true, name: true } } },
    });
    chats.push({
      matchId: match.id,
      otherUser: profile,
      lastMessage: last ? serializeMessage(last) : null,
    });
  }
  return chats;
}

export async function getDatingChat(user: User, otherId: string): Promise<DatingChatDto> {
  const match = await ensureDatingMatch(user.id, otherId);
  const messages = await prisma.datingMessage.findMany({
    where: { matchId: match.id },
    include: { sender: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return {
    matchId: match.id,
    otherUser: await otherProfile(user.id, otherId),
    messages: messages.map(serializeMessage),
    canSend: isMembershipActive(user),
  };
}

export async function sendDatingChatMessage(user: User, otherId: string, body: string) {
  if (!isMembershipActive(user)) {
    throw new HttpError(
      402,
      "An active Bunny membership is required to send Dating messages",
      "MEMBERSHIP_REQUIRED",
    );
  }
  const text = body.trim();
  if (!text) throw new HttpError(400, "Write a message");
  if (text.length > 2000) throw new HttpError(400, "Keep messages under 2,000 characters");
  assertNoDatingContactInfo(user.name, text);
  assertNoProhibitedServices(text);
  const match = await ensureDatingMatch(user.id, otherId);
  const message = await prisma.datingMessage.create({
    data: { matchId: match.id, senderId: user.id, body: text },
    include: { sender: { select: { id: true, name: true } } },
  });
  return serializeMessage(message);
}

export async function removeDatingChats(userId: string) {
  const matches = await prisma.datingMatch.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    select: { id: true },
  });
  if (matches.length) {
    await prisma.datingMessage.deleteMany({ where: { matchId: { in: matches.map((item) => item.id) } } });
    await prisma.datingMatch.deleteMany({ where: { id: { in: matches.map((item) => item.id) } } });
  }
  await prisma.datingMessage.deleteMany({ where: { senderId: userId } });
}
