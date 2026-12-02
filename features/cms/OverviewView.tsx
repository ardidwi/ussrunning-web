import { LinkButton } from "@/components/ui";
import { PermissionGate } from "@/features/permissions/Permissions";
import type { ReactNode } from "react";
import type { AdminOverview as Overview, EventOperation, OverviewMetric } from "@/lib/admin-users/admin-overview";
import { STATUS_LABELS, MEMBER_STATUSES } from "@/features/members-cms/model";
import { eventDate } from "@/features/event-registration/model";
import { checkInHref } from "@/features/check-in/model";
import { cmsModuleHref, type CmsModule } from "./navigation";

type Permission = Parameters<typeof PermissionGate>[0]["permission"];

function Metric<T>({ title, metric, render, href, linkLabel }: {
  title: string; metric: OverviewMetric<T>; render: (value: T) => ReactNode; href: string; linkLabel: string;
}) {
  if (metric.state === "hidden") return null;
  return (
    <article className="uss-member-panel uss-admin-metric" aria-labelledby={`metric-${title}`}>
      <h2 id={`metric-${title}`}>{title}</h2>
      {metric.state === "ok" ? render(metric.value) : (
        <p className="uss-admin-unavailable" role="status">Unavailable. This data source isn&apos;t ready in this environment (pending migration or service outage).</p>
      )}
      <LinkButton href={href} variant="text">{linkLabel} ↗</LinkButton>
    </article>
  );
}
const big = (value: number, unit: string) => <p className="uss-admin-figure"><strong>{value.toLocaleString("en-US")}</strong> <span>{unit}</span></p>;

