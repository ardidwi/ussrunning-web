"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useTransition } from "react";
import { hubHref } from "./hub-query";

export type CatalogFilterValues = { q: string; discipline: string; publication: string; from: string; to: string; sort: string };
type Option = { value: string; label: string };

const SEARCH_PAUSE_MS = 300;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Race catalog filters (owner decision 2026-12-17): dropdowns and dates apply on change, the search box on Enter or
 * after a short typing pause. Every value lives in the URL (refresh/back keep it); the server re-validates all of it.
 */
export function CatalogFilters({ values, statuses }: { values: CatalogFilterValues; statuses: Option[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, select] = useOptimistic(values);
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Back/forward or Reset changes the URL: show its search text unless the user is typing in the box.
  useEffect(() => {
    const box = search.current;
    if (box && document.activeElement !== box) box.value = values.q;
  }, [values.q]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(update: Partial<CatalogFilterValues>) {
    clearTimeout(timer.current);
    const next = { ...current, q: search.current?.value.trim() ?? current.q, ...update };
    if (next.q === current.q && next.discipline === current.discipline && next.publication === current.publication
      && next.from === current.from && next.to === current.to && next.sort === current.sort) return;
    startTransition(() => {
      select(next);
      router.push(hubHref({ view: "race-catalog", ...next, sort: next.sort === "date-asc" ? null : next.sort }), { scroll: false });
    });
  }
  const date = (key: "from" | "to") => (value: string) => {
    if (value === "" || DATE.test(value)) apply({ [key]: value });
  };

  return (
    <form className="uss-hub-filters uss-hub-catalog-filters" role="search" aria-label="Race catalog filters" aria-busy={pending}
      onSubmit={(event) => { event.preventDefault(); apply({}); }}>
      <label>
        Race name or city
        <input ref={search} className="uss-control" name="q" type="search" maxLength={80} defaultValue={values.q} enterKeyHint="search"
          onChange={() => { clearTimeout(timer.current); timer.current = setTimeout(() => apply({}), SEARCH_PAUSE_MS); }} />
      </label>
      <label>
        Discipline
        <select className="uss-control" name="discipline" value={current.discipline} onChange={(e) => apply({ discipline: e.currentTarget.value })}>
          <option value="">All disciplines</option><option value="road">Road</option><option value="trail">Trail</option>
        </select>
      </label>
      <label>
        Publication status
        <select className="uss-control" name="publication" value={current.publication} onChange={(e) => apply({ publication: e.currentTarget.value })}>
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
      <label>From<input className="uss-control" name="from" type="date" value={current.from} aria-describedby="uss-catalog-dates"
        onChange={(e) => date("from")(e.currentTarget.value)} /></label>
      <label>To<input className="uss-control" name="to" type="date" value={current.to} aria-describedby="uss-catalog-dates"
        onChange={(e) => date("to")(e.currentTarget.value)} /></label>
      <label>
        Sort by date
        <select className="uss-control" name="sort" value={current.sort} onChange={(e) => apply({ sort: e.currentTarget.value })}>
          <option value="date-asc">Earliest first</option><option value="date-desc">Latest first</option>
        </select>
      </label>
      <div className="uss-hub-filter-actions">
        <Link className="uss-race-tap" href={hubHref({ view: "race-catalog" })}>Reset filters</Link>
      </div>
      <p id="uss-catalog-dates" className="uss-race-muted uss-hub-filter-help">{current.from || current.to
        ? <>Showing races in the chosen dates. <button type="button" className="uss-race-tap uss-hub-link-button" onClick={() => apply({ from: "", to: "" })}>All dates</button></>
        : "All dates, including dates to confirm."}</p>
    </form>
  );
}
