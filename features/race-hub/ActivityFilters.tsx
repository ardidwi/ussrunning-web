"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { hubHref, MONTHS, shift } from "./hub-query";

type ActivityValues = { month: string; discipline: string; state: string };
const YEARS = Array.from({ length: 101 }, (_, i) => 2000 + i);

export function ActivityFilters({ values, today }: { values: ActivityValues; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, select] = useOptimistic(values);
  const year = current.month.slice(0, 4);
  const month = current.month.slice(5, 7);
  const monthHref = (next: string) => hubHref({ ...current, month: next });

  function change(update: Partial<ActivityValues>) {
    const next = { ...current, ...update };
    startTransition(() => {
      select(next);
      router.push(hubHref(next), { scroll: false });
    });
  }

  return (
    <div className="uss-hub-filters uss-hub-activity-filters" role="group" aria-label="Member activity filters" aria-busy={pending}>
      <fieldset className="uss-hub-month-picker">
        <legend className="sr-only">Race month</legend>
        <label>
          Month
          <select className="uss-control" value={month} onChange={(event) => change({ month: `${year}-${event.currentTarget.value}` })}>
            {MONTHS.map((label, i) => <option key={label} value={String(i + 1).padStart(2, "0")}>{label}</option>)}
          </select>
        </label>
        <label>
          Year
          <select className="uss-control" value={year} onChange={(event) => change({ month: `${event.currentTarget.value}-${month}` })}>
            {YEARS.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <div className="uss-hub-month-nav">
          {current.month !== "2000-01" && <Link className="uss-button uss-button-secondary uss-hub-month-arrow"
            href={monthHref(shift(current.month, -1))} aria-label="Previous month">←</Link>}
          {current.month !== "2100-12" && <Link className="uss-button uss-button-secondary uss-hub-month-arrow"
            href={monthHref(shift(current.month, 1))} aria-label="Next month">→</Link>}
        </div>
      </fieldset>
      <label>
        Discipline
        <select className="uss-control" value={current.discipline} onChange={(event) => change({ discipline: event.currentTarget.value })}>
          <option value="">All disciplines</option><option value="road">Road</option><option value="trail">Trail</option>
        </select>
      </label>
      <label>
        Status
        <select className="uss-control" value={current.state} onChange={(event) => change({ state: event.currentTarget.value })}>
          <option value="">All active</option><option value="planning">Planning</option><option value="registered">Registered (self-reported)</option>
        </select>
      </label>
      <div className="uss-hub-filter-actions">
        <Link className="uss-race-tap" href={monthHref(today.slice(0, 7))}>This month</Link>
        <Link className="uss-race-tap" href={hubHref()}>Reset filters</Link>
      </div>
    </div>
  );
}

