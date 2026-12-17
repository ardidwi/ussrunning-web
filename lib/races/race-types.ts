export type Discipline = "road" | "trail";
export type EntryState = "planning" | "registered" | "withdrawn";
export type TargetKind = "duration" | "finish_only";

export interface SourceView {
  kind: "website" | "instagram";
  url: string;
  reviewState: "unreviewed" | "verified" | "rejected" | "stale";
}

export interface EntryView {
  id: string;
  state: EntryState;
  targetKind: TargetKind;
  targetSeconds: number | null;
  supportInterest: boolean;
  version: number;
  editionId: string;
  raceName: string;
  editionLabel: string;
  startDate: string | null;
  endDate: string | null;
  city: string | null;
  editionStatus: string;
  timezone: string;
  categoryId: string;
  categoryLabel: string;
  discipline: Discipline;
  distanceM: string;
  sources: SourceView[];
}

export interface OwnProposal {
  id: string;
  raceName: string;
  startDate: string | null;
  city: string | null;
  categoryLabel: string;
  state: "pending" | "rejected";
  reviewReason: string | null;
  createdAt: string;
}

export interface CatalogCategory {
  id: string;
  label: string;
  discipline: Discipline;
  distanceM: string;
}

export interface CatalogEdition {
  editionId: string;
  raceName: string;
  editionLabel: string;
  startDate: string | null;
  endDate: string | null;
  city: string | null;
  timezone: string;
  sources: SourceView[];
  categories: CatalogCategory[];
}

export const CATALOG_STATUSES = ["published", "draft", "postponed", "cancelled", "archived"] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];
export type CatalogFilters = {
  q: string;
  discipline: Discipline | null;
  status: CatalogStatus | "all";
  from: string | null;
  to: string | null;
  sort: "date-asc" | "date-desc";
};

export interface StaffCatalogEdition extends CatalogEdition {
  status: CatalogStatus;
  activeMembers: number | null;
}

export interface HubMonth {
  code: string;
  monthStart?: string;
  asOf?: string;
  editions?: number;
  uniqueRunners?: number;
  entries?: number;
  registered?: number;
  uniqueRegistered?: number;
  planning?: number;
  supportEntries?: number;
  uniqueSupport?: number;
  pendingProposals?: number;
  datesToReview?: number;
}

export interface HubEdition {
  editionId: string;
  raceName: string;
  editionLabel: string;
  startDate: string;
  endDate: string | null;
  city: string | null;
  runners: number;
  entries: number;
  registered: number;
  planning: number;
  supportRunners: number;
  categories: { label: string; discipline: Discipline; entries: number }[] | null;
  sources: SourceView[];
}

export interface PendingProposal {
  id: string;
  version: number;
  raceName: string;
  startDate: string | null;
  city: string | null;
  categoryLabel: string;
  discipline: Discipline;
  distanceM: string;
  sources: SourceView[];
  createdAt: string;
}

export interface DraftEdition {
  editionId: string;
  version: number;
  status: string;
  raceName: string;
  editionLabel: string;
  startDate: string | null;
  endDate: string | null;
  city: string | null;
  categories: { label: string; discipline: Discipline; distanceM: string }[];
  sources: SourceView[];
  imported: { foundIn: string | null; sheetStatus: string | null; line: number | null } | null;
  createdAt: string;
}

export interface CohortRunner {
  entryId: string;
  name: string | null;
  memberId: string | null;
  instagram: string | null;
  categoryLabel: string;
  state: EntryState;
  targetKind: TargetKind;
  targetSeconds: number | null;
  distanceM: string;
  supportInterest: boolean;
}

export interface CohortView {
  authorized: boolean;
  edition: (Omit<CatalogEdition, "categories" | "timezone"> & { status: string }) | null;
  totals: { entries: number; runners: number; registered: number; planning: number; supportRunners: number };
  categories: { label: string; discipline: Discipline; distanceM: string; entries: number }[];
  runners: CohortRunner[];
}

/** One validated CSV row as sent to the import statement (names match the SQL record definition). */
export interface ImportRowInput {
  line: number;
  race: string;
  name: string;
  label: string;
  start_date: string | null;
  end_date: string | null;
  city: string | null;
  categories: { label: string; discipline: Discipline; distance_m: number }[];
  source_kind: "website" | "instagram" | null;
  source_original: string | null;
  source_normalized: string | null;
  found_in: string | null;
  sheet_status: string | null;
}
