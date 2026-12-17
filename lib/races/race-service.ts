import "server-only";
import { AccountError } from "@/lib/auth/errors";
import { AuthorizationError } from "@/lib/authz/errors";
import { parseCatalogCsv, IMPORT_LIMITS, type ImportRow, type ImportRowError } from "@/features/race-journey/domain/catalog-import";
import { normalizeOfficialSource } from "@/features/race-journey/domain/official-source";
import { requireRaceAccess, type RaceAccess } from "./race-access";
import { RaceError, type RaceCode } from "./race-errors";
import { parseDuration, publishBlocker, PUBLISH_HELP } from "./race-format";
import * as repo from "./race-repository";
import { CATALOG_STATUSES } from "./race-types";
import type { CatalogEdition, CatalogFilters, EntryView, HubEdition, HubMonth, OwnProposal, PendingProposal, DraftEdition, CohortView, ImportRowInput } from "./race-types";
import type { PopularEdition } from "./popular-sql";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_TEXT = /^[^<>\u0000-\u001f\u007f]*$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const str = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v.trim() : ""; };

/** Maps any failure to a stable code; unknown errors never leak their message. */
export function raceCode(e: unknown): string {
  if (e instanceof RaceError || e instanceof AccountError || e instanceof AuthorizationError) return e.code;
  return "RACE_UNAVAILABLE";
}
export type RaceResult<T> = { ok: true; data: T } | { ok: false; code: string; fieldErrors?: Record<string, string> };
export async function attempt<T>(fn: () => Promise<T>): Promise<RaceResult<T>> {
  try { return { ok: true, data: await fn() }; }
  catch (e) { return { ok: false, code: raceCode(e), ...(e instanceof RaceError && e.fieldErrors ? { fieldErrors: e.fieldErrors } : {}) }; }
}
const fail = (code: RaceCode, fieldErrors?: Record<string, string>): never => { throw new RaceError(code, fieldErrors); };

// ---------------- Member (race_journey) ----------------
export interface MyRaces {
  preview: boolean;
  today: string;
  upcoming: EntryView[];
  history: EntryView[];
  proposals: OwnProposal[];
  instagram: { handle: string | null; noAccount: boolean };
  popular: PopularEdition[];
}
export async function loadMyRaces(): Promise<MyRaces> {
  const access = await requireRaceAccess("race_journey");
  const [r, popular] = await Promise.all([repo.readOwnRaces(access.auth.account.id), repo.readPopular(6)]);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  const active = r.entries.filter((e) => e.state !== "withdrawn");
  const upcoming = active.filter((e) => !e.startDate || e.startDate >= r.today);
  const history = r.entries.filter((e) => !upcoming.includes(e)).sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""));
  return { preview: access.preview, today: r.today, upcoming, history, proposals: r.proposals, instagram: r.instagram, popular };
}

export interface AddRaceView {
  preview: boolean;
  q: string;
  discipline: "road" | "trail" | null;
  results: CatalogEdition[];
  popular: PopularEdition[];
  selected: CatalogEdition | null;
  instagramReady: boolean;
}
export async function loadAddRace(input: { q?: string; discipline?: string; edition?: string }): Promise<AddRaceView> {
  const access = await requireRaceAccess("race_journey");
  const actor = access.auth.account.id;
  const q = (input.q ?? "").trim().slice(0, 80);
  const discipline = input.discipline === "road" || input.discipline === "trail" ? input.discipline : null;
  const editionId = isUuid(input.edition) ? input.edition : null;
  const [search, popular, selected, mine] = await Promise.all([
    repo.searchCatalog(actor, SAFE_TEXT.test(q) ? q : "", discipline, 25),
    repo.readPopular(8, discipline),
    editionId ? repo.readCatalogEdition(actor, editionId) : Promise.resolve(null),
    repo.readOwnRaces(actor),
  ]);
  if (!search.authorized) fail("RACE_FORBIDDEN");
  return { preview: access.preview, q, discipline, results: search.items, popular, selected: selected?.edition ?? null, instagramReady: Boolean(mine.instagram.handle || mine.instagram.noAccount) };
}

export async function loadOwnEntry(entryId: string): Promise<{ preview: boolean; today: string; entry: EntryView }> {
  const access = await requireRaceAccess("race_journey");
  if (!isUuid(entryId)) fail("RACE_NOT_FOUND");
  const r = await repo.readOwnEntry(access.auth.account.id, entryId);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.entry) fail("RACE_NOT_FOUND");
  return { preview: access.preview, today: r.today, entry: r.entry! };
}

