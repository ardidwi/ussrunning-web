import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import { PermissionGate } from "@/features/permissions/Permissions";
import type { AdminOverview as Overview, EventOperation, OverviewMetric } from "@/lib/admin-users/admin-overview";
import { eventDate } from "@/features/event-registration/model";
import { checkInHref } from "@/features/check-in/model";
import { cmsModuleHref } from "./navigation";
import { controlRoomGreeting, CREATE_EVENT_LINK, overviewAttention } from "./overview-model";

/** Active accounts include members still finishing their profile (phone, emergency contact, photo). */
function activeNote(complete: OverviewMetric<number> | undefined) {
  return complete?.state === "ok" ? `${complete.value.toLocaleString("en-US")} with a complete profile` : "Accounts that can sign in";
}

function KeyNumber({ title, metric, note }: {
  title: string; metric: OverviewMetric<number>; note: string;
}) {
  if (metric.state === "hidden") return null;
  return (
    <div className="uss-control-room-stat">
      <dt>{title}</dt>
      {metric.state === "ok"
        ? <dd className="uss-stat-number">{metric.value.toLocaleString("en-US")}</dd>
        : <dd className="uss-control-room-muted" role="status">Unavailable</dd>}
      <dd className="uss-control-room-muted">{note}</dd>
    </div>
  );
}

