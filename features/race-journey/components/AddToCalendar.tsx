"use client";

// Add to Calendar chooser (owner brief p. 7; copy deck docs/design/USS-HER-V2-APPEARANCE-CALENDAR-COPY.md section B).
// Google opens a prefilled draft the member saves themselves; Apple/other download a one-time .ics built here in the
// browser from public race fields. No OAuth, no sync, no "Saved" claim.
import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import {
  buildIcs,
  CALENDAR_REMINDERS,
  DEFAULT_REMINDER,
  googleCalendarUrl,
  icsFilename,
  icsTimestamp,
  OFFICIAL_CHECK,
  type CalendarEvent,
  type CalendarReminder,
} from "@/lib/races/calendar";

type Feedback = { title: string; detail: string; tone: "ok" | "error" } | null;

export function AddToCalendar({ event, uid, raceName, dateText, category }: { event: CalendarEvent; uid: string; raceName: string; dateText: string; category: string }) {
  const [open, setOpen] = useState(false);
  const [reminder, setReminder] = useState<CalendarReminder>(DEFAULT_REMINDER);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const id = useId();

  function download() {
    try {
      const ics = buildIcs(event, { uid, dtstamp: icsTimestamp(new Date()), reminder });
      const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = icsFilename(event);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ title: "Calendar file downloaded", detail: "Open the .ics file in your calendar app and confirm the import.", tone: "ok" });
    } catch {
      setFeedback({ title: "We couldn't prepare the calendar file. Try again.", detail: "", tone: "error" });
    }
  }

  return (
    <>
      <button type="button" className="uss-button uss-button-secondary uss-cal-cta" onClick={() => { setFeedback(null); setOpen(true); }}>
        Add to Calendar
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add to Calendar"
        description="Keep your next finish line on your calendar."
        className="uss-cal-dialog"
        actions={<button type="button" className="uss-button uss-button-secondary" onClick={() => setOpen(false)}>Close</button>}
      >
        <dl className="uss-cal-summary">
          <div><dt>Race</dt><dd>{raceName}</dd></div>
          <div><dt>Date</dt><dd>{dateText} · All day</dd></div>
          {event.city && <div><dt>City</dt><dd>{event.city}</dd></div>}
          <div><dt>Category</dt><dd>{category}</dd></div>
        </dl>
        <ul className="uss-cal-options">
          <li>
            <a
              className="uss-button uss-button-primary"
              href={googleCalendarUrl(event)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setFeedback({ title: "Calendar opened", detail: "Review and save the event in Google Calendar.", tone: "ok" })}
            >
              Open Google Calendar
            </a>
            <p className="uss-race-muted">Open a pre-filled event. Review and save it in Google Calendar.</p>
          </li>
          <li>
            <button type="button" className="uss-button uss-button-secondary" onClick={download}>Apple Calendar (.ics)</button>
            <p className="uss-race-muted">Download the calendar file, then import it in Apple Calendar.</p>
          </li>
          <li>
            <button type="button" className="uss-button uss-button-secondary" onClick={download}>Other calendars (.ics)</button>
            <p className="uss-race-muted">Download a calendar file for your preferred app.</p>
          </li>
        </ul>
        <div className="uss-cal-reminder">
          <label htmlFor={`${id}-reminder`}>Reminder (.ics)</label>
          <select id={`${id}-reminder`} className="uss-control" value={reminder} onChange={(e) => setReminder(e.target.value as CalendarReminder)} aria-describedby={`${id}-reminder-help`}>
            {CALENDAR_REMINDERS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <p id={`${id}-reminder-help`} className="uss-race-muted">Calendar apps may change reminder settings. Set Google Calendar reminders in Google Calendar.</p>
        </div>
        <div role="status" aria-live="polite" className="uss-cal-feedback">
          {feedback && (
            <p className={feedback.tone === "error" ? "uss-cal-error" : undefined}>
              <strong>{feedback.title}</strong>{feedback.detail ? ` ${feedback.detail}` : ""}
            </p>
          )}
        </div>
        <ul className="uss-cal-notes uss-race-muted">
          <li>Race times are not included. This is an all-day calendar entry.</li>
          <li>Calendar copies don&apos;t update automatically. If race details change, update your calendar manually.</li>
          <li>{OFFICIAL_CHECK}</li>
          <li>Only race name, category, date, city and an available reviewed official link are included.</li>
        </ul>
      </Modal>
    </>
  );
}
