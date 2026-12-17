import Link from "next/link";
import { readOwnAttendance } from "@/lib/checkin/member-attendance";

const attendanceDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});

/** D4.3 own attendance history: check-ins only (never registrations), newest first, 10 per page. */
export async function AttendanceHistory({ before }: { before?: string }) {
  const attendance = await readOwnAttendance(before);
  return (
    <section id="attendance" className="uss-member-panel uss-her-card-soft" aria-labelledby="attendance-title">
      <h2 id="attendance-title">Attendance history</h2>
      {!attendance ? (
        <p role="status">Attendance is unavailable right now. Refresh the page to try again.</p>
      ) : (
        <>
          <dl className="uss-dashboard-stats">
            <div><dt>Community runs attended</dt><dd>{attendance.stats.total}</dd></div>
            <div><dt>Weekly streak</dt><dd>{attendance.stats.streakWeeks} {attendance.stats.streakWeeks === 1 ? "week" : "weeks"}</dd></div>
          </dl>
          <p className="uss-dashboard-note">
            A run counts when crew check you in on the day. Registering alone does not count. Weeks start on
            Monday in Jakarta time (WIB); a streak continues until you miss a full week.
          </p>
          {attendance.entries.length ? (
            <ol className="uss-dashboard-activity">
              {attendance.entries.map(entry => (
                <li key={entry.id}>
                  <span><strong>{entry.title}</strong>{entry.registrationCancelled ? " (registration later cancelled; attendance still counts)" : ""}</span>
                  <time dateTime={entry.checkedInAt}>{attendanceDate.format(new Date(entry.checkedInAt))} WIB</time>
                </li>
              ))}
            </ol>
          ) : <p role="status">{before ? "No older check-ins." : "No check-ins recorded yet. Your first run will appear here after crew check you in."}</p>}
          <p className="uss-registration-actions">
            {attendance.next && <Link href={"/dashboard/events?" + new URLSearchParams({ before: attendance.next }) + "#attendance"}>Older check-ins</Link>}
            {before && <Link href="/dashboard/events#attendance">Latest check-ins</Link>}
          </p>
        </>
      )}
    </section>
  );
}