function EventOperations({ metric }: { metric: OverviewMetric<EventOperation[]> }) {
  if (metric.state === "hidden") return null;
  return (
    <section className="uss-member-panel uss-admin-events" aria-labelledby="ops-events-title">
      <h2 id="ops-events-title">Event operations</h2>
      {metric.state !== "ok" ? (
        <p className="uss-admin-unavailable" role="status">Unavailable. Event numbers could not be loaded; event tools in the menu still work.</p>
      ) : !metric.value.length ? (
        <p role="status">No upcoming or ongoing published events. <a href={cmsModuleHref("events")}>Create or publish an event ↗</a></p>
      ) : (
        <ul className="uss-admin-event-list">
          {metric.value.map(event => {
            const used = event.confirmed;
            const percent = event.capacity ? Math.min(100, Math.round((used / event.capacity) * 100)) : null;
            return (
              <li key={event.id} className="uss-admin-event">
                <div className="uss-admin-event-head">
                  <h3>{event.title}</h3>
                  <p>{eventDate(event.startsAt, event.timezone)}</p>
                </div>
                <dl className="uss-admin-event-counts">
                  <div><dt>Confirmed</dt><dd>{event.confirmed}{event.capacity ? ` / ${event.capacity}` : ""}</dd></div>
                  <div><dt>Waitlisted</dt><dd>{event.waitlisted}</dd></div>
                  <div><dt>Pending</dt><dd>{event.pending}</dd></div>
                  <div><dt>Cancelled</dt><dd>{event.cancelled}</dd></div>
                  <div><dt>Checked in</dt><dd>{event.checkedIn}</dd></div>
                </dl>
                {percent !== null ? (
                  <progress value={percent} max={100} aria-label={`${percent}% of capacity confirmed`} />
                ) : <p className="uss-settings-meta">No capacity limit set.</p>}
                <div className="uss-admin-event-actions">
                  <LinkButton href={cmsModuleHref("participants", { eventId: event.id })} variant="secondary">Participants ↗</LinkButton>
                  <LinkButton href={checkInHref(event.id)} variant="secondary">Event check-in ↗</LinkButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const OPERATIONS: [string, string, Permission][] = [
  [checkInHref(), "Event check-in (Event Pass)", "events.manage"],
  [cmsModuleHref("member-scanner"), "Scan member (Member Card)", "members.lookup"],
  [cmsModuleHref("notifications", { status: "failed" }), "Failed notifications", "events.manage"],
  [cmsModuleHref("moderation"), "Photo review queue", "members.photo.review"],
  [cmsModuleHref("events"), "Manage events", "events.manage"],
  [cmsModuleHref("stories"), "Open Stories", "cms.content.manage"],
];
const GOVERNANCE: [string, string, Permission][] = [
  [cmsModuleHref("members"), "Accounts", "users.manage"],
  [cmsModuleHref("roles"), "Roles", "roles.manage"],
  [cmsModuleHref("activity"), "Audit history", "audit.read.all"],
  [cmsModuleHref("data-rights"), "Data requests", "users.manage"],
  [cmsModuleHref("settings"), "System settings", "settings.manage"],
  [cmsModuleHref("settings", { view: "health" }), "System health", "settings.manage"],
];
const auditLink: [CmsModule, string, Permission] = ["activity", "Audit history", "audit.read"];

export function OverviewView({ overview }: { overview: Overview | null }) {
  return (
    <>
      <header className="uss-member-intro">
        <p className="uss-member-kicker">USS CMS / OVERVIEW</p>
        <h1>KEEP THE CREW<br />IN THE KNOW.</h1>
        <p>Live numbers from the protected services. Each card only appears when your account has access to it. Zero means none; &ldquo;Unavailable&rdquo; means the number could not be loaded.</p>
      </header>
      {!overview ? (
        <p className="uss-member-panel uss-admin-unavailable" role="status">Overview numbers are unavailable right now. Modules in the menu still work.</p>
      ) : (
        <>
          <EventOperations metric={overview.eventOperations} />
          <div className="uss-admin-metrics">
            <Metric title="Members" metric={overview.membersByStatus} href={cmsModuleHref("members")} linkLabel="Open members"
              render={counts => (
                <dl className="uss-admin-status-counts">
                  {MEMBER_STATUSES.map(status => (
                    <div key={status}><dt>{STATUS_LABELS[status]}</dt><dd>{counts[status].toLocaleString("en-US")}</dd></div>
                  ))}
                </dl>
              )} />
            <Metric title="Upcoming events" metric={overview.upcomingEvents} href={cmsModuleHref("events")} linkLabel="Open events"
              render={value => big(value, value === 1 ? "published event ahead" : "published events ahead")} />
            <Metric title="Attendance" metric={overview.attendance} href={checkInHref()} linkLabel="Event check-in"
              render={value => (
                <dl className="uss-admin-status-counts">
                  <div><dt>Check-ins, last 7 days</dt><dd>{value.last7Days.toLocaleString("en-US")}</dd></div>
                  <div><dt>Check-ins, last 30 days</dt><dd>{value.last30Days.toLocaleString("en-US")}</dd></div>
                </dl>
              )} />
            <Metric title="Photo review" metric={overview.avatarQueue} href={cmsModuleHref("moderation")} linkLabel="Review photos"
              render={value => big(value, value === 1 ? "photo waiting" : "photos waiting")} />
            <Metric title="Failed notifications" metric={overview.failedNotifications} href={cmsModuleHref("notifications", { status: "failed" })} linkLabel="Open failed notifications"
              render={value => big(value, value === 1 ? "email failed" : "emails failed")} />
            <Metric title="Data requests" metric={overview.openDataRequests} href={cmsModuleHref("data-rights")} linkLabel="Open data requests"
              render={value => big(value, value === 1 ? "open deletion request" : "open deletion requests")} />
          </div>
        </>
      )}
      <section className="uss-admin-shortcuts" aria-labelledby="ops-shortcuts-title">
        <h2 id="ops-shortcuts-title">Operations</h2>
        <div className="uss-member-quick">
          {OPERATIONS.map(([href, label, permission]) => (
            <PermissionGate key={href} permission={permission}>
              <LinkButton href={href} variant="secondary">{label} ↗</LinkButton>
            </PermissionGate>
          ))}
          <PermissionGate permission={auditLink[2]}>
            <PermissionGate permission="audit.read.all" fallback={<LinkButton href={cmsModuleHref(auditLink[0])} variant="secondary">{auditLink[1]} ↗</LinkButton>}>
              {null}
            </PermissionGate>
          </PermissionGate>
        </div>
      </section>
      <PermissionGate permission="settings.manage">
        <section className="uss-admin-shortcuts" aria-labelledby="governance-title">
          <h2 id="governance-title">Governance (Super Admin)</h2>
          <p className="uss-settings-meta">Account lifecycle, roles, audit and data requests stay explicitly authorized and audited. The last active Super Admin cannot be removed.</p>
          <div className="uss-member-quick">
            {GOVERNANCE.map(([href, label, permission]) => (
              <PermissionGate key={href} permission={permission}>
                <LinkButton href={href} variant="secondary">{label} ↗</LinkButton>
              </PermissionGate>
            ))}
          </div>
        </section>
      </PermissionGate>
    </>
  );
}
