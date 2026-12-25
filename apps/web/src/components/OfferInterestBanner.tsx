import { Link } from "react-router-dom";
import { formatMoney, localeForCountry, type JobSummary, type OfferDto } from "@bunny/shared";
import { HelperBadges } from "./HelperBadges";
import { useMembershipPrice } from "../lib/membershipPrice";
import { withReturnTo } from "../lib/drafts";

export function OfferInterestBanner({
  request,
  offers,
  membershipActive,
}: {
  request: JobSummary;
  offers: OfferDto[];
  membershipActive: boolean;
}) {
  const { priceMoWithTax } = useMembershipPrice();
  const pending = offers.filter((offer) => offer.status === "pending");
  if (membershipActive || request.status !== "open" || pending.length === 0) return null;
  const returnTo = `/custom-requests/${request.id}`;

  return (
    <div className="offer-banner">
      <div className="spread">
        <strong>A helper wants to take your job</strong>
        <span className="badge warn">{pending.length} {pending.length === 1 ? "offer" : "offers"}</span>
      </div>
      {pending.map((offer) => (
        <div key={offer.id} className="offer-banner-item">
          <div className="spread">
            <strong>{offer.helper.name}</strong>
            <span>{formatMoney(offer.proposedAmount || request.budgetAmount, request.currency, localeForCountry(request.country))}</span>
          </div>
          <HelperBadges helper={offer.helper} />
          <p>{offer.message}</p>
        </div>
      ))}
      <Link className="btn" to={withReturnTo("/membership", returnTo)}>
        Activate membership ({priceMoWithTax}) to message and hire this helper
      </Link>
    </div>
  );
}
