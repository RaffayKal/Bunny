import { formatDistanceMiles } from "@bunny/shared";

export function DistancePill({ miles }: { miles?: number | null }) {
  const label = formatDistanceMiles(miles);
  if (!label) return null;
  return <span className="distance-pill">{label}</span>;
}
