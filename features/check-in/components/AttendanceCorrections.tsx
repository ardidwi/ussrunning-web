import { Button, EmptyState, Field, Input, LinkButton } from "@/components/ui";
import { readAttendanceCorrections } from "@/lib/checkin/attendance-correction-actions";
import type { AttendanceTimeSource } from "@/lib/checkin/attendance-correction-types";
import { eventDate } from "@/features/event-registration/model";
import { checkInHref } from "../model";
import { AttendanceCorrectionForm } from "./AttendanceCorrectionForm";

export function attendanceTime(at: string | null, source: AttendanceTimeSource | null, timezone: string) {
  if (!at) return null;
  const when = eventDate(at, timezone);
  return source === "recorded" ? `Recorded at ${when}` : source === "reported" ? `Attended at ${when} (reported)` : `Checked in ${when}`;
}

const lookupErrors: Record<string, string> = {
  NOT_REGISTERED_FOR_EVENT: "No registration for this run matches that Member Card or USS ID.",
  MEMBER_BARCODE_INVALID: "Enter an exact USS ID (for example USS-000123) or scan a Member Card.",
};

/** 036 step 3: super-admin attendance corrections for one run. Nothing is deleted; every change is audited. */
export async function AttendanceCorrections({ eventId, value }: { eventId: string; value: string }) {
  const result = await readAttendanceCorrections({ eventId, value: value || null });
  const back = <LinkButton href={checkInHref(eventId)} variant="text">Back to the scanner</LinkButton>;
  if (!result.ok && result.code in lookupErrors) {
    const base = await readAttendanceCorrections({ eventId });
    if (base.ok) return <Workspace eventId={eventId} value={value} data={{ ...base.data, participant: null }} error={lookupErrors[result.code]} back={back} />;
  }
  if (!result.ok)
    return <EmptyState title={result.code === "FORBIDDEN" ? "Only super admins can correct attendance." : "Attendance corrections are unavailable."} action={back} />;
  return <Workspace eventId={eventId} value={value} data={result.data} back={back} />;
}

function Workspace({ eventId, value, data, error, back }: {
  eventId: string; value: string; error?: string; back: React.ReactNode;
  data: Extract<Awaited<ReturnType<typeof readAttendanceCorrections>>, { ok: true }>["data"];
}) {
  const { run, participant, history } = data;
  return (
    <section className="uss-scanner uss-member-panel" aria-labelledby="corrections-heading">
      <p className="uss-member-kicker">USS CMS / EVENT CHECK-IN / CORRECTIONS</p>
      <h1 id="corrections-heading">Attendance corrections.</h1>
      <p>{run.title}. Super admins only. Nothing is deleted: every change keeps the original record and is audited with your reason.</p>
      <form method="get" action="/admin" className="uss-corrections-find">
        <input type="hidden" name="module" value="check-in" />
        <input type="hidden" name="event" value={eventId} />
        <input type="hidden" name="corrections" value="1" />
        <Field id="correction-member" label="Member Card or USS ID">
          <Input id="correction-member" name="member" defaultValue={value} autoComplete="off" required />
        </Field>
        <Button type="submit" variant="secondary">Find participant</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {participant && (
        <article className="uss-member-panel" aria-labelledby="correction-participant">
          <h2 id="correction-participant">{participant.name}</h2>
          <p>{participant.memberId} · registration {participant.registrationStatus}</p>
          <p role="status">{participant.state === "attended" ? "Attended" : participant.state === "corrected" ? "Not attended (corrected)" : "Not attended"}
            {participant.state === "attended" && ` · ${attendanceTime(participant.checkedInAt, participant.timeSource, run.timezone)}`}</p>
          <AttendanceCorrectionForm key={`${participant.registrationId}:${participant.state}`} eventId={eventId}
            registrationId={participant.registrationId} state={participant.state}
            canRecordNew={participant.state === "not_attended" && participant.registrationStatus === "confirmed"}
            window={{ opensAt: run.opensAt, closesAt: run.closesAt }} />
        </article>
      )}
      <h2>Correction history</h2>
      {history.length ? (
        <ol className="uss-corrections-history">
          {history.map(h => (
            <li key={h.id}>
              <p><strong>{h.memberId}</strong>: {h.attendedBefore ? "attended" : "not attended"} → {h.attendedAfter ? "attended" : "not attended"}
                {h.attendedAfter && h.checkedInAt && ` (${attendanceTime(h.checkedInAt, h.timeSource, run.timezone)})`}</p>
              <p>By {h.actorMemberId} on {eventDate(h.createdAt, run.timezone)}. Reason: {h.reason}</p>
            </li>
          ))}
        </ol>
      ) : <p>No corrections for this run.</p>}
      {back}
    </section>
  );
}
