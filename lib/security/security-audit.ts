import "server-only";
import { query } from "@/lib/db";
import { logEvent } from "@/lib/observability/logger";
import { currentRequestContext } from "@/lib/observability/request-context";
import { subjectHash } from "./client-key";

/**
 * Security hardening Phase 2: an audit row for each denied (403) or rate-limited (429) sensitive request, so
 * probing leaves a durable, queryable trace and not only platform logs.
 *
 * Stored: kind, scope/permission/route, status, public code, optional actor id, request id and the keyed
 * network digest (n1:<hex>). Never stored: a raw IP, an email, a name or any request body.
 *
 * The writer limits itself per (kind, scope, network/actor) so a flood of denials cannot flood the table: after
 * AUDIT_BURST rows in an hour the rest are counted in logs only. It never throws and never changes the denial.
 */
export type SecurityDenial = Readonly<{
  kind: "rate_limited" | "access_denied" | "challenge_failed";
  status: 403 | 429;
  scope: string;
  code: string;
  actorId?: string | null;
  requestId?: string | null;
  networkDigest?: string | null;
}>;

const AUDIT_BURST = 5;
const AUDIT_WINDOW_SECONDS = 3600;
const SCOPE = /^[a-z][a-z0-9_.:/[\]-]{0,79}$/;
const CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REQUEST_ID = /^[A-Za-z0-9:_-]{8,128}$/;
const DIGEST = /^n1:[0-9a-f]{64}$/;

export type DenialWriter = (row: Readonly<{ action: string; actor: string | null; summary: Record<string, unknown>; requestId: string | null; digest: string | null }>) => Promise<void>;
export type DenialThrottle = (subject: string) => Promise<boolean>;

const databaseWriter: DenialWriter = async (row) => {
  await query(
    "INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary,request_id,ip_hash) VALUES ($1,$2,'security',NULL,$3::jsonb,$4,$5)",
    [row.actor, row.action, JSON.stringify(row.summary), row.requestId, row.digest]);
};

const databaseThrottle: DenialThrottle = async (subject) => {
  const [row] = await query<{ allowed: boolean }>("SELECT allowed FROM uss.consume_rate_limit($1,$2,$3,$4)",
    ["security.denial-audit", subject, AUDIT_BURST, AUDIT_WINDOW_SECONDS]);
  return row?.allowed === true;
};

/** Validates every field to its expected shape; anything else becomes null (or the denial is not recorded). */
export function denialRow(denial: SecurityDenial) {
  if (!["rate_limited", "access_denied", "challenge_failed"].includes(denial.kind) || (denial.status !== 403 && denial.status !== 429)) return null;
  if (!SCOPE.test(denial.scope) || !CODE.test(denial.code)) return null;
  return {
    action: "security." + denial.kind,
    actor: denial.actorId && UUID.test(denial.actorId) ? denial.actorId : null,
    summary: { scope: denial.scope, status: denial.status, code: denial.code },
    requestId: denial.requestId && REQUEST_ID.test(denial.requestId) ? denial.requestId : null,
    digest: denial.networkDigest && DIGEST.test(denial.networkDigest) ? denial.networkDigest : null,
  };
}

export async function recordSecurityDenial(
  denial: SecurityDenial,
  writer: DenialWriter = databaseWriter,
  throttle: DenialThrottle = databaseThrottle,
): Promise<"recorded" | "throttled" | "skipped"> {
  try {
    let input = denial;
    if (input.requestId === undefined || input.networkDigest === undefined) {
      const context = await currentRequestContext();
      input = { ...input, requestId: input.requestId ?? context.requestId, networkDigest: input.networkDigest ?? context.networkDigest };
    }
    const row = denialRow(input);
    if (!row) return "skipped";
    const who = row.actor ?? row.digest ?? "unattributed";
    if (!(await throttle(subjectHash("security-denial-audit", [row.action, input.scope, who].join("|"))))) return "throttled";
    await writer(row);
    return "recorded";
  } catch (error) {
    logEvent("error", "security.denial_audit_unavailable", { kind: denial.kind, scope: denial.scope, cause: error }, denial.requestId ?? null);
    return "skipped";
  }
}
