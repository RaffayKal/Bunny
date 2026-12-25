import { PROHIBITED_SERVICES_MESSAGE, prohibitedServicesError } from "@bunny/shared";

export function ProhibitedServicesWarning({ values }: { values: Array<string | null | undefined> }) {
  const error = prohibitedServicesError(...values);
  if (!error) return null;
  return <div className="error">{error || PROHIBITED_SERVICES_MESSAGE}</div>;
}
