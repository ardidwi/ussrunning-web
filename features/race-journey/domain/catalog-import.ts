/**
 * R1-B catalog import (owner ruling 2026-12-16): parse and validate a reviewer-sheet CSV into draft editions.
 * Pure and deterministic: no database access and no network access (links are normalized, never fetched).
 * Every accepted row becomes a DRAFT edition (needs review); the sheet's own status is kept only as advice for the
 * reviewer. Field rules mirror the migration 039 CHECKs so an accepted row never fails at insert time.
 */
import { normalizeOfficialSource, type OfficialSource } from "./official-source";

export const IMPORT_LIMITS = Object.freeze({ maxBytes: 512 * 1024, maxRows: 500, maxCell: 2048, maxFoundIn: 200, maxCategories: 12 });

export type Discipline = "road" | "trail";
export type ImportCategory = { label: string; distanceM: number; discipline: Discipline };
export type ImportRow = {
  line: number;
  raceName: string;
  normalizedName: string;
  editionLabel: string;
  localStartDate: string | null;
  localEndDate: string | null;
  city: string | null;
  categories: ImportCategory[];
  officialSource: OfficialSource | null;
  sheetStatus: string | null;
  foundIn: string | null;
  warnings: string[];
};
export type ImportRowError = { line: number; raceName: string | null; errors: string[] };
export type ImportResult =
  | { ok: true; rows: ImportRow[]; rejected: ImportRowError[] }
  | { ok: false; error: "IMPORT_EMPTY" | "IMPORT_TOO_LARGE" | "IMPORT_TOO_MANY_ROWS" | "IMPORT_BAD_CSV" | "IMPORT_MISSING_COLUMNS"; missing?: string[] };

type Column = "race" | "start" | "end" | "city" | "discipline" | "distances" | "status" | "link" | "foundIn";
const HEADER_ALIASES: Record<Column, string[]> = {
  race: ["race", "race name", "name", "event"],
  start: ["start date", "start", "date", "race date"],
  end: ["end date", "end"],
  city: ["city", "location"],
  discipline: ["discipline", "type"],
  distances: ["distances", "distance", "categories"],
  status: ["status"],
  link: ["official link", "official registration link", "registration link", "link", "url"],
  foundIn: ["found in", "source", "found"],
};
const REQUIRED: Column[] = ["race", "start", "discipline", "distances", "link"];
const TEXT_OK = /^[^\u0000-\u001f\u007f<>]*$/;

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. Returns null on an unterminated quote. */
export function parseCsv(text: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, i = 0;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i += 2; continue; } quoted = false; i++; continue; }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell === "") { quoted = true; i++; continue; }
    if (ch === ",") { row.push(cell); cell = ""; i++; continue; }
    if (ch === "\r" || ch === "\n") {
      row.push(cell); cell = ""; rows.push(row); row = [];
      i += ch === "\r" && src[i + 1] === "\n" ? 2 : 1; continue;
    }
    cell += ch; i++;
  }
  if (quoted) return null;
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, agt: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };

/** ISO YYYY-MM-DD, D/M/YYYY or D-M-YYYY (day first, Indonesian convention), or "D Mon YYYY". */
export function parseLocalDate(raw: string): { ok: true; date: string | null } | { ok: false } {
  const v = raw.trim();
  if (!v || /^(tbc|tba|tbd|-)$/i.test(v)) return { ok: true, date: null };
  let y: number, m: number, d: number, match: RegExpMatchArray | null;
  if ((match = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = v.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/)) && MONTHS[match[2].toLowerCase()]) [d, m, y] = [Number(match[1]), MONTHS[match[2].toLowerCase()], Number(match[3])];
  else return { ok: false };
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2100 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return { ok: false };
  return { ok: true, date: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
}

export function parseDiscipline(raw: string): Discipline | null {
  const v = raw.trim().toLowerCase();
  if (/^(road|road run|road race|jalan raya)$/.test(v)) return "road";
  if (/^(trail|trail run|trail race|ultra trail)$/.test(v)) return "trail";
  return null;
}

/** "5K, 10K; 21K / HM & 50 mi" -> categories. Bare numbers are rejected (unit unknown, no guessing). */
export function parseDistances(raw: string, discipline: Discipline): { ok: true; categories: ImportCategory[] } | { ok: false; bad: string[] } {
  const tokens = raw.split(/[,;/&]|\s+\+\s+/).map(t => t.trim()).filter(Boolean);
  const categories: ImportCategory[] = [], bad: string[] = [], seen = new Set<number>();
  for (const token of tokens) {
    const t = token.toLowerCase().replace(/\s+/g, " ");
    let metres: number | null = null, label = token.trim();
    let m: RegExpMatchArray | null;
    if (/^(hm|half|half marathon|21\.1k|21\.0975 ?km)$/.test(t)) { metres = 21097.5; label = "Half marathon"; }
    else if (/^(fm|full|full marathon|marathon|42\.195 ?km?)$/.test(t)) { metres = 42195; label = "Marathon"; }
    else if ((m = t.match(/^(\d+(?:[.,]\d+)?) ?(k|km)$/))) { metres = Number(m[1].replace(",", ".")) * 1000; label = `${m[1].replace(",", ".")}K`; }
    else if ((m = t.match(/^(\d+(?:[.,]\d+)?) ?(mi|mile|miles)$/))) { metres = Math.round(Number(m[1].replace(",", ".")) * 1609.344 * 100) / 100; label = `${m[1].replace(",", ".")} mi`; }
    else if ((m = t.match(/^(\d+) ?m$/))) { metres = Number(m[1]); label = `${m[1]} m`; }
    if (metres === null || !(metres > 0) || metres > 1_000_000 || label.length > 80) { bad.push(token); continue; }
    if (seen.has(metres)) continue;
    seen.add(metres);
    categories.push({ label, distanceM: metres, discipline });
  }
  if (bad.length || !categories.length) return { ok: false, bad: bad.length ? bad : [raw.trim() || "(empty)"] };
  return { ok: true, categories: categories.sort((a, b) => a.distanceM - b.distanceM) };
}

