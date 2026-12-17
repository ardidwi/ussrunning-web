"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import * as service from "./race-service";
import type { ImportPreview } from "./race-service";

// Server actions for the race screens. Every action re-runs the feature switch, session, role and ownership checks
// in the service layer; nothing here trusts the form beyond typed, validated values. Success redirects (PRG).
export type FormState = { code?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> } | null;

function values(f: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (typeof v === "string" && k.length < 40 && !k.startsWith("$")) out[k] = v.slice(0, 600);
  return out;
}
async function form(f: FormData, run: () => Promise<string>): Promise<FormState> {
  const r = await service.attempt(run);
  if (!r.ok) return { code: r.code, fieldErrors: r.fieldErrors, values: values(f) };
  revalidatePath("/dashboard/races");
  redirect(r.data);
}

export async function addRaceAction(_: FormState, f: FormData): Promise<FormState> {
  return form(f, async () => `/dashboard/races/${await service.addOwnRace(f)}?saved=added`);
}
export async function updateRaceAction(_: FormState, f: FormData): Promise<FormState> {
  return form(f, async () => `/dashboard/races/${await service.updateOwnRace(f)}?saved=updated`);
}
export async function withdrawRaceAction(_: FormState, f: FormData): Promise<FormState> {
  return form(f, async () => { await service.withdrawOwnRace(f); return "/dashboard/races?saved=withdrawn"; });
}
export async function proposeRaceAction(_: FormState, f: FormData): Promise<FormState> {
  return form(f, async () => { await service.proposeOwnRace(f); return "/dashboard/races?saved=proposed"; });
}
export async function noInstagramAction(_: FormState, f: FormData): Promise<FormState> {
  const back = f.get("returnTo") === "propose" ? "/dashboard/races/new?mode=propose" : "/dashboard/races/new";
  return form(f, async () => { await service.declareNoInstagram(); return back; });
}

// ---- Race Hub catalog (races.catalog.manage) ----
export type ImportState = { code?: string; fieldErrors?: Record<string, string>; preview?: ImportPreview; done?: { editions: number; categories: number; sources: number; skipped: number } } | null;
const MAX_FILE = 512 * 1024;
async function csvFrom(f: FormData): Promise<string> {
  const file = f.get("file");
  if (file && typeof file === "object" && "text" in file && (file as File).size > 0) {
    if ((file as File).size > MAX_FILE) return "\u0000too-large";
    return (await (file as File).text());
  }
  const text = f.get("csv");
  return typeof text === "string" ? text : "";
}
export async function importPreviewAction(_: ImportState, f: FormData): Promise<ImportState> {
  const csv = await csvFrom(f);
  if (csv === "\u0000too-large") return { code: "RACE_INVALID", fieldErrors: { csv: "The file is larger than 512 KB." } };
  const r = await service.attempt(() => service.previewCatalogImport(csv));
  return r.ok ? { preview: r.data } : { code: r.code, fieldErrors: r.fieldErrors };
}
export async function importCommitAction(_: ImportState, f: FormData): Promise<ImportState> {
  const csv = f.get("csv");
  const r = await service.attempt(() => service.commitCatalogImport(typeof csv === "string" ? csv : ""));
  if (!r.ok) return { code: r.code, fieldErrors: r.fieldErrors };
  revalidatePath("/admin");
  return { done: r.data };
}

async function staffForm(f: FormData, run: () => Promise<void>, back: string): Promise<FormState> {
  const r = await service.attempt(run);
  if (!r.ok) return { code: r.code, fieldErrors: r.fieldErrors };
  revalidatePath("/admin");
  redirect(back);
}
const catalogBack = (f: FormData, saved: string) => {
  const month = f.get("month");
  return `/admin?module=races&view=catalog&saved=${saved}${typeof month === "string" && /^\d{4}-\d{2}$/.test(month) ? `&month=${month}` : ""}`;
};
export async function publishEditionAction(_: FormState, f: FormData): Promise<FormState> {
  return staffForm(f, () => service.publishEdition(f), catalogBack(f, "published"));
}
export async function archiveEditionAction(_: FormState, f: FormData): Promise<FormState> {
  return staffForm(f, () => service.archiveEdition(f), catalogBack(f, "archived"));
}
export async function rejectProposalAction(_: FormState, f: FormData): Promise<FormState> {
  return staffForm(f, () => service.rejectProposal(f), catalogBack(f, "rejected"));
}
export async function acceptProposalAction(_: FormState, f: FormData): Promise<FormState> {
  return staffForm(f, () => service.acceptProposal(f), catalogBack(f, "accepted"));
}
