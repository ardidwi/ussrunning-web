import Link from "next/link";
import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { loadMyRaces } from "@/lib/races/race-service";
import { raceMessage } from "@/lib/races/race-errors";
import { formatLocalDate } from "@/lib/races/race-format";
import { loadOrNotFound } from "@/features/race-journey/components/load";
import { EntryRow, NextRaceCard, PopularList, StaffPreviewBanner } from "@/features/race-journey/components/RaceParts";
import { calendarOffer } from "@/lib/races/calendar-server";
import { HerBloom, PageTitle } from "@/components/dashboard/PageTitle";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Races — USS Running", robots: { index: false, follow: false } };

const SAVED: Record<string, string> = {
  withdrawn: "You've withdrawn from that race. It stays in your history.",
  proposed: "Thanks — your race was sent to the USS team for review. It shows below until it's reviewed.",
};

export default async function MyRacesPage({ searchParams }: { searchParams: Promise<{ view?: string; saved?: string }> }) {
  await redirectIncompleteMember();
  const [{ view, saved }, result] = await Promise.all([searchParams, loadOrNotFound(loadMyRaces, "/dashboard/races")]);
  if (!result.ok)
    return (
      <>
        <p className="uss-member-kicker">MY USS / MY RACES</p>
        <h1>MY RACES.</h1>
        <div className="uss-member-panel">
          <p role="alert">{raceMessage(result.code)}</p>
          <Link href="/dashboard/races">Try again</Link>
        </div>
      </>
    );
  const r = result.data;
  const history = view === "history";
  const [next, ...later] = r.upcoming;
  const notice = saved ? SAVED[saved] : undefined;
  return (
    <div className="uss-race-page">
      {r.preview && <StaffPreviewBanner what="My Races" />}
      <header className="uss-race-header uss-her-heading">
        {r.upcoming.length
          ? <PageTitle kicker="MY USS / MY RACES" title="YOUR NEXT" accent="FINISH LINE." note="Big goals. Good miles. Your own pace." />
          : <PageTitle kicker="MY USS / MY RACES" title="MY" accent="RACES." note="Big goals. Good miles. Your own pace." />}
        <Link className="uss-button uss-button-primary" href="/dashboard/races/new">+ Add a race</Link>
      </header>
      {notice && <p className="uss-race-notice" role="status">{notice}</p>}
      <nav className="uss-race-tabs" aria-label="My Races views">
        <Link href="/dashboard/races" aria-current={!history ? "page" : undefined}>
          Upcoming <span className="uss-race-num uss-her-tab-count">{r.upcoming.length}</span>
        </Link>
        <Link href="/dashboard/races?view=history" aria-current={history ? "page" : undefined}>
          History <span className="uss-race-num uss-her-tab-count">{r.history.length}</span>
        </Link>
      </nav>

      {!history && (
        <>
          {next ? (
            <div className="uss-race-split uss-her-grid">
              <NextRaceCard entry={next} today={r.today} calendar={calendarOffer(next)} />
              <section className="uss-member-panel uss-race-side uss-her-card-soft" aria-labelledby="upcoming-title">
                <h2 id="upcoming-title">Also coming up</h2>
                {later.length ? (
                  <ul className="uss-race-list">{later.map((e) => <EntryRow key={e.id} entry={e} />)}</ul>
                ) : (
                  <p className="uss-race-muted">No other upcoming races yet.</p>
                )}
                <p className="uss-her-only uss-her-tagline uss-her-card-motto" aria-hidden="true">More miles, more smiles. <span>✿</span></p>
              </section>
            </div>
          ) : (
            <section className="uss-member-panel uss-race-empty" aria-labelledby="empty-title">
              <h2 id="empty-title">No races yet</h2>
              <p>Add the road or trail races you&apos;re planning or registered for. Set a finish time or just aim to finish — your target stays with your race.</p>
              <Link className="uss-button uss-button-primary" href="/dashboard/races/new">Add your first race</Link>
            </section>
          )}
          {r.proposals.length > 0 && (
            <section className="uss-member-panel" aria-labelledby="proposals-title">
              <h2 id="proposals-title">Waiting for review</h2>
              <ul className="uss-race-list">
                {r.proposals.map((p) => (
                  <li key={p.id} className="uss-race-row">
                    <div className="uss-race-row-date uss-race-num">{p.startDate ? formatLocalDate(p.startDate) : "Date TBC"}</div>
                    <div className="uss-race-row-main">
                      <span className="uss-race-row-title">{p.raceName}</span>
                      <span className="uss-race-muted">{p.categoryLabel}{p.city ? ` · ${p.city}` : ""}</span>
                    </div>
                    <div className="uss-race-row-state">
                      {p.state === "pending" ? (
                        <span className="uss-race-tag uss-race-tag-pending">Pending review</span>
                      ) : (
                        <span className="uss-race-tag uss-race-tag-withdrawn">Not added</span>
                      )}
                      {p.state === "rejected" && p.reviewReason && <span className="uss-race-muted">{p.reviewReason}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <PopularList items={r.popular} />
          <aside className="uss-her-only uss-her-tip" aria-label="Appearance">
            <HerBloom tone="magenta" />
            <p><strong>Your space, your style.</strong><br /><span>Choose the look that feels like you.</span></p>
            <Link className="uss-button uss-button-secondary" href="/dashboard/settings#appearance">Appearance</Link>
          </aside>
        </>
      )}

      {history && (
        <section className="uss-member-panel" aria-labelledby="history-title">
          <h2 id="history-title">History</h2>
          {r.history.length ? (
            <ul className="uss-race-list">{r.history.map((e) => <EntryRow key={e.id} entry={e} />)}</ul>
          ) : (
            <p className="uss-race-muted">Past and withdrawn races will appear here.</p>
          )}
        </section>
      )}
    </div>
  );
}