const cleanText = (v: string) => v.replace(/\s+/g, " ").trim();
export const normalizeRaceName = (name: string) => cleanText(name).toLowerCase();

export function parseCatalogCsv(text: string): ImportResult {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "IMPORT_EMPTY" };
  if (new TextEncoder().encode(text).length > IMPORT_LIMITS.maxBytes) return { ok: false, error: "IMPORT_TOO_LARGE" };
  const table = parseCsv(text);
  if (!table) return { ok: false, error: "IMPORT_BAD_CSV" };
  if (table.length < 2) return { ok: false, error: "IMPORT_EMPTY" };
  if (table.length - 1 > IMPORT_LIMITS.maxRows) return { ok: false, error: "IMPORT_TOO_MANY_ROWS" };

  const header = table[0].map(h => cleanText(h).toLowerCase());
  const index = {} as Record<Column, number>;
  for (const col of Object.keys(HEADER_ALIASES) as Column[]) index[col] = header.findIndex(h => HEADER_ALIASES[col].includes(h));
  const missing = REQUIRED.filter(c => index[c] < 0);
  if (missing.length) return { ok: false, error: "IMPORT_MISSING_COLUMNS", missing };

  const rows: ImportRow[] = [], rejected: ImportRowError[] = [], keys = new Set<string>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2; // 1-based, after the header line
    const get = (c: Column) => (index[c] >= 0 ? cells[index[c]] ?? "" : "");
    const errors: string[] = [], warnings: string[] = [];
    if (cells.some(c => c.length > IMPORT_LIMITS.maxCell)) errors.push("A cell is longer than 2048 characters.");

    const raceName = cleanText(get("race"));
    if (raceName.length < 2 || raceName.length > 160 || !TEXT_OK.test(raceName)) errors.push("Race name must be 2-160 characters without < or >.");

    const start = parseLocalDate(get("start")), end = parseLocalDate(get("end"));
    if (!start.ok) errors.push("Start date is not a valid date (use YYYY-MM-DD or DD/MM/YYYY).");
    if (!end.ok) errors.push("End date is not a valid date (use YYYY-MM-DD or DD/MM/YYYY).");
    const localStartDate = start.ok ? start.date : null, localEndDate = end.ok ? end.date : null;
    if (localEndDate && !localStartDate) errors.push("End date needs a start date.");
    if (localStartDate && localEndDate && localEndDate < localStartDate) errors.push("End date is before the start date.");
    if (start.ok && !localStartDate) warnings.push("No start date: the edition goes to the date review queue.");

    const cityRaw = cleanText(get("city"));
    if (cityRaw && (cityRaw.length > 120 || !TEXT_OK.test(cityRaw))) errors.push("City must be at most 120 characters without < or >.");

    const discipline = parseDiscipline(get("discipline"));
    let categories: ImportCategory[] = [];
    if (!discipline) errors.push("Discipline must be road or trail.");
    else {
      const parsed = parseDistances(get("distances"), discipline);
      if (!parsed.ok) errors.push(`Distances not recognized: ${parsed.bad.join(", ").slice(0, 120)}. Use values like 5K, 21K, HM, 50 mi.`);
      else if (parsed.categories.length > IMPORT_LIMITS.maxCategories) errors.push(`At most ${IMPORT_LIMITS.maxCategories} distances per race.`);
      else categories = parsed.categories;
    }

    let officialSource: OfficialSource | null = null;
    const link = get("link").trim();
    if (!link) warnings.push("No official link: add one before publishing.");
    else {
      const normalized = normalizeOfficialSource(link);
      if (normalized.ok) officialSource = normalized.source;
      else errors.push(normalized.error === "SOURCE_NOT_HTTPS" ? "Official link must use https." : normalized.error === "SOURCE_INSTAGRAM_PATH" ? "Instagram link must be a profile, post or reel." : "Official link is not a valid URL.");
    }

    const sheetStatus = cleanText(get("status")).slice(0, 40) || null;
    if (sheetStatus && !TEXT_OK.test(sheetStatus)) errors.push("Status contains < or >.");
    if (sheetStatus && /postpon|cancel|tunda|batal/i.test(sheetStatus)) warnings.push(`Sheet says "${sheetStatus}": check before publishing.`);
    const foundInRaw = cleanText(get("foundIn"));
    if (foundInRaw && !TEXT_OK.test(foundInRaw)) errors.push("Found in contains < or >.");
    const foundIn = foundInRaw ? foundInRaw.slice(0, IMPORT_LIMITS.maxFoundIn) : null;

    const editionLabel = localStartDate ? localStartDate.slice(0, 4) : "Date to confirm";
    const normalizedName = normalizeRaceName(raceName);
    const key = `${normalizedName}\u0000${editionLabel}`;
    if (!errors.length && keys.has(key)) errors.push("Duplicate of an earlier row (same race and year).");

    if (errors.length) { rejected.push({ line, raceName: raceName || null, errors }); return; }
    keys.add(key);
    rows.push({ line, raceName, normalizedName, editionLabel, localStartDate, localEndDate, city: cityRaw || null, categories, officialSource, sheetStatus, foundIn, warnings });
  });
  return { ok: true, rows, rejected };
}
