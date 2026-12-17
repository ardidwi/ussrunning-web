import Link from "next/link";
import { raceMessage } from "@/lib/races/race-errors";
import { hubHref } from "./hub-query";

export function HubTabs({ view, month }: { view: string; month?: string }) {
  const tabs = [["month", "Member activity"], ["race-catalog", "Race catalog"], ["catalog", "Catalog review"], ["import", "Import CSV"]];
  return (
    <nav className="uss-hub-tabs" aria-label="Race Hub views">
      {tabs.map(([id, label]) => (
        <Link key={id} href={hubHref({ view: id === "month" ? null : id, month: id === "race-catalog" ? null : month })}
          aria-current={view === id ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}

export function HubFailure({ code, retry }: { code: string; retry?: string }) {
  const temporary = code === "RACE_UNAVAILABLE";
  return (
    <section className="uss-hub-panel">
      <p role="alert">{temporary ? "Race data is temporarily unavailable. Try again." : raceMessage(code)}</p>
      {temporary && retry && <a className="uss-race-tap" href={retry}>Retry</a>}
    </section>
  );
}

export function HubPagination({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages < 2) return null;
  return (
    <nav className="uss-hub-pagination" aria-label="Race results pages">
      {page > 1 && <Link className="uss-race-tap" href={href(page - 1)}>Previous page</Link>}
      <span className="uss-race-muted">Page {page} of {pages}</span>
      {page < pages && <Link className="uss-race-tap" href={href(page + 1)}>Next page</Link>}
    </nav>
  );
}
