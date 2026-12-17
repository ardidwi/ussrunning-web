// Add to Calendar (owner master brief 17 Dec 2026, pp. 7-8 and 10; docs/design/USS-CALENDAR-GOLDEN-FIXTURES.md).
// Pure and dependency-free: the same code builds the Google draft link on the page and the .ics file in the route.
// All-day DATE values only: no times, offsets or VTIMEZONE, and no conversion through UTC midnight. Export is a
// one-time copy: no OAuth, no calendar read/write, no sync. Only public race fields leave USS (data minimization).
import type { SourceView } from "./race-types";

export type CalendarReminder = "none" | "P1D" | "P7D";
export const CALENDAR_REMINDERS: { value: CalendarReminder; label: string }[] = [
  { value: "none", label: "None" },
  { value: "P1D", label: "1 day before" },
  { value: "P7D", label: "1 week before" },
];
export const DEFAULT_REMINDER: CalendarReminder = "P1D";
export const OFFICIAL_CHECK = "Check official race details before race day.";

/** The EntryView fields the export may read. Nothing else (no target, identity or internal route) is accepted. */
export interface CalendarEntry {
  state: string;
  editionStatus: string;
  raceName: string;
  categoryLabel: string;
  startDate: string | null;
  endDate: string | null;
  city: string | null;
  timezone: string;
  sources: SourceView[];
}

export type CalendarBlock = "date_unknown" | "postponed" | "cancelled" | "withdrawn" | "past" | "unavailable" | "invalid_range";
export const CALENDAR_BLOCK_MESSAGE: Record<CalendarBlock, string> = {
  date_unknown: "Calendar export is unavailable until the race date is confirmed.",
  postponed: "Race postponed. Check the official link for the new date.",
  cancelled: "This race was cancelled by the organiser.",
  withdrawn: "This entry is withdrawn. Calendar export is unavailable.",
  past: "This race date has passed. Calendar export is for upcoming races.",
  unavailable: "Race details are unavailable. Check again later.",
  invalid_range: "The race dates need confirmation before calendar export.",
};

export interface CalendarEvent {
  summary: string;
  start: string; // YYYY-MM-DD, inclusive
  endExclusive: string; // YYYY-MM-DD, the day after the last race day
  city: string | null;
  officialUrl: string | null;
}
export type CalendarEligibility = { ok: true; event: CalendarEvent } | { ok: false; reason: CalendarBlock };

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real Gregorian date (2027-02-29 is rejected, never normalized). */
export function isCalendarDate(value: string | null): value is string {
  const m = value ? ISO_DATE.exec(value) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Calendar-day arithmetic on a date-only value (UTC is used purely as a Gregorian counter, never as a time). */
export function nextDay(value: string): string {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** Today in the race's own time zone; null when the zone is unknown, so eligibility fails closed. */
export function raceLocalToday(timezone: string, now: Date): string | null {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const part = (type: string) => parts.find((p) => p.type === type)?.value;
    const today = `${part("year")}-${part("month")}-${part("day")}`;
    return isCalendarDate(today) ? today : null;
  } catch {
    return null;
  }
}

/** A reviewed official link only: verified website first, then verified Instagram. */
export function officialLink(sources: SourceView[]): string | null {
  const verified = sources.filter((s) => s.reviewState === "verified" && /^https:\/\//.test(s.url));
  return (verified.find((s) => s.kind === "website") ?? verified[0])?.url ?? null;
}

/**
 * Own, published, upcoming Planning/Registered entry with a valid known date. A race on its race-local date today
 * stays eligible; a multi-day race that has already started does not (owner decision 17 Dec 2026).
 */
export function calendarEligibility(entry: CalendarEntry, now: Date): CalendarEligibility {
  if (entry.editionStatus === "postponed") return { ok: false, reason: "postponed" };
  if (entry.editionStatus === "cancelled") return { ok: false, reason: "cancelled" };
  if (entry.editionStatus !== "published") return { ok: false, reason: "unavailable" };
  if (entry.state === "withdrawn") return { ok: false, reason: "withdrawn" };
  if (entry.state !== "planning" && entry.state !== "registered") return { ok: false, reason: "unavailable" };
  if (entry.startDate === null) return { ok: false, reason: "date_unknown" };
  if (!isCalendarDate(entry.startDate)) return { ok: false, reason: "invalid_range" };
  const last = entry.endDate ?? entry.startDate;
  if (!isCalendarDate(last) || last < entry.startDate) return { ok: false, reason: "invalid_range" };
  const today = raceLocalToday(entry.timezone, now);
  if (!today) return { ok: false, reason: "unavailable" };
  if (entry.startDate < today) return { ok: false, reason: "past" };
  return {
    ok: true,
    event: {
      summary: `${entry.raceName} ${entry.categoryLabel}`.trim(),
      start: entry.startDate,
      endExclusive: nextDay(last),
      city: entry.city,
      officialUrl: officialLink(entry.sources),
    },
  };
}

const compact = (date: string) => date.replaceAll("-", "");
const details = (event: CalendarEvent) => (event.officialUrl ? `${OFFICIAL_CHECK}\n${event.officialUrl}` : OFFICIAL_CHECK);

/** Google Calendar's public event-template endpoint: a prefilled draft the member reviews and saves themselves. */
export function googleCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.summary, dates: `${compact(event.start)}/${compact(event.endExclusive)}` });
  if (event.city) params.set("location", event.city);
  params.set("details", details(event));
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** RFC 5545 TEXT escaping: backslash, semicolon, comma and line breaks. */
export function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();
/** Fold at 75 octets (continuation lines start with one space, which counts) without splitting a UTF-8 code point. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out.push(current);
      current = " ";
      size = 1;
    }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join("\r\n");
}

export function icsTimestamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** A complete VCALENDAR: UTF-8, CRLF after every line (including the last), one VEVENT, optional display alarm. */
export function buildIcs(event: CalendarEvent, options: { uid: string; dtstamp: string; reminder: CalendarReminder }): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//USS Running//EN",
    "BEGIN:VEVENT",
    `UID:${options.uid}`,
    `DTSTAMP:${options.dtstamp}`,
    `DTSTART;VALUE=DATE:${compact(event.start)}`,
    `DTEND;VALUE=DATE:${compact(event.endExclusive)}`,
    `SUMMARY:${escapeText(event.summary)}`,
    ...(event.city ? [`LOCATION:${escapeText(event.city)}`] : []),
    `DESCRIPTION:${escapeText(details(event))}`,
    ...(options.reminder === "none" ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:-${options.reminder}`, "DESCRIPTION:Race reminder", "END:VALARM"]),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function parseReminder(value: string | null): CalendarReminder {
  return value === "none" || value === "P7D" ? value : DEFAULT_REMINDER;
}

/** ASCII-only download name from the public race name and date, e.g. forest-loop-2027-01-16.ics. */
export function icsFilename(event: CalendarEvent): string {
  const slug = event.summary.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${slug || "race"}-${event.start}.ics`;
}
