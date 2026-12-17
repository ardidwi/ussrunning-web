"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import {
  acceptProposalAction,
  archiveEditionAction,
  importCommitAction,
  importPreviewAction,
  publishEditionAction,
  rejectProposalAction,
  type FormState,
} from "@/lib/races/race-actions";
import { raceMessage } from "@/lib/races/race-errors";
import { categoryText, formatDateRange } from "@/lib/races/race-format";

function Problem({ state, field }: { state: FormState; field?: string }) {
  const detail = field ? state?.fieldErrors?.[field] : undefined;
  const message = detail ?? (state?.fieldErrors ? Object.values(state.fieldErrors)[0] : undefined) ?? raceMessage(state?.code);
  return message ? <p className="uss-race-error" role="alert">{message}</p> : null;
}

/** blockedBy mirrors the server's publish rule (start date + an active category); the server still decides. */
export function PublishButton({ editionId, version, month, blockedBy }: { editionId: string; version: number; month: string; blockedBy: string | null }) {
  const [state, action, pending] = useActionState(publishEditionAction, null);
  const reasonId = `publish-reason-${editionId}`;
  return (
    <form action={action}>
      <input type="hidden" name="editionId" value={editionId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="month" value={month} />
      <Button type="submit" variant="primary" loading={pending} loadingLabel="Publishing…" disabled={blockedBy !== null} aria-describedby={blockedBy ? reasonId : undefined}>Publish</Button>
      {blockedBy && <span id={reasonId} className="uss-hub-reason">{blockedBy}</span>}
      <Problem state={state} />
    </form>
  );
}

export function ArchiveButton({ editionId, version, month }: { editionId: string; version: number; month: string }) {
  const [state, action, pending] = useActionState(archiveEditionAction, null);
  return (
    <form action={action}>
      <input type="hidden" name="editionId" value={editionId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="month" value={month} />
      <Button type="submit" variant="text" loading={pending} loadingLabel="Discarding…">Discard draft</Button>
      <Problem state={state} />
    </form>
  );
}

/** Accept into the catalog: the edition label decides which edition the race lands in (existing one reused). */
export function AcceptProposalForm({ proposalId, version, month, defaultLabel, blockedBy }: { proposalId: string; version: number; month: string; defaultLabel: string; blockedBy: string | null }) {
  const [state, action, pending] = useActionState(acceptProposalAction, null);
  const reasonId = `accept-reason-${proposalId}`;
  return (
    <form action={action} className="uss-hub-accept">
      <input type="hidden" name="proposalId" value={proposalId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="month" value={month} />
      <label className="uss-field-label" htmlFor={`edition-${proposalId}`}>Edition</label>
      <input id={`edition-${proposalId}`} className="uss-control" name="editionLabel" defaultValue={defaultLabel} maxLength={80} required />
      <span className="uss-hub-actions">
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Accepting…" disabled={blockedBy !== null} aria-describedby={blockedBy ? reasonId : undefined}>Accept into catalog</Button>
        {blockedBy && <span id={reasonId} className="uss-hub-reason">{blockedBy}</span>}
      </span>
      <Problem state={state} />
    </form>
  );
}

export function RejectProposalForm({ proposalId, version, month }: { proposalId: string; version: number; month: string }) {
  const [state, action, pending] = useActionState(rejectProposalAction, null);
  return (
    <details>
      <summary>Not adding this race</summary>
      <form action={action} className="uss-race-form">
        <input type="hidden" name="proposalId" value={proposalId} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="month" value={month} />
        <label className="uss-field-label" htmlFor={`reason-${proposalId}`}>Reason shown to the member</label>
        <input id={`reason-${proposalId}`} className="uss-control" name="reason" maxLength={500} required />
        <Button type="submit" variant="secondary" loading={pending}>Send reason</Button>
        <Problem state={state} />
      </form>
    </details>
  );
}

const OUTCOME: Record<string, string> = { new_race: "New race", new_edition: "New edition of an existing race", already_in_catalog: "Already in catalog — skipped" };

export function ImportPanel() {
  const [preview, previewAction, previewing] = useActionState(importPreviewAction, null);
  const [commit, commitAction, committing] = useActionState(importCommitAction, null);
  const p = preview?.preview;
  if (commit?.done)
    return (
      <section className="uss-hub-panel" aria-live="polite">
        <h2>Imported as drafts</h2>
        <p>
          <strong className="uss-race-num">{commit.done.editions}</strong> draft editions, <span className="uss-race-num">{commit.done.categories}</span> categories and{" "}
          <span className="uss-race-num">{commit.done.sources}</span> official links (not yet reviewed).
          {commit.done.skipped > 0 && <> {commit.done.skipped} rows were already in the catalog.</>}
        </p>
        <p className="uss-race-muted">Nothing is visible to members until you publish each edition.</p>
        <a className="uss-button uss-button-primary" href="/admin?module=races&view=catalog">Review drafts</a>
      </section>
    );
  return (
    <div className="uss-hub">
      <section className="uss-hub-panel uss-hub-import" aria-labelledby="import-title">
        <h2 id="import-title">Import races from a CSV</h2>
        <p className="uss-race-muted">
          Columns: Race, Start date, End date, City, Discipline, Distances, Status, Official link, Found in. Every row is imported as a <strong>draft</strong>; members see a race only after you publish it. Links are checked for format only — they are never opened by the server.
        </p>
        <form action={previewAction} className="uss-race-form">
          <label className="uss-field-label" htmlFor="import-file">CSV file (max 512 KB, 500 rows)</label>
          <input id="import-file" className="uss-control" type="file" name="file" accept=".csv,text/csv" />
          <label className="uss-field-label" htmlFor="import-text">…or paste the CSV</label>
          <textarea id="import-text" className="uss-control" name="csv" spellCheck={false} />
          <Button type="submit" variant="secondary" loading={previewing} loadingLabel="Checking…">Preview import</Button>
          <Problem state={preview} field="csv" />
        </form>
      </section>
      {p && (
        <section className="uss-hub-panel" aria-labelledby="preview-title">
          <h2 id="preview-title">Preview — nothing saved yet</h2>
          <p>
            <strong className="uss-race-num">{p.importable}</strong> rows will be imported as drafts
            {p.rows.length - p.importable > 0 && <>, {p.rows.length - p.importable} already in the catalog</>}
            {p.rejected.length > 0 && <>, {p.rejected.length} rejected</>}.
          </p>
          <table className="uss-hub-table">
            <thead>
              <tr><th>Line</th><th>Race</th><th>Date</th><th>Categories</th><th>Official link</th><th>Result</th></tr>
            </thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.line}>
                  <td className="num" data-label="Line">{r.line}</td>
                  <td data-label="Race"><strong>{r.raceName}</strong> <span className="uss-race-muted">{r.editionLabel}{r.city ? ` · ${r.city}` : ""}</span></td>
                  <td data-label="Date">{formatDateRange(r.localStartDate, r.localEndDate)}</td>
                  <td data-label="Categories">{r.categories.map((c) => categoryText(c.label, c.distanceM)).join(", ")}</td>
                  <td data-label="Link">{r.officialSource ? (r.officialSource.kind === "instagram" ? "Instagram" : "Website") : "—"}</td>
                  <td data-label="Result">
                    <span className={`uss-hub-outcome-${r.outcome}`}>{OUTCOME[r.outcome]}</span>
                    {r.warnings.map((w) => <span key={w} className="uss-hub-warn">{w}</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.rejected.length > 0 && (
            <>
              <h3>Rejected rows (not imported)</h3>
              <ul>
                {p.rejected.map((r) => <li key={r.line}>Line {r.line}{r.raceName ? ` (${r.raceName})` : ""}: {r.errors.join("; ")}</li>)}
              </ul>
            </>
          )}
          <form action={commitAction} className="uss-race-form">
            <input type="hidden" name="csv" value={p.csv} />
            <Button type="submit" loading={committing} loadingLabel="Importing…" disabled={p.importable === 0}>Import {p.importable} as drafts</Button>
            <Problem state={commit} field="csv" />
          </form>
        </section>
      )}
    </div>
  );
}
