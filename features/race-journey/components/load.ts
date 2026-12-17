import "server-only";
import { notFound, redirect } from "next/navigation";
import { attempt, type RaceResult } from "@/lib/races/race-service";

/** Page loader: a switched-off or foreign record is a plain 404 (no hint that it exists); session problems go to sign-in. */
export async function loadOrNotFound<T>(fn: () => Promise<T>, returnTo: string): Promise<{ ok: true; data: T } | { ok: false; code: string }> {
  const r: RaceResult<T> = await attempt(fn);
  if (r.ok) return r;
  if (r.code === "RACE_OFF" || r.code === "RACE_NOT_FOUND" || r.code === "RACE_FORBIDDEN" || r.code === "INSUFFICIENT_PERMISSION") notFound();
  if (r.code === "UNAUTHENTICATED" || r.code === "SESSION_IDLE") redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  return { ok: false, code: r.code };
}
