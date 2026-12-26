import type { MarketplaceSellerDto } from "@bunny/shared";

export function MarketplaceSellerTrust({ seller }: { seller: MarketplaceSellerDto }) {
  const memberSince = seller.memberSince ? new Date(seller.memberSince).toLocaleDateString() : "";
  return (
    <div className="marketplace-trust">
      {seller.verifiedBadge ? <span className="badge verified">Verified</span> : null}
      {seller.membershipActive ? <span className="badge">Bunny member</span> : <span className="badge">Member</span>}
      {memberSince ? <span className="badge">Member since {memberSince}</span> : null}
      <span className="badge">
        {seller.verifiedHandoffCount} verified in-person handoff{seller.verifiedHandoffCount === 1 ? "" : "s"}
      </span>
    </div>
  );
}
