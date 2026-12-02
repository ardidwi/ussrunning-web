import Link from "next/link";
import { readOwnAttendance } from "@/lib/checkin/member-attendance";

const attendanceDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});

export async function AttendanceHistory({ before }: { before?: string }) {
  const attendance = await readOwnAttendance(before);
  return (
    <section id="attendance" className="uss-member-panel" aria-labelledby="attendance-title">
      <h2 id="attendance-title">Attendance history</h2>
      {!attendance ? (
        <p role="status">Attendance is unavailable. Refresh the page to try again.</p>
      ) : (
        <>
          <dl>
            <dt>Runs attended</dt><dd>{attendance.total}</dd>
            <dt>Consecutive weeks attended</dt><dd>{attendance.streak}</dd>
          </dl>
          <p>Attendance is recorded when crew check you in. Weeks are measured in Jakarta time.</p>
          {attendance.entries.length ? (
            <ul>
              {attendance.entries.map(entry => (
                <li key={entry.id}>
                  <strong>{entry.title}</strong>{" "}
                  <time dateTime={entry.checkedInAt}>{attendanceDate.format(new Date(entry.checkedInAt))} WIB</time>
                </li>
              ))}
            </ul>
          ) : <p>{before ? "No older check-ins." : "No check-ins recorded yet."}</p>}
          {attendance.next && <Link href={"/dashboard/events?" + new URLSearchParams({ before: attendance.next }) + "#attendance"}>Older check-ins</Link>}
          {before && <p><Link href="/dashboard/events#attendance">Latest check-ins</Link></p>}
        </>
      )}
    </section>
  );
}
