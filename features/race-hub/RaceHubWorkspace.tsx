import Link from "next/link";
import type { Query } from "@/features/history/query";
import { attempt, loadCohort, loadHub, loadReviewQueue } from "@/lib/races/race-service";
import { raceMessage } from "@/lib/races/race-errors";
import { categoryText, formatDateRange, formatDuration, formatLocalDate, ENTRY_STATE_LABEL, publishBlocker } from "@/lib/races/race-format";
import { SourceLinks, StaffPreviewBanner } from "@/features/race-journey/components/RaceParts";
import { AcceptProposalForm, ArchiveButton, ImportPanel, PublishButton, RejectProposalForm } from "./HubForms";

// Race Hub (RH-01..RH-04, R1-B import). Every value from the query string is validated here or in the service;
// the service re-checks switch, session and role on each request (navigation gating is UX only).
const one = (q: Query, k: string) => { const v = q[k]; return typeof v === "string" ? v : undefined; };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const shift = (m: string, by: number) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + by, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
const href = (p: Record<string, string | null | undefined>) => { const s = new URLSearchParams({ module: "races" }); for (const [k, v] of Object.entries(p)) if (v) s.set(k, v); return `/admin?${s}`; };
const SAVED: Record<string, string> = { published: "Published. Members can now find this race.", archived: "Draft discarded.", rejected: "The member will see your reason.", accepted: "Proposal accepted. The race is in the catalog as a draft and the member's entry is linked to it." };

function Failure({ code }: { code: string }) {
  return <div className="uss-hub-panel"><p role="alert">{code === "RACE_OFF" ? "Race Hub is switched off." : raceMessage(code)}</p><Link href="/admin?module=races">Try again</Link></div>;
}