/** Shared target/status validation for add, edit and proposals (spec section 3). */
function entryFields(f: FormData) {
  const errors: Record<string, string> = {};
  const state = str(f, "state");
  if (state !== "planning" && state !== "registered") errors.state = "Choose Planning or Registered.";
  const targetKind = str(f, "targetKind");
  let targetSeconds: number | null = null;
  if (targetKind === "duration") {
    targetSeconds = parseDuration(str(f, "h"), str(f, "m"), str(f, "s"));
    if (targetSeconds === null) errors.target = "Enter a finish time as hours, minutes (0–59) and seconds (0–59).";
  } else if (targetKind !== "finish_only") errors.target = "Choose a finish time or 'Just finish'.";
  return { errors, state, targetKind, targetSeconds, supportInterest: f.get("supportInterest") === "on" };
}

async function requireInstagramChoice(access: RaceAccess) {
  const r = await repo.readOwnRaces(access.auth.account.id);
  if (!r.instagram.handle && !r.instagram.noAccount) fail("RACE_PROFILE_REQUIRED");
}

export async function addOwnRace(f: FormData): Promise<string> {
  const access = await requireRaceAccess("race_journey");
  const categoryId = str(f, "categoryId");
  const v = entryFields(f);
  if (!isUuid(categoryId)) v.errors.categoryId = "Choose a category.";
  if (Object.keys(v.errors).length) fail("RACE_INVALID", v.errors);
  await requireInstagramChoice(access);
  try {
    const r = await repo.insertOwnEntry(access.auth.account.id, { categoryId, state: v.state, targetKind: v.targetKind, targetSeconds: v.targetSeconds, supportInterest: v.supportInterest });
    if (!r.authorized) fail("RACE_FORBIDDEN");
    if (!r.found) fail("RACE_NOT_FOUND");
    if (!r.id) fail("RACE_DUPLICATE_ENTRY");
    return r.id!;
  } catch (e) {
    if (repo.isUniqueViolation(e)) fail("RACE_DUPLICATE_ENTRY");
    throw e;
  }
}

export async function updateOwnRace(f: FormData): Promise<string> {
  const access = await requireRaceAccess("race_journey");
  const id = str(f, "entryId"), version = Number(str(f, "version"));
  const v = entryFields(f);
  if (!isUuid(id) || !Number.isInteger(version) || version < 1) fail("RACE_NOT_FOUND");
  if (Object.keys(v.errors).length) fail("RACE_INVALID", v.errors);
  const r = await repo.updateOwnEntry(access.auth.account.id, { id, version, state: v.state, targetKind: v.targetKind, targetSeconds: v.targetSeconds, supportInterest: v.supportInterest });
  if (!r.found) fail("RACE_NOT_FOUND");
  if (r.version === null) fail(r.withdrawn ? "RACE_INVALID" : "RACE_CONFLICT");
  return id;
}

export async function withdrawOwnRace(f: FormData): Promise<void> {
  const access = await requireRaceAccess("race_journey");
  const id = str(f, "entryId"), version = Number(str(f, "version"));
  if (!isUuid(id) || !Number.isInteger(version)) fail("RACE_NOT_FOUND");
  if (f.get("confirm") !== "yes") fail("RACE_INVALID", { confirm: "Tick the box to confirm." });
  const r = await repo.withdrawOwnEntry(access.auth.account.id, id, version);
  if (!r.found) fail("RACE_NOT_FOUND");
  if (r.version === null) fail("RACE_CONFLICT");
}

export async function declareNoInstagram(): Promise<void> {
  const access = await requireRaceAccess("race_journey");
  const r = await repo.insertNoInstagram(access.auth.account.id);
  if (!r.authorized) fail("RACE_FORBIDDEN");
}

