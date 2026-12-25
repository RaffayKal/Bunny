import { CONTACT_INFO_BLOCKED_MESSAGE, contactInfoError } from "@bunny/shared";

export function ContactInfoWarning({ values }: { values: Array<string | null | undefined> }) {
  const error = contactInfoError(...values);
  if (!error) return null;
  return <div className="error">{error || CONTACT_INFO_BLOCKED_MESSAGE}</div>;
}
