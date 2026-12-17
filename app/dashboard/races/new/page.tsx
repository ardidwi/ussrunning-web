import Link from "next/link";
import { PageTitle } from "@/components/dashboard/PageTitle";
import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { loadAddRace } from "@/lib/races/race-service";
import { raceMessage } from "@/lib/races/race-errors";
import { formatDateRange } from "@/lib/races/race-format";
import { loadOrNotFound } from "@/features/race-journey/components/load";
import { PopularList, SourceLinks, StaffPreviewBanner } from "@/features/race-journey/components/RaceParts";
import { AddEntryForm, NoInstagramForm, ProposeForm } from "@/features/race-journey/components/RaceForms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add a race — USS Running", robots: { index: false, follow: false } };

type Search = { q?: string; discipline?: string; edition?: string; mode?: string };

function InstagramGate({ returnTo }: { returnTo: "add" | "propose" }) {
  return (
    <section className="uss-member-panel uss-race-gate" aria-labelledby="ig-title">
      <h2 id="ig-title">First, your Instagram</h2>
      <p>Race entries use the Instagram handle on your USS profile so the team can cheer you on. It isn&apos;t needed for anything else in USS.</p>
      <Link className="uss-button uss-button-secondary" href="/dashboard/profile">Add it to my profile</Link>
      <NoInstagramForm returnTo={returnTo} />
    </section>
  );
}

export default async function AddRacePage({ searchParams }: { searchParams: Promise<Search> }) {
  await redirectIncompleteMember();
  const query = await searchParams;
  const result = await loadOrNotFound(() => loadAddRace(query), "/dashboard/races/new");
  if (!result.ok)
    return (
      <div className="uss-member-panel">
        <p role="alert">{raceMessage(result.code)}</p>
        <Link href="/dashboard/races/new">Try again</Link>
      </div>
    );
  const v = result.data;
  const propose = query.mode === "propose";
  return (
    <div className="uss-race-page">
      {v.preview && <StaffPreviewBanner what="My Races" />}
      <Link className="uss-race-back" href="/dashboard/races">← My Races</Link>
      <header className="uss-race-header">
        {propose ? <PageTitle kicker="MY USS / MY RACES / ADD" title="TELL US ABOUT" accent="YOUR RACE." />
          : v.selected ? <PageTitle kicker="MY USS / MY RACES / ADD" title="ADD" accent="THIS RACE." />
          : <PageTitle kicker="MY USS / MY RACES / ADD" title="FIND" accent="YOUR RACE."
            her={{ title: "FIND YOUR", accent: "RACE.", note: "Big goals. Good miles. Your own pace." }} />}
      </header>

      {propose ? (
        v.instagramReady ? (
          <section className="uss-member-panel" aria-labelledby="propose-title">
            <h2 id="propose-title">Race not in the list?</h2>
            <p className="uss-race-muted">The USS team checks new races before they&apos;re added. Your entry appears in My Races as &ldquo;Pending review&rdquo; until then.</p>
            <ProposeForm />
          </section>
        ) : (
          <InstagramGate returnTo="propose" />
        )
      ) : v.selected ? (
        <div className="uss-race-split">
          <section className="uss-member-panel" aria-labelledby="selected-title">
            <p className="uss-member-kicker">{v.selected.editionLabel}</p>
            <h2 id="selected-title" className="uss-race-item-title">{v.selected.raceName}</h2>
            <p className="uss-race-meta">{formatDateRange(v.selected.startDate, v.selected.endDate)}{v.selected.city ? ` · ${v.selected.city}` : ""}</p>
            <SourceLinks sources={v.selected.sources} />
            {v.instagramReady ? <AddEntryForm categories={v.selected.categories} /> : <InstagramGate returnTo="add" />}
          </section>
          <aside className="uss-member-panel uss-race-side">
            <h2>Not this race?</h2>
            <Link className="uss-race-tap" href="/dashboard/races/new">Search again</Link>
          </aside>
        </div>
      ) : (
        <>
          <form className="uss-race-search" role="search" action="/dashboard/races/new">
            <label htmlFor="race-q" className="uss-field-label">Search races</label>
            <div className="uss-race-search-row">
              <input id="race-q" className="uss-control" name="q" defaultValue={v.q} maxLength={80} placeholder="Race name or city" />
              <select className="uss-control" name="discipline" defaultValue={v.discipline ?? ""} aria-label="Discipline">
                <option value="">Road and trail</option>
                <option value="road">Road</option>
                <option value="trail">Trail</option>
              </select>
              <button className="uss-button uss-button-secondary" type="submit">Search</button>
            </div>
          </form>
          <PopularList items={v.popular} />
          <section className="uss-member-panel" aria-labelledby="results-title">
            <h2 id="results-title">{v.q ? `Results for “${v.q}”` : "Upcoming races"}</h2>
            {v.results.length ? (
              <ul className="uss-race-list">
                {v.results.map((e) => (
                  <li key={e.editionId} className="uss-race-row">
                    <div className="uss-race-row-date uss-race-num">{formatDateRange(e.startDate, null)}</div>
                    <div className="uss-race-row-main">
                      <Link className="uss-race-row-title" href={`/dashboard/races/new?edition=${e.editionId}`}>{e.raceName}</Link>
                      <span className="uss-race-muted">
                        {e.city ? `${e.city} · ` : ""}{e.categories.map((c) => c.label).join(" · ")}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="uss-race-muted">{v.q ? "No published race matches that search." : "No upcoming races in the catalog yet."}</p>
            )}
            <p className="uss-race-propose">
              Can&apos;t find it? <Link href="/dashboard/races/new?mode=propose">Tell us about your race</Link>
            </p>
          </section>
        </>
      )}
    </div>
  );
}