const DISTANCE = /^\d{1,7}(\.\d{1,2})?$/;
export async function proposeOwnRace(f: FormData): Promise<void> {
  const access = await requireRaceAccess("race_journey");
  const v = entryFields(f);
  const errors = v.errors;
  const raceName = str(f, "raceName"), city = str(f, "city"), categoryLabel = str(f, "categoryLabel");
  const startDate = str(f, "startDate"), discipline = str(f, "discipline"), km = str(f, "distanceKm");
  if (raceName.length < 2 || raceName.length > 160 || !SAFE_TEXT.test(raceName)) errors.raceName = "Enter the race name (2–160 characters).";
  if (city.length > 120 || !SAFE_TEXT.test(city)) errors.city = "City is too long.";
  if (categoryLabel.length < 1 || categoryLabel.length > 80 || !SAFE_TEXT.test(categoryLabel)) errors.categoryLabel = "Enter the category, for example 10K.";
  if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) errors.startDate = "Use a valid date.";
  if (discipline !== "road" && discipline !== "trail") errors.discipline = "Choose Road or Trail.";
  const metres = DISTANCE.test(km) ? Math.round(Number(km) * 100000) / 100 : NaN;
  if (!(metres > 0 && metres <= 1_000_000)) errors.distanceKm = "Enter the distance in kilometres, for example 21.0975.";
  const sources: { kind: string; original: string; normalized: string }[] = [];
  for (const key of ["website", "instagram"] as const) {
    const raw = str(f, key);
    if (!raw) continue;
    const n = normalizeOfficialSource(raw);
    if (!n.ok) errors[key] = key === "instagram" ? "Use the race's Instagram profile or post link (https://www.instagram.com/…)." : "Use the race's official https:// website link.";
    else if (key === "instagram" && n.source.kind !== "instagram") errors[key] = "This isn't an Instagram link. Put it under Website instead.";
    else if (key === "website" && n.source.kind !== "website") errors[key] = "This is an Instagram link. Put it under Instagram instead.";
    else sources.push({ kind: n.source.kind, original: n.source.originalUrl, normalized: n.source.normalizedUrl });
  }
  if (!sources.length && !errors.website && !errors.instagram) errors.website = "Add the official website or the race's Instagram (at least one).";
  if (Object.keys(errors).length) fail("RACE_INVALID", errors);
  await requireInstagramChoice(access);
  const r = await repo.insertProposal(access.auth.account.id, {
    raceName, startDate: startDate || null, city: city || null, categoryLabel, discipline, distanceM: metres.toFixed(2),
    entryState: v.state, targetKind: v.targetKind, targetSeconds: v.targetSeconds, supportInterest: v.supportInterest, sources,
  });
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.id) fail(r.limited ? "RACE_LIMIT" : "RACE_UNAVAILABLE");
}

// ---------------- Staff (race_hub) ----------------
export interface HubView {
  preview: boolean;
  canManage: boolean;
  month: string;
  discipline: "road" | "trail" | null;
  state: "planning" | "registered" | null;
  today: string;
  page: number;
  pages: number;
  hasMonthActivity: boolean;
  summary: HubMonth;
  editions: HubEdition[];
  queue: { proposals: PendingProposal[]; drafts: DraftEdition[]; datesToReview: DraftEdition[] };
}
export function monthParam(value: string | undefined, today: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 2000 && +m[1] <= 2100) return `${m[1]}-${m[2]}-01`;
  return `${today.slice(0, 7)}-01`;
}
const HUB_PAGE_SIZE = 20;
const pageParam = (value?: string) => value && /^[1-9]\d{0,7}$/.test(value) ? Number(value) : 1;

export async function loadHub(input: { month?: string; discipline?: string; state?: string; page?: string }): Promise<HubView> {
  const access = await requireRaceAccess("race_hub");
  const actor = access.auth.account.id;
  const today = await repo.readToday();
  const month = monthParam(input.month, today);
  const discipline = input.discipline === "road" || input.discipline === "trail" ? input.discipline : null;
  const state = input.state === "planning" || input.state === "registered" ? input.state : null;
  const [summary, editions, queue] = await Promise.all([
    repo.readHubMonth(actor, month, discipline, state),
    repo.readHubEditions(actor, month, discipline, state, pageParam(input.page), HUB_PAGE_SIZE),
    repo.readReviewQueue(actor),
  ]);
  if (summary.code !== "OK" || !editions.authorized || !queue.authorized) fail(summary.code === "RACE_HUB_INVALID" ? "RACE_INVALID" : "RACE_FORBIDDEN");
  if ([summary.editions, summary.uniqueRunners, summary.entries, summary.registered, summary.planning, summary.uniqueRegistered]
    .some((count) => !Number.isSafeInteger(count))) fail("RACE_UNAVAILABLE");
  const unfiltered = !summary.editions && (discipline || state) ? await repo.readHubMonth(actor, month, null, null) : summary;
  if (unfiltered.code !== "OK" || !Number.isSafeInteger(unfiltered.editions)) fail("RACE_UNAVAILABLE");

  return {
    preview: access.preview, canManage: access.canManageCatalog, month, discipline, state, today, summary, queue,
    editions: editions.items, page: editions.page, pages: editions.pages, hasMonthActivity: Boolean(unfiltered.editions),
  };
}

function catalogDate(value?: string): string | null {
  if (!value) return null;
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return fail("RACE_INVALID");
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) return fail("RACE_INVALID");
  return value;
}

