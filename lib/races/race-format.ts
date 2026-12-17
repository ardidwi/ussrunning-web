// Pure formatting and parsing for race targets (spec section 3). Integer seconds, no 24h cap, no float equality.
export const MAX_TARGET_SECONDS = 2_592_000; // 30 days, the 039 CHECK

/** "H:MM:SS" (hours may exceed 24). Returns null for an invalid or empty value. */
export function parseDuration(hours: string, minutes: string, seconds: string): number | null {
  const parts = [hours, minutes, seconds].map((v) => (v ?? "").trim());
  if (parts.every((v) => v === "")) return null;
  if (!parts.every((v) => v === "" || /^\d{1,6}$/.test(v))) return null;
  const [h, m, s] = parts.map((v) => (v === "" ? 0 : Number(v)));
  if (m > 59 || s > 59) return null;
  const total = h * 3600 + m * 60 + s;
  return total > 0 && total <= MAX_TARGET_SECONDS ? total : null;
}

export function formatDuration(total: number | null | undefined): string {
  if (total == null || !Number.isFinite(total) || total <= 0) return "";
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function splitDuration(total: number | null | undefined): { h: string; m: string; s: string } {
  if (!total) return { h: "", m: "", s: "" };
  return { h: String(Math.floor(total / 3600)), m: String(Math.floor((total % 3600) / 60)).padStart(2, "0"), s: String(total % 60).padStart(2, "0") };
}

/** Average pace per km, rounded to the nearest second (carry into minutes). distance in metres as a decimal string. */
export function formatPace(totalSeconds: number | null | undefined, distanceM: string | number): string {
  const metres = typeof distanceM === "number" ? distanceM : Number(distanceM);
  if (!totalSeconds || !(metres > 0)) return "";
  const perKm = Math.round(totalSeconds / (metres / 1000));
  return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, "0")} /km`;
}

/** One category label without repeating itself: "10K", "Half Marathon · 21.0975 km", "Sprint · 7.5 km". */
export function categoryText(label: string, distanceM: string | number): string {
  const metres = typeof distanceM === "number" ? distanceM : Number(distanceM);
  const km = Number((metres / 1000).toFixed(4));
  const clean = label.trim();
  if (clean.replace(/\s+/g, "").toUpperCase() === `${km}K`) return clean;
  if (metres === 42195 || metres === 21097.5) return `${clean} · ${km} km`;
  return `${clean} · ${formatDistance(metres)}`;
}

export function formatDistance(distanceM: string | number): string {
  const metres = typeof distanceM === "number" ? distanceM : Number(distanceM);
  if (!(metres > 0)) return "";
  if (metres === 42195) return "Marathon · 42.195 km";
  if (metres === 21097.5) return "Half marathon · 21.0975 km";
  const km = metres / 1000;
  return `${Number.isInteger(km) ? km : Number(km.toFixed(3))} km`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A local calendar date (YYYY-MM-DD) shown as written, never shifted through a device time zone. */
export function formatLocalDate(iso: string | null | undefined): string {
  if (!iso) return "Date to be confirmed";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "Date to be confirmed";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function formatDateRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return "Date to be confirmed";
  return end && end !== start ? `${formatLocalDate(start)} – ${formatLocalDate(end)}` : formatLocalDate(start);
}

/** Whole days from today to a local race date (both YYYY-MM-DD). */
export function daysUntil(today: string, date: string | null | undefined): number | null {
  if (!date) return null;
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
}

export const ENTRY_STATE_LABEL: Record<string, string> = {
  planning: "Planning",
  registered: "Registered (self-reported)",
  withdrawn: "Withdrawn",
};

/** The publish rule shown to admins; the server re-checks the same three facts in one statement (D02, D07). */
export const PUBLISH_HELP = "A race needs a start date, at least one category and an official link before members can find it.";
export function publishBlocker(has: { startDate: boolean; categories: boolean; officialLink: boolean }): string | null {
  if (!has.startDate) return "Needs start date";
  if (!has.categories) return "Needs a category";
  if (!has.officialLink) return "Needs official link";
  return null;
}
