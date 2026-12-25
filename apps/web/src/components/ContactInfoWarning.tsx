import { CONTACT_INFO_BLOCKED_MESSAGE, contactInfoError, datingContactInfoError } from "@bunny/shared";

export function ContactInfoWarning({
  values,
  dating = false,
}: {
  values: Array<string | null | undefined>;
  dating?: boolean;
}) {
  const error = dating ? datingContactInfoError(...values) : contactInfoError(...values);
  if (!error) return null;
  return <div className="error">{error || CONTACT_INFO_BLOCKED_MESSAGE}</div>;
}
