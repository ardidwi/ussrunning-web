import Link from "next/link";
import type { Query } from "@/features/history/query";
import { SourceLinks, StaffPreviewBanner } from "@/features/race-journey/components/RaceParts";
import { categoryText, formatDateRange } from "@/lib/races/race-format";
import { attempt, loadStaffCatalog, loadStaffCatalogEdition } from "@/lib/races/race-service";
import { CATALOG_STATUSES, type StaffCatalogEdition } from "@/lib/races/race-types";
import { CatalogFilters } from "./CatalogFilters";
import { HubFailure, HubPagination, HubTabs } from "./HubNavigation";
import { catalogParams, hubHref, one } from "./hub-query";

const reset = hubHref({ view: "race-catalog" });
const publicationLabels = { published: "Published", draft: "Draft", postponed: "Postponed", cancelled: "Cancelled", archived: "Archived" };

export async function RaceCatalogView({ query }: { query: Query }) {
  const params = catalogParams(query);
  const details = one(query, "details");
  if (details) return <RaceCatalogDetails editionId={details} returnTo={hubHref(params)} retry={hubHref({ ...params, details })} />;
  const result = await attempt(() => loadStaffCatalog(params));
  if (!result.ok) return (
    <div className="uss-hub">
      <CatalogHeading />
      <HubTabs view="race-catalog" />
      {result.code === "RACE_INVALID"
        ? <section className="uss-hub-panel"><p role="alert">Enter a valid date range with the start on or before the end.</p><Link className="uss-race-tap" href={reset}>Reset filters</Link></section>
        : <HubFailure code={result.code} retry={hubHref(params)} />}
    </div>
  );

  const { items, total, page, pages, preview, filters } = result.data;
  return (
    <div className="uss-hub">
      {preview && <StaffPreviewBanner what="Race Hub" />}
      <CatalogHeading />
      <HubTabs view="race-catalog" />
      <CatalogFilters
        values={{ q: filters.q, discipline: filters.discipline ?? "", publication: filters.status, from: filters.from ?? "", to: filters.to ?? "", sort: filters.sort }}
        statuses={[...CATALOG_STATUSES.map((value) => ({ value, label: publicationLabels[value] })), { value: "all", label: "All statuses" }]} />
      <section className="uss-hub-panel" aria-label="Race catalog results">
        <p className="uss-hub-result uss-race-muted" role="status">{total} {total === 1 ? "race edition" : "race editions"}</p>
        {items.length === 0 ? (
          <>
            <p>No matching races. Try changing or resetting your filters.</p>
            <Link className="uss-race-tap" href={reset}>Reset filters</Link>
          </>
        ) : (
          <ul className="uss-hub-catalog-list">
            {items.map((edition) => (
              <li key={edition.editionId} className="uss-hub-catalog-row">
                <article>
                  <div className="uss-hub-catalog-main">
                    <h2 className="uss-race-item-title">{edition.raceName}{editionSuffix(edition)}</h2>
                    <p className="uss-race-meta">{dateLabel(edition)}{edition.city ? ` · ${edition.city}` : ""}</p>
                  </div>
                  <Categories edition={edition} />
                  <div className="uss-hub-catalog-side">
                    {(edition.status !== "published" || filters.status === "all") && <p className="uss-race-tag">{publicationLabels[edition.status]}</p>}
                    <SourceState sources={edition.sources} />
                    <MemberCount count={edition.activeMembers} />
                    <Link className="uss-race-tap" href={hubHref({ ...params, details: edition.editionId })}
                      aria-label={`View details for ${edition.raceName}, ${edition.editionLabel}`}>View details</Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
        <HubPagination page={page} pages={pages} href={(number) => hubHref({ ...params, page: String(number) })} />
      </section>
    </div>
  );
}

function CatalogHeading() {
  return <header className="uss-race-header"><div><p className="uss-member-kicker">CONTROL ROOM / RACE HUB</p><h1>Race catalog</h1></div></header>;
}

/** The edition label is usually the race year, already visible in the date; show it only when it adds something. */
function editionSuffix(edition: StaffCatalogEdition) {
  const year = edition.startDate?.slice(0, 4);
  return !edition.editionLabel || edition.editionLabel === year ? "" : ` · ${edition.editionLabel}`;
}

function dateLabel(edition: StaffCatalogEdition) {
  return edition.startDate ? formatDateRange(edition.startDate, edition.endDate) : "Date to confirm";
}

function Categories({ edition }: { edition: StaffCatalogEdition }) {
  if (edition.categories.length === 0) return <p className="uss-race-muted uss-hub-category-list">No categories yet.</p>;
  return (
    <ul className="uss-hub-category-list" aria-label="Race categories">
      {edition.categories.map((category) => <li key={category.id}>{categoryText(category.label, category.distanceM)}</li>)}
    </ul>
  );
}

function MemberCount({ count }: { count: number }) {
  return count === 0 ? <p className="uss-race-muted uss-hub-count">No active members</p>
    : <p className="uss-hub-count"><strong className="uss-race-num">{count}</strong> <span className="uss-race-muted">active {count === 1 ? "member" : "members"}</span></p>;
}

/** Compact source state: quiet when a reviewed official link exists, highlighted only when staff need to act. */
function SourceState({ sources }: { sources: StaffCatalogEdition["sources"] }) {
  const verified = sources.find((s) => s.reviewState === "verified" && s.kind === "website") ?? sources.find((s) => s.reviewState === "verified");
  if (verified) return (
    <p className="uss-race-muted uss-hub-source">
      <a href={verified.url} target="_blank" rel="noopener noreferrer">{verified.kind === "instagram" ? "Race Instagram" : "Official website"}</a>
    </p>
  );
  return <p className="uss-hub-source uss-hub-source-action">{sources.length ? "Link to review" : "Needs official link"}</p>;
}

async function RaceCatalogDetails({ editionId, returnTo, retry }: { editionId: string; returnTo: string; retry: string }) {
  const result = await attempt(() => loadStaffCatalogEdition(editionId));
  return (
    <div className="uss-hub">
      {result.ok && result.data.preview && <StaffPreviewBanner what="Race Hub" />}
      <Link className="uss-race-back" href={returnTo}>← Back to race catalog</Link>
      {!result.ok ? <HubFailure code={result.code} retry={retry} /> : <CatalogDetailPanel edition={result.data.edition} />}
    </div>
  );
}

function CatalogDetailPanel({ edition }: { edition: StaffCatalogEdition }) {
  return (
    <>
      <header className="uss-race-header"><div><p className="uss-member-kicker">RACE HUB / RACE CATALOG</p><h1>{edition.raceName}</h1>
        <p className="uss-race-meta">{dateLabel(edition)}{edition.city ? ` · ${edition.city}` : ""}{editionSuffix(edition)}</p>
      </div></header>
      <section className="uss-hub-panel" aria-label="Edition details">
        <p className="uss-race-tag">Publication · {publicationLabels[edition.status]}</p>
        <Categories edition={edition} />
        <SourceLinks sources={edition.sources} />
        <MemberCount count={edition.activeMembers} />
      </section>
    </>
  );
}