export async function loadStaffCatalog(input: Record<string, string | undefined>) {
  const access = await requireRaceAccess("race_hub");
  const q = (input.q ?? "").trim().slice(0, 80);
  const status = input.publication === "all" ? "all" : CATALOG_STATUSES.find((value) => value === input.publication) ?? "published";
  const filters: CatalogFilters = {
    q: SAFE_TEXT.test(q) ? q : "",
    discipline: input.discipline === "road" || input.discipline === "trail" ? input.discipline : null,
    status,
    from: catalogDate(input.from),
    to: catalogDate(input.to),
    sort: input.sort === "date-desc" ? "date-desc" : "date-asc",
  };
  if (filters.from && filters.to && filters.from > filters.to) fail("RACE_INVALID");
  const result = await repo.readStaffCatalog(access.auth.account.id, filters, pageParam(input.page), HUB_PAGE_SIZE);
  if (!result.authorized) fail("RACE_FORBIDDEN");
  return { ...result, filters, preview: access.preview };
}

export async function loadStaffCatalogEdition(editionId: string) {
  const access = await requireRaceAccess("race_hub");
  if (!isUuid(editionId)) return fail("RACE_NOT_FOUND");
  const result = await repo.readStaffCatalogEdition(access.auth.account.id, editionId);
  if (!result.authorized) return fail("RACE_FORBIDDEN");
  if (!result.edition) return fail("RACE_NOT_FOUND");
  return { edition: result.edition, preview: access.preview };
}

export async function loadCohort(editionId: string): Promise<CohortView & { preview: boolean }> {
  const access = await requireRaceAccess("race_hub");
  if (!isUuid(editionId)) fail("RACE_NOT_FOUND");
  const r = await repo.readCohort(access.auth.account.id, editionId);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.edition) fail("RACE_NOT_FOUND");
  return { ...r, preview: access.preview };
}

export async function loadReviewQueue() {
  const access = await requireRaceAccess("race_hub");
  const q = await repo.readReviewQueue(access.auth.account.id);
  if (!q.authorized) fail("RACE_FORBIDDEN");
  return { preview: access.preview, canManage: access.canManageCatalog, ...q };
}

async function requireCatalogManager(): Promise<RaceAccess> {
  const access = await requireRaceAccess("race_hub");
  if (!access.canManageCatalog) fail("RACE_FORBIDDEN");
  return access;
}

export interface ImportPreviewRow extends ImportRow {
  outcome: "new_race" | "new_edition" | "already_in_catalog";
}
export interface ImportPreview {
  csv: string;
  rows: ImportPreviewRow[];
  rejected: ImportRowError[];
  importable: number;
}
/** Parse and compare with the catalog; writes nothing. */
export async function previewCatalogImport(csv: string): Promise<ImportPreview> {
  const access = await requireCatalogManager();
  if (csv.length > IMPORT_LIMITS.maxBytes) fail("RACE_INVALID", { csv: "The file is larger than 512 KB." });
  const parsed = parseCatalogCsv(csv);
  if (!parsed.ok) fail("RACE_INVALID", { csv: importErrorMessage(parsed.error) });
  const ok = parsed as Extract<typeof parsed, { ok: true }>;
  const keys = ok.rows.map((r) => ({ name: r.normalizedName, label: r.editionLabel.trim().toLowerCase() }));
  const existing = await repo.readExistingEditions(access.auth.account.id, keys);
  if (!existing.authorized) fail("RACE_FORBIDDEN");
  const taken = new Set(existing.existing.map((e) => `${e.name}\u0000${e.label}`)), series = new Set(existing.series);
  const rows = ok.rows.map((r): ImportPreviewRow => ({
    ...r,
    outcome: taken.has(`${r.normalizedName}\u0000${r.editionLabel.trim().toLowerCase()}`) ? "already_in_catalog" : series.has(r.normalizedName) ? "new_edition" : "new_race",
  }));
  return { csv, rows, rejected: ok.rejected, importable: rows.filter((r) => r.outcome !== "already_in_catalog").length };
}

function importErrorMessage(code: string): string {
  return ({
    IMPORT_EMPTY: "The file is empty.",
    IMPORT_TOO_LARGE: "The file is larger than 512 KB.",
    IMPORT_TOO_MANY_ROWS: `The file has more than ${IMPORT_LIMITS.maxRows} rows. Split it and import in parts.`,
    IMPORT_BAD_CSV: "This doesn't look like a valid CSV file (check for an unclosed quote).",
    IMPORT_MISSING_COLUMNS: "Required columns are missing: Race, Start date, Discipline, Distances and Official link.",
  } as Record<string, string>)[code] ?? "The file couldn't be read.";
}