function UpcomingEvents({ metric }: { metric: OverviewMetric<EventOperation[]> }) {
  if (metric.state === "hidden") return null;
  return (
    <section className="uss-control-room-panel" id="control-room-events-panel" aria-labelledby="control-room-events">
      <header className="uss-control-room-panel-header">
        <h2 id="control-room-events">Upcoming events</h2>
        <Link className="uss-text-link" href={cmsModuleHref("events")}>Manage events →</Link>
      </header>
      {metric.state === "unavailable" ? <p className="uss-control-room-muted" role="status">Upcoming events are unavailable.</p>
        : metric.value.length === 0 ? (
          <div className="uss-control-room-empty">
            <p>No upcoming or ongoing events.</p>
            <p className="uss-control-room-muted">Publish an upcoming event to make it available on Runs.</p>
            <LinkButton variant="primary" href={CREATE_EVENT_LINK}>Create event</LinkButton>
          </div>
        ) : (
          <ul className="uss-control-room-event-list">
            {metric.value.slice(0, 5).map(event => (
              <li key={event.id} className="uss-control-room-event">
                <h3>{event.title}</h3>
                <p className="uss-control-room-muted">{eventDate(event.startsAt, event.timezone)}</p>
                <dl>
                  <div><dt>Confirmed</dt><dd>{event.confirmed}{event.capacity ? ` / ${event.capacity}` : ""}</dd></div>
                  <div><dt>Waitlisted</dt><dd>{event.waitlisted}</dd></div>
                  <div><dt>Pending</dt><dd>{event.pending}</dd></div>
                  <div><dt>Cancelled</dt><dd>{event.cancelled}</dd></div>
                  <div><dt>Checked in</dt><dd>{event.checkedIn}</dd></div>
                </dl>
                {event.capacity ? (
                  <progress value={Math.min(event.confirmed, event.capacity)} max={event.capacity}
                    aria-label={`${event.confirmed} of ${event.capacity} places confirmed`} />
                ) : <p className="uss-control-room-muted">No capacity limit set.</p>}
                <div className="uss-control-room-actions">
                  <Link className="uss-text-link" href={cmsModuleHref("participants", { eventId: event.id })}>Participants →</Link>
                  <Link className="uss-text-link" href={checkInHref(event.id)}>Event check-in →</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

function ContentPanel() {
  const links = [
    { module: "stories", label: "Stories", detail: "Articles", permission: "cms.content.manage" },
    { module: "gallery", label: "Gallery", detail: "Photo albums", permission: "cms.content.manage" },
    { module: "partners", label: "Partners", detail: "Partner profiles", permission: "partners.manage" },
    { module: "content", label: "Website pages", detail: "Page content", permission: "cms.content.manage" },
  ] as const;
  return (
    <PermissionGate anyOf={["cms.content.manage", "partners.manage"]}>
      <section className="uss-control-room-panel" aria-labelledby="control-room-editorial">
        <header className="uss-control-room-panel-header"><h2 id="control-room-editorial">Content</h2></header>
        <ul className="uss-control-room-content-links">
          {links.map(({ module, label, detail, permission }) => (
            <PermissionGate permission={permission} key={module}>
              <li><Link href={cmsModuleHref(module)}><span>{label}</span><span className="uss-control-room-muted">{detail} →</span></Link></li>
            </PermissionGate>
          ))}
        </ul>
      </section>
    </PermissionGate>
  );
}

function NeedsAttention({ attention }: { attention: ReturnType<typeof overviewAttention> }) {
  return (
    <section className="uss-control-room-attention" aria-labelledby="control-room-attention">
      <h2 className="uss-overline" id="control-room-attention">Needs attention</h2>
      <div className="uss-control-room-attention-surface">
        {attention.items.length > 0 && (
          <ul className="uss-control-room-attention-list">
            {attention.items.map(item => (
              <li key={item.title}>
                <span className="uss-control-room-count" aria-hidden="true">
                  {item.module === "settings" ? "!" : item.count > 99 ? "99+" : item.count}
                </span>
                <div>
                  <h3>{item.module !== "settings" && <span className="uss-sr-only">{item.count} </span>}{item.title}</h3>
                  <p className="uss-control-room-muted">{item.detail}</p>
                </div>
                <LinkButton variant="secondary" href={item.href}>{item.action}</LinkButton>
              </li>
            ))}
          </ul>
        )}
        {attention.outbox && (
          <p className="uss-control-room-muted" data-testid="email-outbox-summary">
            Email today: {attention.outbox.queued} queued, {attention.outbox.deferred} deferred, {attention.outbox.sentToday} sent,{" "}
            {attention.outbox.failed} failed (7 days). {attention.outbox.remainingToday} of {attention.outbox.dailyLimit} sends left today.
          </p>
        )}
        {attention.unavailable && <p className="uss-control-room-muted" role="status">Some counts are unavailable.</p>}
        {!attention.unavailable && attention.items.length === 0 && (
          <p className="uss-control-room-clear" role="status">All clear. Nothing needs you right now.</p>
        )}
        {attention.items.length > 0 && attention.clear.length > 0 && (
          <p className="uss-control-room-clear" role="status">
            {attention.unavailable ? "Clear." : "Everything else is clear."} No {attention.clear.join(", no ")}.
          </p>
        )}
      </div>
    </section>
  );
}

export function OverviewView({ overview, attention = overviewAttention(overview), operator }: {
  overview: Overview | null;
  attention?: ReturnType<typeof overviewAttention>;
  operator?: { name: string; role: string };
}) {
  const unavailable = { state: "unavailable" } as const;
  const members = overview?.membersByStatus ?? unavailable;
  const attendance = overview?.attendance ?? unavailable;
  return (
    <div className="uss-control-room-overview">
      <header className="uss-control-room-intro">
        {operator && <p className="uss-control-room-muted">Signed in as {operator.name} · {operator.role}</p>}
        <h1>{controlRoomGreeting()}</h1>
        <div className="uss-control-room-actions">
          <PermissionGate permission="events.manage">
            <LinkButton variant="primary" href={CREATE_EVENT_LINK}>+ Create event</LinkButton>
          </PermissionGate>
          <PermissionGate permission="members.lookup">
            <LinkButton variant="secondary" href={cmsModuleHref("member-scanner")}>Scan member card</LinkButton>
          </PermissionGate>
        </div>
      </header>
      <NeedsAttention attention={attention} />
      <dl className="uss-control-room-stats" aria-label="Key numbers">
        <PermissionGate permission="members.read">
          <KeyNumber title="Active accounts" metric={members.state === "ok" ? { state: "ok", value: members.value.active } : members} note={activeNote(overview?.activeProfileComplete)} />
          <KeyNumber title="Pending verification" metric={members.state === "ok" ? { state: "ok", value: members.value.pending_verification } : members} note="Awaiting email verification" />
        </PermissionGate>
        <PermissionGate permission="events.manage">
          <KeyNumber title="Upcoming events" metric={overview?.upcomingEvents ?? unavailable} note="Published events ahead" />
          <KeyNumber title="Check-ins (30 days)" metric={attendance.state === "ok" ? { state: "ok", value: attendance.value.last30Days } : attendance} note="Recorded attendance" />
        </PermissionGate>
      </dl>
      <div className="uss-control-room-panels">
        <PermissionGate permission="events.manage"><UpcomingEvents metric={overview?.eventOperations ?? unavailable} /></PermissionGate>
        <ContentPanel />
      </div>
    </div>
  );
}