function Tabs({ view, month }: { view: string; month?: string }) {
  const tabs: [string, string][] = [["month", "Month"], ["catalog", "Catalog review"], ["import", "Import CSV"]];
  return (
    <nav className="uss-hub-tabs" aria-label="Race Hub views">
      {tabs.map(([id, label]) => <Link key={id} href={href({ view: id === "month" ? null : id, month })} aria-current={view === id ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}

export async function RaceHubWorkspace({ query }: { query: Query }) {
  const view = one(query, "view") ?? "month";
  const edition = one(query, "edition");
  const month = one(query, "month");
  const monthArg = month && /^\d{4}-\d{2}$/.test(month) ? month : undefined;
  if (edition) return <Cohort editionId={edition} month={monthArg} />;
  if (view === "import") return <ImportView month={monthArg} />;
  if (view === "catalog") return <CatalogView month={monthArg} saved={one(query, "saved")} />;
  return <MonthView query={query} />;
}

async function MonthView({ query }: { query: Query }) {
  const r = await attempt(() => loadHub({ month: one(query, "month"), discipline: one(query, "discipline"), state: one(query, "state") }));
  if (!r.ok) return <Failure code={r.code} />;
  const h = r.data, s = h.summary, m = h.month.slice(0, 7);
  // An undated draft is both a draft and a date to confirm: count each edition once in the total.
  const queueCount = (s.pendingProposals ?? 0) + new Set([...h.queue.drafts, ...h.queue.datesToReview].map((d) => d.editionId)).size;
  return (
    <div className="uss-hub">
      {h.preview && <StaffPreviewBanner what="Race Hub" />}
      <header className="uss-race-header">
        <div><p className="uss-member-kicker">CONTROL ROOM / RACE HUB</p><h1>Which races are our members running?</h1></div>
      </header>
      <Tabs view="month" month={m} />
      <form className="uss-hub-filters" action="/admin" aria-label="Race Hub filters">
        <input type="hidden" name="module" value="races" />
        <Link className="uss-button uss-button-ghost" href={href({ month: shift(m, -1), discipline: h.discipline, state: h.state })} aria-label="Previous month">←</Link>
        <label>Month<input className="uss-control" type="month" name="month" defaultValue={m} /></label>
        <Link className="uss-button uss-button-ghost" href={href({ month: shift(m, 1), discipline: h.discipline, state: h.state })} aria-label="Next month">→</Link>
        <label>Discipline<select className="uss-control" name="discipline" defaultValue={h.discipline ?? ""}><option value="">Road and trail</option><option value="road">Road</option><option value="trail">Trail</option></select></label>
        <label>Status<select className="uss-control" name="state" defaultValue={h.state ?? ""}><option value="">Planning and registered</option><option value="registered">Registered</option><option value="planning">Planning</option></select></label>
        <button className="uss-button uss-button-secondary" type="submit">Apply</button>
        {(h.discipline || h.state) && <Link className="uss-race-tap" href={href({ month: m })}>Clear filters</Link>}
      </form>
      <p className="uss-race-muted">{monthLabel(m)} · race local dates (Asia/Jakarta default) · data as of {s.asOf ? new Date(s.asOf).toLocaleString("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }) : "now"} WIB · statuses are self-reported</p>
      <dl className="uss-hub-kpis">
        <div className="uss-hub-kpi"><dt>Race editions</dt><dd>{s.editions ?? 0}</dd><small>with at least one member</small></div>
        <div className="uss-hub-kpi"><dt>Unique runners</dt><dd>{s.uniqueRunners ?? 0}</dd><small>across all entries</small></div>
        <div className="uss-hub-kpi"><dt>Race entries</dt><dd>{s.entries ?? 0}</dd><small>{s.planning ?? 0} planning</small></div>
        <div className="uss-hub-kpi"><dt>Registered entries</dt><dd>{s.registered ?? 0}</dd><small>{s.uniqueRegistered ?? 0} unique registered runners</small></div>
      </dl>
      <div className="uss-hub-main">
        <section className="uss-hub-panel" aria-labelledby="shortlist-title">
          <h2 id="shortlist-title">Races this month</h2>
          {h.editions.length === 0 ? (
            <p className="uss-race-muted">No member has a planned or registered race in {monthLabel(m)}{h.discipline || h.state ? " with these filters" : ""}. The review queue is on the right.</p>
          ) : h.editions.map((e) => (
            <article key={e.editionId} className="uss-hub-card">
              <h3 className="uss-race-item-title"><Link href={href({ edition: e.editionId, month: m })}>{e.raceName}</Link> <span className="uss-race-muted">{e.editionLabel}</span></h3>
              <p className="uss-race-muted">{formatDateRange(e.startDate, e.endDate)}{e.city ? ` · ${e.city}` : ""}{e.startDate < h.today ? " · past" : ""}</p>
              <div className="uss-hub-counts">
                <span><strong>{e.runners}</strong> runners</span><span><strong>{e.registered}</strong> registered</span>
                <span><strong>{e.planning}</strong> planning</span><span><strong>{e.supportRunners}</strong> interested in support</span>
              </div>
              <p className="uss-race-muted">{(e.categories ?? []).filter((c) => c.entries > 0).map((c) => `${c.label} ${c.entries}`).join(" · ")}</p>
              <SourceLinks sources={e.sources} />
              <Link className="uss-race-tap" href={href({ edition: e.editionId, month: m })}>View cohort →</Link>
            </article>
          ))}
        </section>
        <aside className="uss-hub-panel" aria-labelledby="queue-title">
          <h2 id="queue-title">Needs review <span className="uss-race-num uss-race-muted">{queueCount}</span></h2>
          <ul className="uss-hub-queue">
            <li><span>Member race proposals</span><strong className="uss-race-num">{s.pendingProposals ?? 0}</strong></li>
            <li><span>Draft editions (imports)</span><strong className="uss-race-num">{h.queue.drafts.length}</strong></li>
            <li><span>Dates to confirm / postponed</span><strong className="uss-race-num">{h.queue.datesToReview.length}</strong></li>
          </ul>
          <div className="uss-hub-queue-links">
            <Link className="uss-race-tap" href={href({ view: "catalog", month: m })}>Review catalog →</Link>
            {h.canManage && <Link className="uss-race-tap" href={href({ view: "import", month: m })}>Import races from CSV →</Link>}
          </div>
        </aside>
      </div>
    </div>
  );
}

async function Cohort({ editionId, month }: { editionId: string; month?: string }) {
  const r = await attempt(() => loadCohort(editionId));
  if (!r.ok) return <Failure code={r.code} />;
  const c = r.data, ed = c.edition!;
  const max = Math.max(1, ...c.categories.map((x) => x.entries));
  return (
    <div className="uss-hub">
      {c.preview && <StaffPreviewBanner what="Race Hub" />}
      <Link className="uss-race-back" href={href({ month })}>← Back to month</Link>
      <header className="uss-race-header">
        <div><p className="uss-member-kicker">RACE HUB / COHORT</p><h1>{ed.raceName} <span className="uss-race-muted">{ed.editionLabel}</span></h1>
          <p className="uss-race-meta">{formatDateRange(ed.startDate, ed.endDate)}{ed.city ? ` · ${ed.city}` : ""}</p></div>
      </header>
      <SourceLinks sources={ed.sources} />
      <dl className="uss-hub-kpis">
        <div className="uss-hub-kpi"><dt>Entries</dt><dd>{c.totals.entries}</dd></div>
        <div className="uss-hub-kpi"><dt>Registered</dt><dd>{c.totals.registered}</dd></div>
        <div className="uss-hub-kpi"><dt>Planning</dt><dd>{c.totals.planning}</dd></div>
        <div className="uss-hub-kpi"><dt>Interested in support</dt><dd>{c.totals.supportRunners}</dd><small>interest only, not sharing consent</small></div>
      </dl>
      <section className="uss-hub-panel" aria-labelledby="cat-title">
        <h2 id="cat-title">Categories</h2>
        <ul className="uss-hub-bars">
          {c.categories.map((x) => (
            <li key={x.label}><span>{categoryText(x.label, x.distanceM)}</span>
              <span className="uss-hub-bar" aria-hidden="true"><span style={{ width: `${(x.entries / max) * 100}%` }} /></span>
              <strong className="uss-race-num">{x.entries}</strong></li>
          ))}
        </ul>
      </section>
      <section className="uss-hub-panel" aria-labelledby="runners-title">
        <h2 id="runners-title">Runners</h2>
        {c.runners.length === 0 ? <p className="uss-race-muted">No member has an active entry for this race.</p> : (
          <table className="uss-hub-table">
            <thead><tr><th>Member</th><th>Category</th><th>Target</th><th>Status</th><th>Support</th></tr></thead>
            <tbody>
              {c.runners.map((x) => (
                <tr key={x.entryId}>
                  <td data-label="Member"><strong>{x.name ?? "Member"}</strong> <span className="uss-race-muted uss-race-num">{x.memberId}</span>
                    {x.instagram && <> · <a href={`https://www.instagram.com/${encodeURIComponent(x.instagram.replace(/^@/, ""))}/`} target="_blank" rel="noopener noreferrer">@{x.instagram.replace(/^@/, "")}</a></>}</td>
                  <td data-label="Category">{x.categoryLabel}</td>
                  <td className="num" data-label="Target">{x.targetKind === "duration" ? formatDuration(x.targetSeconds) : "Finish"}</td>
                  <td data-label="Status">{ENTRY_STATE_LABEL[x.state]}</td>
                  <td data-label="Support">{x.supportInterest ? "Interested" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {c.runners.length >= 200 && <p className="uss-race-muted">Showing the first 200 runners.</p>}
      </section>
    </div>
  );
}

async function CatalogView({ month, saved }: { month?: string; saved?: string }) {
  const r = await attempt(loadReviewQueue);
  if (!r.ok) return <Failure code={r.code} />;
  const q = r.data, m = month ?? "";
  return (
    <div className="uss-hub">
      {q.preview && <StaffPreviewBanner what="Race Hub" />}
      <header className="uss-race-header"><div><p className="uss-member-kicker">CONTROL ROOM / RACE HUB</p><h1>Catalog review</h1></div></header>
      <Tabs view="catalog" month={month} />
      {saved && SAVED[saved] && <p className="uss-race-notice" role="status">{SAVED[saved]}</p>}
      <section className="uss-hub-panel" aria-labelledby="drafts-title">
        <h2 id="drafts-title">Draft editions <span className="uss-race-muted uss-race-num">{q.drafts.length}</span></h2>
        <p className="uss-race-muted">Drafts are invisible to members. Check the date, categories and official link, then publish.</p>
        {q.drafts.length === 0 ? <p className="uss-race-muted">No drafts. <Link className="uss-race-tap" href={href({ view: "import", month })}>Import a CSV</Link></p> : (
          <table className="uss-hub-table">
            <thead><tr><th>Race</th><th>Date</th><th>Categories</th><th>Official link</th><th>Provenance</th><th>Action</th></tr></thead>
            <tbody>
              {q.drafts.map((d) => (
                <tr key={d.editionId}>
                  <td data-label="Race"><strong>{d.raceName}</strong> <span className="uss-race-muted">{d.editionLabel}{d.city ? ` · ${d.city}` : ""}</span></td>
                  <td data-label="Date">{d.startDate ? formatDateRange(d.startDate, d.endDate) : <span className="uss-hub-warn">No date yet</span>}</td>
                  <td data-label="Categories">{d.categories.map((c) => c.label).join(", ") || <span className="uss-hub-warn">None</span>}</td>
                  <td data-label="Link"><SourceLinks sources={d.sources} /></td>
                  <td data-label="Found in">{d.imported ? <>{d.imported.foundIn ?? "CSV import"}{d.imported.sheetStatus ? <span className="uss-hub-warn">Sheet: {d.imported.sheetStatus}</span> : null}</> : `Added ${formatLocalDate(d.createdAt)}`}</td>
                  <td data-label="Action">
                    {q.canManage ? <div className="uss-hub-actions"><PublishButton editionId={d.editionId} version={d.version} month={m} blockedBy={publishBlocker({ startDate: Boolean(d.startDate), categories: d.categories.length > 0, officialLink: d.sources.length > 0 })} /><ArchiveButton editionId={d.editionId} version={d.version} month={m} /></div> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="uss-hub-panel" aria-labelledby="proposals-title">
        <h2 id="proposals-title">Member proposals <span className="uss-race-muted uss-race-num">{q.proposals.length}</span></h2>
        {q.proposals.length === 0 ? <p className="uss-race-muted">No pending proposals.</p> : (
          <table className="uss-hub-table">
            <thead><tr><th>Race</th><th>Date</th><th>Category</th><th>Links</th><th>Action</th></tr></thead>
            <tbody>
              {q.proposals.map((p) => (
                <tr key={p.id}>
                  <td data-label="Race"><strong>{p.raceName}</strong>{p.city ? <span className="uss-race-muted"> · {p.city}</span> : null}</td>
                  <td data-label="Date">{p.startDate ? formatLocalDate(p.startDate) : "TBC"}</td>
                  <td data-label="Category">{categoryText(p.categoryLabel, p.distanceM)} · {p.discipline === "trail" ? "Trail" : "Road"}</td>
                  <td data-label="Links"><SourceLinks sources={p.sources} /></td>
                  <td data-label="Action">{q.canManage ? (
                    <div className="uss-hub-proposal-actions">
                      <AcceptProposalForm proposalId={p.id} version={p.version} month={m} defaultLabel={p.startDate ? p.startDate.slice(0, 4) : ""}
                        blockedBy={p.sources.some((x) => x.reviewState === "unreviewed" || x.reviewState === "verified") ? null : "Needs official link"} />
                      <RejectProposalForm proposalId={p.id} version={p.version} month={m} />
                    </div>
                  ) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="uss-race-muted">Accepting a proposal into the catalog (with the member&apos;s entry) comes in the next R1 step; for now, add the race by CSV import and publish it.</p>
      </section>
      <section className="uss-hub-panel" aria-labelledby="dates-title">
        <h2 id="dates-title">Dates to confirm / postponed <span className="uss-race-muted uss-race-num">{q.datesToReview.length}</span></h2>
        {q.datesToReview.length === 0 ? <p className="uss-race-muted">Nothing to confirm.</p> : (
          <ul>{q.datesToReview.map((d) => <li key={d.editionId}>{d.raceName} {d.editionLabel} — {d.status === "draft" ? "draft, no start date yet" : d.status === "postponed" ? "postponed" : "published without a date"}</li>)}</ul>
        )}
      </section>
    </div>
  );
}

async function ImportView({ month }: { month?: string }) {
  const r = await attempt(loadReviewQueue);
  if (!r.ok) return <Failure code={r.code} />;
  return (
    <div className="uss-hub">
      {r.data.preview && <StaffPreviewBanner what="Race Hub" />}
      <header className="uss-race-header"><div><p className="uss-member-kicker">CONTROL ROOM / RACE HUB</p><h1>Import races</h1></div></header>
      <Tabs view="import" month={month} />
      {r.data.canManage ? <ImportPanel /> : <div className="uss-hub-panel"><p>Importing races needs catalog permission.</p></div>}
    </div>
  );
}
