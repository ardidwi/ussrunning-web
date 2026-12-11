import { EmptyState, LinkButton } from "@/components/ui";
import { getMemberDirectoryEntry } from "@/lib/admin-users/user-actions";
import { readEventCrewAssignment } from "@/lib/checkin/event-crew-actions";
import { text, type Query } from "@/features/history/query";
import { eventDate } from "@/features/event-registration/model";
import { getManagedEventDetail } from "@/lib/events/event-actions";
import { readScannerEvents } from "../api/actions";
import { crewExpiryDefault } from "../crew-expiry";
import { CrewAssignmentForm } from "./CrewAssignmentForm";

export async function CrewAssignmentWorkspace({ query }: { query: Query }) {
  const accountId = text(query, "crew");
  const eventId = text(query, "event");
  const cursor = text(query, "cursor");
  const href = `/admin?module=roles&crew=${encodeURIComponent(accountId)}`;
  const member = await getMemberDirectoryEntry({ id: accountId });
  if (!member.ok || member.data.isSelf || !member.data.member.roles.includes("event_crew"))
    return <EmptyState title="Crew account unavailable" action={<LinkButton href="/admin?module=roles">Roles &amp; access</LinkButton>} />;

  if (eventId) {
    const [run, assignment] = await Promise.all([getManagedEventDetail(eventId), readEventCrewAssignment(accountId, eventId)]);
    if (!run.ok || !assignment.ok)
      return <EmptyState title="Run assignment unavailable" action={<LinkButton href={href}>Choose a run</LinkButton>} />;
    return (
      <section className="uss-member-panel">
        <h1>Event Crew assignment</h1>
        <p>{member.data.member.memberId} · {run.data.title}</p>
        <p>{eventDate(run.data.startsAt, run.data.timezone)}</p>
        <CrewAssignmentForm key={`${accountId}:${eventId}:${assignment.data.version}`}
          accountId={accountId} eventId={eventId} assignment={assignment.data}
          defaultExpiry={crewExpiryDefault(run.data.checkinClosesAt, run.data.endsAt)} />
        <LinkButton href={href} variant="text">Choose another run</LinkButton>
      </section>
    );
  }

  const events = await readScannerEvents(cursor || null);
  if (!events.ok) return <EmptyState title="Runs are unavailable" action={<LinkButton href={href}>Try again</LinkButton>} />;
  return (
    <section className="uss-member-panel">
      <h1>Choose a run for {member.data.member.memberId}</h1>
      {events.data.items.length ? (
        <ul className="uss-scanner-events">
          {events.data.items.map(run => <li key={run.id}>
            <LinkButton href={`${href}&event=${encodeURIComponent(run.id)}`}>{run.title}</LinkButton>
            <p>{eventDate(run.startsAt, run.timezone)}</p>
          </li>)}
        </ul>
      ) : <p>No runs are available.</p>}
      {events.data.nextCursor && <LinkButton href={`${href}&cursor=${encodeURIComponent(events.data.nextCursor)}`} variant="secondary">Next runs</LinkButton>}
      <LinkButton href="/admin?module=roles" variant="text">Roles &amp; access</LinkButton>
    </section>
  );
}
