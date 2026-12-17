import "server-only";
import { createHash } from "node:crypto";
import type { EntryView } from "./race-types";
import { calendarEligibility, type CalendarBlock, type CalendarEvent } from "./calendar";
import { categoryText, formatDateRange } from "./race-format";

export type CalendarOffer =
  | { ok: true; event: CalendarEvent; uid: string; raceName: string; dateText: string; category: string }
  | { ok: false; reason: CalendarBlock };

/** Stable, non-identifying UID: a one-way hash, so re-exports replace the same event and no internal id leaves USS. */
export function calendarUid(entryId: string): string {
  return `${createHash("sha256").update(`uss-calendar-v1:${entryId}`).digest("hex").slice(0, 32)}@ussrunning.com`;
}

/** Called only with the member's own entry (loadOwnEntry / loadMyRaces already enforce ownership). */
export function calendarOffer(entry: EntryView, now = new Date()): CalendarOffer {
  const result = calendarEligibility(entry, now);
  if (!result.ok) return result;
  return {
    ok: true,
    event: result.event,
    uid: calendarUid(entry.id),
    raceName: entry.raceName,
    dateText: formatDateRange(entry.startDate, entry.endDate),
    category: categoryText(entry.categoryLabel, entry.distanceM),
  };
}
