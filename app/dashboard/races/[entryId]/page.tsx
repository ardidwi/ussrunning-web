import Link from "next/link";
import { HerCopy } from "@/components/dashboard/member-theme";
import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { loadOwnEntry } from "@/lib/races/race-service";
import { raceMessage } from "@/lib/races/race-errors";
import { categoryText, daysUntil, formatDateRange } from "@/lib/races/race-format";
import { loadOrNotFound } from "@/features/race-journey/components/load";
import { SourceLinks, StaffPreviewBanner, StateTag, TargetText } from "@/features/race-journey/components/RaceParts";
import { EditEntryForm, WithdrawForm } from "@/features/race-journey/components/RaceForms";
import { AddToCalendar } from "@/features/race-journey/components/AddToCalendar";
import { calendarOffer } from "@/lib/races/calendar-server";
import { CALENDAR_BLOCK_MESSAGE } from "@/lib/races/calendar";

export const dynamic = "force-dynamic";
export const metadata = { title: "My race — USS Running", robots: { index: false, follow: false } };

const SAVED: Record<string, string> = { added: "Added to My Races.", updated: "Saved." };

export default async function EntryPage({ params, searchParams }: { params: Promise<{ entryId: string }>; searchParams: Promise<{ saved?: string }> }) {
  await redirectIncompleteMember();
  const [{ entryId }, { saved }] = await Promise.all([params, searchParams]);
  const result = await loadOrNotFound(() => loadOwnEntry(entryId), "/dashboard/races");
  if (!result.ok)
    return (
      <div className="uss-member-panel">
        <p role="alert">{raceMessage(result.code)}</p>
        <Link href="/dashboard/races">Back to My Races</Link>
      </div>
    );
  const { entry: e, today, preview } = result.data;
  const days = daysUntil(today, e.startDate);
  const past = days !== null && days < 0;
  const calendar = calendarOffer(e);
  // Withdrawn, cancelled and postponed already explain themselves on this page.
  const calendarNote = !calendar.ok && !["withdrawn", "cancelled", "postponed"].includes(calendar.reason) ? CALENDAR_BLOCK_MESSAGE[calendar.reason] : null;
  return (
    <div className="uss-race-page">
      {preview && <StaffPreviewBanner what="My Races" />}
      <Link className="uss-race-back" href="/dashboard/races">← My Races</Link>
      <header className="uss-race-header uss-her-heading">
        <div>
          <p className="uss-member-kicker">
            {e.editionLabel} · {e.discipline === "trail" ? "TRAIL" : "ROAD"}
            <span className="uss-her-only uss-her-sticker" aria-hidden="true">HER EDITION ✦</span>
          </p>
          <HerCopy classic={<h1 className="uss-her-headline">{e.raceName}</h1>}
            her={<><h1 className="uss-her-headline">YOUR NEXT <span className="uss-her-headline-accent">FINISH LINE.</span></h1>
              <h2 className="uss-her-hero-title uss-her-race-name">{e.raceName}</h2></>} />
          <p className="uss-race-meta">{formatDateRange(e.startDate, e.endDate)}{e.city ? ` · ${e.city}` : ""}</p>
        </div>
        {calendar.ok && <AddToCalendar event={calendar.event} uid={calendar.uid} raceName={calendar.raceName} dateText={calendar.dateText} category={calendar.category} />}
      </header>
      {calendarNote && <p className="uss-race-muted uss-cal-unavailable">{calendarNote}</p>}
      {saved && SAVED[saved] && <p className="uss-race-notice" role="status">{SAVED[saved]}</p>}
      {e.editionStatus === "cancelled" && <p className="uss-race-preview" role="note">The organiser has cancelled this race. Your entry is kept for your records.</p>}
      {e.editionStatus === "postponed" && <p className="uss-race-preview" role="note">This race is postponed. Check the official link for the new date.</p>}
      <div className="uss-race-split">
        <section className="uss-member-panel" aria-labelledby="facts-title">
          <h2 id="facts-title">Race facts</h2>
          <dl className="uss-race-facts">
            <div><dt>Category</dt><dd>{categoryText(e.categoryLabel, e.distanceM)}</dd></div>
            <div><dt>Countdown</dt><dd className="uss-race-num">{days === null ? "Date to be confirmed" : past ? "Race date has passed" : days === 0 ? "Race day" : `${days} ${days === 1 ? "day" : "days"}`}</dd></div>
            <div><dt>Target</dt><dd><TargetText entry={e} /></dd></div>
            <div><dt>Status</dt><dd><StateTag state={e.state} /></dd></div>
            <div><dt>Race support</dt><dd>{e.supportInterest ? "Interested (no support promised)" : "Not requested"}</dd></div>
          </dl>
          <h3>Official links</h3>
          <SourceLinks sources={e.sources} />
          <p className="uss-race-muted">Dates are the race&apos;s local date ({e.timezone}). Registration is with the organiser; USS doesn&apos;t confirm entries.</p>
        </section>
        {e.state !== "withdrawn" ? (
          <section className="uss-member-panel uss-race-side" aria-labelledby="edit-title">
            <h2 id="edit-title">Update your race</h2>
            <EditEntryForm entry={e} />
            <details className="uss-race-details">
              <summary>Withdraw from this race</summary>
              <WithdrawForm entry={e} />
            </details>
          </section>
        ) : (
          <section className="uss-member-panel uss-race-side">
            <h2>Withdrawn</h2>
            <p className="uss-race-muted">You can add this race again from the search.</p>
            <Link className="uss-race-tap" href={`/dashboard/races/new?edition=${e.editionId}`}>Add it again</Link>
          </section>
        )}
      </div>
    </div>
  );
}
