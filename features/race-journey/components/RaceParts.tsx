import Link from "next/link";
import type { SourceView, EntryView } from "@/lib/races/race-types";
import type { PopularEdition } from "@/lib/races/popular-sql";
import type { CalendarOffer } from "@/lib/races/calendar-server";
import { AddToCalendar } from "./AddToCalendar";
import { categoryText, formatDateRange, formatDuration, formatLocalDate, formatPace, ENTRY_STATE_LABEL, daysUntil } from "@/lib/races/race-format";

/** Shown on every race screen while the switch is OFF: only super admins can see it. */
export function StaffPreviewBanner({ what }: { what: string }) {
  return (
    <p className="uss-race-preview" role="note">
      <strong>Staff preview.</strong> {what} is switched off, so members can&apos;t see this page yet.
    </p>
  );
}

/** Official links: validated HTTPS only, opened safely; unreviewed links are labelled (spec section 3). */
export function SourceLinks({ sources }: { sources: SourceView[] }) {
  if (!sources.length) return <p className="uss-race-muted">No official link yet.</p>;
  return (
    <ul className="uss-race-sources">
      {sources.map((s) => (
        <li key={s.kind + s.url}>
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            {s.kind === "instagram" ? "Race Instagram" : "Official website"}
          </a>
          {s.reviewState !== "verified" && <span className="uss-race-tag uss-race-tag-pending">Not yet reviewed</span>}
        </li>
      ))}
    </ul>
  );
}

export function TargetText({ entry }: { entry: Pick<EntryView, "targetKind" | "targetSeconds" | "distanceM"> }) {
  if (entry.targetKind !== "duration" || !entry.targetSeconds) return <>Just finish</>;
  const pace = formatPace(entry.targetSeconds, entry.distanceM);
  return (
    <>
      <span className="uss-race-num">{formatDuration(entry.targetSeconds)}</span>
      {pace && <span className="uss-race-muted"> · avg {pace}</span>}
    </>
  );
}

/** USS square tag; "(self-reported)" stays plain small text beside the Registered tag. */
export function StateTag({ state }: { state: string }) {
  const label = ENTRY_STATE_LABEL[state] ?? state;
  const selfReported = label.endsWith(" (self-reported)");
  return (
    <span className="uss-race-state">
      <span className={`uss-race-tag uss-race-tag-${state} uss-her-chip`}>{selfReported ? label.replace(" (self-reported)", "") : label}</span>
      {selfReported && <span className="uss-race-selfnote">(self-reported)</span>}
    </span>
  );
}

/** Large number for the hero facts: countdown and target lead, their labels stay small. */
function BigTarget({ entry }: { entry: Pick<EntryView, "targetKind" | "targetSeconds" | "distanceM"> }) {
  if (entry.targetKind !== "duration" || !entry.targetSeconds) return <span className="uss-race-big uss-her-fact-value">Just finish</span>;
  const pace = formatPace(entry.targetSeconds, entry.distanceM);
  return (
    <>
      <span className="uss-race-big uss-her-fact-value">{formatDuration(entry.targetSeconds)}</span>
      {pace && <span className="uss-race-sub">avg {pace}</span>}
    </>
  );
}

export function NextRaceCard({ entry, today, calendar }: { entry: EntryView; today: string; calendar?: CalendarOffer }) {
  const days = daysUntil(today, entry.startDate);
  return (
    <article className="uss-race-next uss-her-hero-card" aria-labelledby="next-race-title">
      {/* Classic: display:contents keeps the original grid spacing. HER: intro block with a reserved flower corner. */}
      <div className="uss-her-hero-copy">
        <span className="uss-her-only uss-her-hero-art" aria-hidden="true" />
        <p className="uss-member-kicker">YOUR NEXT FINISH LINE</p>
        <h2 id="next-race-title" className="uss-race-hero-title uss-her-hero-title">{entry.raceName}</h2>
        <p className="uss-race-meta uss-race-num">
          {formatDateRange(entry.startDate, entry.endDate)}
          {entry.city ? ` · ${entry.city}` : ""} · {entry.discipline === "trail" ? "Trail" : "Road"} · {entry.categoryLabel}
        </p>
      </div>
      <dl className="uss-race-facts uss-her-hero-facts">
        <div>
          <dt>Countdown</dt>
          <dd>
            {days === null ? "Date to be confirmed" : days === 0 ? <span className="uss-race-big uss-her-fact-value">Race day</span> : (
              <><span className="uss-race-big uss-her-fact-value">{days}</span><span className="uss-race-unit">{days === 1 ? "day" : "days"}</span></>
            )}
          </dd>
        </div>
        <div><dt>Target</dt><dd><BigTarget entry={entry} /></dd></div>
        <div><dt>Status</dt><dd><StateTag state={entry.state} /></dd></div>
      </dl>
      <div className="uss-cal-actions">
        <Link className="uss-button uss-button-secondary" href={`/dashboard/races/${entry.id}`}>Race details</Link>
        {calendar?.ok && <AddToCalendar event={calendar.event} uid={calendar.uid} raceName={calendar.raceName} dateText={calendar.dateText} category={calendar.category} />}
      </div>
    </article>
  );
}

export function EntryRow({ entry }: { entry: EntryView }) {
  return (
    <li className="uss-race-row">
      <div className="uss-race-row-date uss-race-num">{entry.startDate ? formatLocalDate(entry.startDate) : "Date TBC"}</div>
      <div className="uss-race-row-main">
        <Link href={`/dashboard/races/${entry.id}`} className="uss-race-row-title">{entry.raceName}</Link>
        <span className="uss-race-muted">{categoryText(entry.categoryLabel, entry.distanceM)} · {entry.discipline === "trail" ? "Trail" : "Road"}</span>
      </div>
      <div className="uss-race-row-target"><span className="uss-race-label">Target</span> <TargetText entry={entry} /></div>
      <div className="uss-race-row-state"><StateTag state={entry.state} /></div>
    </li>
  );
}

/** R1-C: aggregate counts only, listed only from 5 members (threshold enforced in SQL). */
export function PopularList({ items, linkToAdd = true }: { items: PopularEdition[]; linkToAdd?: boolean }) {
  return (
    <section className="uss-race-popular uss-her-card-surface" aria-labelledby="popular-title">
      <h2 id="popular-title">Popular with USS runners</h2>
      <p className="uss-race-muted">Upcoming races where at least 5 USS members are planning or registered. Counts only — no names are shared.</p>
      {items.length === 0 ? (
        <p className="uss-race-muted">No race has 5 or more USS runners yet.</p>
      ) : (
        <ol className="uss-race-popular-list">
          {items.map((p) => (
            <li key={p.editionId}>
              <div>
                {linkToAdd ? (
                  <Link href={`/dashboard/races/new?edition=${p.editionId}`} className="uss-race-row-title">{p.raceName}</Link>
                ) : (
                  <span className="uss-race-row-title">{p.raceName}</span>
                )}
                <span className="uss-race-muted">{formatLocalDate(p.localStartDate)}{p.city ? ` · ${p.city}` : ""}</span>
              </div>
              <span className="uss-race-count"><span className="uss-race-num">{p.members}</span>USS runners</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
