export type MemberRestriction = "Banned" | "Suspended";

export function memberRestrictionLabel(member: { banned?: boolean; suspended?: boolean }): MemberRestriction | null {
  if (member.banned) return "Banned";
  if (member.suspended) return "Suspended";
  return null;
}

export function memberAccountStatusLabel(
  member: { banned?: boolean; suspended?: boolean; membershipStatus?: string },
  fallback = "Active",
) {
  return memberRestrictionLabel(member) || member.membershipStatus || fallback;
}
