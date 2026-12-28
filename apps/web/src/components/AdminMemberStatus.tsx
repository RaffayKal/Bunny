import { memberRestrictionLabel } from "../lib/memberStatus";

export function AdminMemberStatus({
  banned,
  suspended,
  fallback,
}: {
  banned?: boolean;
  suspended?: boolean;
  fallback: string;
}) {
  const restriction = memberRestrictionLabel({ banned, suspended });
  if (!restriction) return <>{fallback}</>;
  return <span className={`admin-member-status ${restriction.toLowerCase()}`}>{restriction}</span>;
}