/** Re-parses the same CSV on the server (never trusts a client-side parse) and imports every valid row as a draft. */
export async function commitCatalogImport(csv: string): Promise<{ editions: number; categories: number; sources: number; skipped: number }> {
  const access = await requireCatalogManager();
  const preview = await previewCatalogImport(csv);
  const rows: ImportRowInput[] = preview.rows.filter((r) => r.outcome !== "already_in_catalog").map((r) => ({
    line: r.line, race: r.raceName, name: r.normalizedName, label: r.editionLabel, start_date: r.localStartDate, end_date: r.localEndDate,
    city: r.city, categories: r.categories.map((c) => ({ label: c.label, discipline: c.discipline, distance_m: c.distanceM })),
    source_kind: r.officialSource?.kind ?? null, source_original: r.officialSource?.originalUrl ?? null, source_normalized: r.officialSource?.normalizedUrl ?? null,
    found_in: r.foundIn, sheet_status: r.sheetStatus,
  }));
  if (!rows.length) fail("RACE_INVALID", { csv: "There are no new rows to import." });
  const r = await repo.insertCatalogImport(access.auth.account.id, rows);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  return { editions: r.editions, categories: r.categories, sources: r.sources, skipped: r.skipped };
}

export async function publishEdition(f: FormData): Promise<void> {
  const access = await requireCatalogManager();
  const id = str(f, "editionId"), version = Number(str(f, "version"));
  if (!isUuid(id) || !Number.isInteger(version)) fail("RACE_NOT_FOUND");
  const r = await repo.publishDraftEdition(access.auth.account.id, id, version);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.found) fail("RACE_NOT_FOUND");
  const blocked = publishBlocker({ startDate: r.hasDate, categories: r.hasCategory, officialLink: r.hasSource });
  if (blocked) fail("RACE_INVALID", { publish: `${blocked}. ${PUBLISH_HELP}` });
  if (r.version === null) fail("RACE_CONFLICT");
}

export async function archiveEdition(f: FormData): Promise<void> {
  const access = await requireCatalogManager();
  const id = str(f, "editionId"), version = Number(str(f, "version"));
  if (!isUuid(id) || !Number.isInteger(version)) fail("RACE_NOT_FOUND");
  const r = await repo.archiveDraftEdition(access.auth.account.id, id, version);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.found) fail("RACE_NOT_FOUND");
  if (r.version === null) fail("RACE_CONFLICT");
}

export async function rejectProposal(f: FormData): Promise<void> {
  const access = await requireCatalogManager();
  const id = str(f, "proposalId"), version = Number(str(f, "version")), reason = str(f, "reason");
  if (!isUuid(id) || !Number.isInteger(version)) fail("RACE_NOT_FOUND");
  if (reason.length < 3 || reason.length > 500 || /[<>]/.test(reason)) fail("RACE_INVALID", { reason: "Give a short reason (3–500 characters)." });
  const r = await repo.rejectPendingProposal(access.auth.account.id, id, version, reason);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.found) fail("RACE_NOT_FOUND");
  if (r.version === null) fail("RACE_CONFLICT");
}

export async function acceptProposal(f: FormData): Promise<void> {
  const access = await requireCatalogManager();
  const id = str(f, "proposalId"), version = Number(str(f, "version")), editionLabel = str(f, "editionLabel");
  if (!isUuid(id) || !Number.isInteger(version)) fail("RACE_NOT_FOUND");
  if (editionLabel.length < 1 || editionLabel.length > 80 || !SAFE_TEXT.test(editionLabel)) fail("RACE_INVALID", { editionLabel: "Enter the edition, for example 2027 (up to 80 characters)." });
  const r = await repo.acceptPendingProposal(access.auth.account.id, id, version, editionLabel);
  if (!r.authorized) fail("RACE_FORBIDDEN");
  if (!r.found) fail("RACE_NOT_FOUND");
  if (r.blocked === "edition_closed") fail("RACE_INVALID", { editionLabel: "That edition is cancelled or archived. Use a different edition label." });
  if (r.blocked === "category_archived") fail("RACE_INVALID", { editionLabel: "This category is archived for that edition. Check the catalog before accepting." });
  if (!r.hasSource) fail("RACE_INVALID", { accept: "Needs official link. Ask the member for the race website or Instagram, or reject with a reason." });
  if (r.version === null) fail("RACE_CONFLICT");
}
