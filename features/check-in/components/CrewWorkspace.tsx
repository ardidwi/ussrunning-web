import { EmptyState, LinkButton } from "@/components/ui";
import { eventDate } from "@/features/event-registration/model";
import { text, type Query } from "@/features/history/query";
import { listAssignedCheckInRuns, readAssignedCheckInRun } from "@/lib/checkin/event-crew-actions";
import { checkInHref } from "../model";
import { CrewScanner } from "./CrewScanner";

export async function CrewWorkspace({ query }: { query: Query }) {
  const eventId = text(query, "event");
  if (eventId) {
    const selection = await readAssignedCheckInRun(eventId);
    if (!selection.ok) return <EmptyState title="Run unavailable" description="Choose a current assignment or contact the event lead."
      action={<LinkButton href={checkInHref()}>Assigned runs</LinkButton>} />;
    const run = selection.data;
    return (
      <div className="uss-scanner">
        <header className="uss-member-panel">
          <h1>{run.title}</h1>
          <p>{eventDate(run.startsAt, run.timezone)}</p>
          <p>{run.closesAt
            ? `Check-in window: ${eventDate(run.opensAt, run.timezone)} to ${eventDate(run.closesAt, run.timezone)}`
            : "The check-in window is unavailable."}</p>
          <LinkButton href={checkInHref()} variant="text">Change run</LinkButton>
        </header>
        {run.checkInOpen ? <CrewScanner key={run.id} run={run} /> : <p role="status">Check-in is closed for this run.</p>}
      </div>
    );
  }

  const page = await listAssignedCheckInRuns(text(query, "cursor") || undefined);
  if (!page.ok) return <EmptyState title="Assigned runs are unavailable" description="Refresh the list or contact the event lead."
    action={<LinkButton href={checkInHref()}>Refresh assigned runs</LinkButton>} />;
  return (
    <section className="uss-scanner uss-member-panel">
      <h1>Event check-in</h1>
      {page.data.items.length ? (
        <ul className="uss-scanner-events">
          {page.data.items.map(run => <li key={run.id} className="uss-member-panel">
            <h2>{run.title}</h2>
            <p>{eventDate(run.startsAt, run.timezone)}</p>
            <p>{run.checkInOpen ? "Check-in open" : "Check-in closed"}</p>
            <LinkButton href={checkInHref(run.id)}>Open run</LinkButton>
          </li>)}
        </ul>
      ) : <EmptyState title="No assigned runs" description="Contact the event lead if you expected an assignment." />}
      {page.data.nextCursor && <LinkButton href={`${checkInHref()}&cursor=${encodeURIComponent(page.data.nextCursor)}`} variant="secondary">Next runs</LinkButton>}
    </section>
  );
}
