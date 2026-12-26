import { Link } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type CategorySummary, type OfferedServiceListing } from "@bunny/shared";
import { DistancePill } from "./DistancePill";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "./EditorialPhoto";
import { RoyalCorners, RoyalMember } from "./RoyalChrome";

export function helperServiceHref(service: OfferedServiceListing, catalog: CategorySummary[]) {
  const slug = catalog.find((item) => item.name === service.category)?.slug || (service.isCustom ? "other" : "");
  return `/helpers/${service.helper.id}?service=${service.id}${slug ? `&category=${slug}` : ""}`;
}

export function JobBoardServices({
  services,
  catalog,
}: {
  services: OfferedServiceListing[];
  catalog: CategorySummary[];
}) {
  return (
    <section className="job-board-section" aria-labelledby="job-board-services-heading">
      <div className="spread">
        <h2 id="job-board-services-heading">Helper services</h2>
        <p className="muted">{services.length} offered {services.length === 1 ? "service" : "services"}</p>
      </div>
      <p className="muted">Helpers list services for free. Open a listing to hire when you are ready to connect.</p>
      {services.length > 0 ? (
        <div className="royal-feed-band">
          <div className="royal-near-grid">
            {services.map((service) => {
              const helperHref = helperServiceHref(service, catalog);
              return (
                <article key={service.id} className="royal-listing">
                  <Link className="royal-listing-photo" to={helperHref}>
                    <EditorialPhoto
                      fallback={editorialForKind("job", service.category, service.title)}
                      alt={editorialAltForKind("job", service.category, service.title)}
                    />
                  </Link>
                  <div className="royal-listing-body">
                    <div>
                      <p className="badge">{service.isCustom ? "Custom service" : "Offered service"}</p>
                      <h3>{service.title}</h3>
                      <p className="royal-price">
                        {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
                        {service.rateType === "hourly" ? "/hr" : " flat"}
                      </p>
                      <p className="muted">{service.helper.name}</p>
                      <p className="muted">{locationLabel(service.helper) || "Location on request"}</p>
                      <DistancePill miles={service.distanceMiles} />
                    </div>
                    <RoyalMember name={service.helper.name} />
                  </div>
                  <div className="royal-listing-actions">
                    <div className="row">
                      <Link className="btn" to={helperHref}>View helper</Link>
                    </div>
                  </div>
                  <RoyalCorners />
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="empty-state">
          <h3>No helper services match those filters</h3>
          <p className="muted">Offer a service from your profile, or try another city or category.</p>
          <Link className="btn secondary" to="/profile">Offer services</Link>
        </div>
      )}
    </section>
  );
}
