import { query } from "@/lib/db";

/** Report-only until this instant (30 days after the job shipped, 2026-12-11). From then on the job deletes. */
export const RETENTION_DELETES_FROM = "2027-01-10T19:30:00.000Z";

export type RetentionReport = { dryRun: boolean; cutoff: string; jobRunId: string; assignments: number; auditRows: number };

/** Job run ids are recorded in the summary audit row; the routine accepts [A-Za-z0-9_.:-]{1,100}. */
export function retentionJobRunId(deploymentId: string | undefined, requestId: string, now = new Date()): string {
  const clean = (value: string) => value.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40);
  return [clean(deploymentId || "local"), now.toISOString().slice(0, 10), clean(requestId) || "run"].join(":");
}

export function retentionIsReportOnly(now = Date.now()): boolean {
  return now < Date.parse(RETENTION_DELETES_FROM);
}

/** One call = one summary audit row (reported or purged) written by uss.purge_event_crew_history. */
export async function runEventCrewRetention(jobRunId: string, now = Date.now()): Promise<RetentionReport> {
  const [row] = await query<{ r: RetentionReport }>("SELECT uss.purge_event_crew_history($1,$2) AS r", [retentionIsReportOnly(now), jobRunId]);
  return row.r;
}
