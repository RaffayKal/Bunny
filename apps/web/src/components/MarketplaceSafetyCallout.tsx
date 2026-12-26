import { MARKETPLACE_IN_PERSON_PAYMENT_NOTE, MARKETPLACE_SAFETY_CALLOUT } from "@bunny/shared";

export function MarketplaceSafetyCallout({ compact = false }: { compact?: boolean }) {
  return (
    <aside className={`marketplace-safety ${compact ? "compact" : ""}`}>
      <strong>In-person safety</strong>
      <p>{MARKETPLACE_SAFETY_CALLOUT}</p>
      {!compact ? <p className="muted">{MARKETPLACE_IN_PERSON_PAYMENT_NOTE}</p> : null}
    </aside>
  );
}
