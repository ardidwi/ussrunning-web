import { Badge, LinkButton } from "@/components/ui";
import { eventDate } from "@/features/event-registration/model";
import type { ActivityItem, ActivityKind, MemberDashboardSummary, NextRun, PassState } from "@/lib/member/dashboard-summary";
import { DashboardSection, DashboardUnavailable } from "./DashboardSection";

/** 6.5 member overview panels: next confirmed run + Event Pass, attendance stats, recent own activity. */
const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  registered: "Registered for",
  waitlisted: "Joined the waitlist for",
  registration_cancelled: "Registration cancelled for",
  checked_in: "Checked in at",
  account_activated: "Account activated",
  profile_updated: "Profile updated",
  photo_uploaded: "Profile photo submitted for review",
  preferences_updated: "Communication preferences updated",
  export_generated: "Data export downloaded",
};
const PASS: Record<PassState, { tone: "success" | "warning" | "error" | "info"; label: string; note: string }> = {
  active: { tone: "success", label: "Event Pass ready", note: "Show it at check-in. It is separate from your Member Card." },
  none: { tone: "info", label: "Event Pass not issued yet", note: "Your pass appears here once USS Running issues it for this confirmed run." },
  revoked: { tone: "error", label: "Event Pass revoked", note: "This pass can no longer be used. Contact USS Running if you think this is a mistake." },
  expired: { tone: "warning", label: "Event Pass expired", note: "This pass is no longer valid for check-in." },
};
const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const unavailable = "Unavailable right now. Refresh the dashboard to try again.";

function NextRunPanel({ value }: { value: NextRun }) {
  if (!value) {
    return (
      <>
        <DashboardUnavailable title="No confirmed run ahead." description="Register for an upcoming community run and it will show here with your Event Pass." />
        <LinkButton href="/runs" variant="text">See upcoming runs ↗</LinkButton>
      </>
    );
  }
  const pass = PASS[value.pass];
  const passHref = `/dashboard/registrations/${value.registrationId}?${new URLSearchParams({ eventId: value.event.id })}`;
  return (
    <>
      <h3 className="uss-dashboard-run-title">{value.event.title}</h3>
      <dl className="uss-dashboard-facts">
        <div><dt>When</dt><dd>{eventDate(value.event.startsAt, value.event.timezone)}</dd></div>
        {value.event.venue && <div><dt>Where</dt><dd>{value.event.venue}</dd></div>}
        <div><dt>Registration</dt><dd>Confirmed</dd></div>
      </dl>
      <p><Badge tone={pass.tone}>{pass.label}</Badge></p>
      <p className="uss-dashboard-note">{pass.note}</p>
      <LinkButton href={passHref} variant={value.pass === "active" ? "primary" : "secondary"}>
        {value.pass === "active" ? "Open Event Pass ↗" : "View registration ↗"}
      </LinkButton>
    </>
  );
}

function ActivityList({ items }: { items: ActivityItem[] }) {
  if (!items.length) return <DashboardUnavailable title="No activity yet." description="Registrations, check-ins and profile changes you make will appear here." />;
  return (
    <ol className="uss-dashboard-activity">
      {items.map(item => (
        <li key={item.id}>
          <span>{ACTIVITY_LABELS[item.kind] ?? "Account activity"}{item.title ? <> <strong>{item.title}</strong></> : null}</span>
          <time dateTime={item.at}>{when.format(new Date(item.at))} WIB</time>
        </li>
      ))}
    </ol>
  );
}

export function MemberSummaryPanels({ summary }: { summary?: MemberDashboardSummary }) {
  const attendance = summary?.attendance, nextRun = summary?.nextRun, activity = summary?.activity;
  return (
    <>
      <DashboardSection title="Next run">
        {nextRun?.state === "ok" ? <NextRunPanel value={nextRun.value} /> : <p role="status">{unavailable}</p>}
      </DashboardSection>
      <DashboardSection title="Attendance">
        {attendance?.state === "ok" ? (
          <>
            <dl className="uss-dashboard-stats">
              <div><dt>Community runs attended</dt><dd>{attendance.value.total}</dd></div>
              <div><dt>Weekly streak</dt><dd>{attendance.value.streakWeeks} {attendance.value.streakWeeks === 1 ? "week" : "weeks"}</dd></div>
            </dl>
            <p className="uss-dashboard-note">
              {attendance.value.lastCheckInAt
                ? <>Last check-in {when.format(new Date(attendance.value.lastCheckInAt))} WIB. </>
                : <>No check-ins yet. </>}
              Counted from crew check-ins at the run, not from registrations.
            </p>
          </>
        ) : <p role="status">{unavailable}</p>}
        <LinkButton href="/dashboard/events#attendance" variant="text">Attendance history ↗</LinkButton>
      </DashboardSection>
      <DashboardSection title="Recent activity">
        {activity?.state === "ok" ? <ActivityList items={activity.value} /> : <p role="status">{unavailable}</p>}
      </DashboardSection>
    </>
  );
}
