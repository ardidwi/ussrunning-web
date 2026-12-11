import { exportOwnData } from "@/lib/data-rights/data-rights-service";
import { dataRightsResult } from "@/lib/data-rights/data-rights-errors";
import { requestIdFrom } from "@/lib/observability/request-context";
import { auditNetworkDigest } from "@/lib/security/client-key";
import { recordSecurityDenial } from "@/lib/security/security-audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401, EMAIL_NOT_VERIFIED: 403, ACCOUNT_SUSPENDED: 403, ACCOUNT_DEACTIVATED: 403,
  ACCOUNT_NOT_PROVISIONED: 403, DATA_RIGHTS_FORBIDDEN: 403, DATA_RIGHTS_RATE_LIMITED: 429, REAUTH_REQUIRED: 401,
};

/** POST only (no link/prefetch-triggered exports) and same-origin only. Body is ignored. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
  const audit = { requestId: requestIdFrom(request.headers), networkDigest: auditNetworkDigest(request.headers) };
  if ((origin && origin !== new URL(request.url).origin) || (site && site !== "same-origin")) {
    await recordSecurityDenial({ kind: "access_denied", status: 403, scope: "route:/api/member/data-export", code: "CROSS_SITE_REQUEST", ...audit });
    return Response.json({ ok: false, code: "DATA_RIGHTS_FORBIDDEN" }, { status: 403, headers });
  }
  // Correlation only (request id + keyed network digest): stored on the audit row, never in the export.
  const result = await dataRightsResult(() => exportOwnData(audit));
  if (!result.ok) {
    const status = STATUS[result.code] ?? 503;
    if (status === 403 || status === 429) {
      await recordSecurityDenial({ kind: status === 429 ? "rate_limited" : "access_denied", status, scope: "route:/api/member/data-export", code: result.code, ...audit });
    }
    return Response.json(result, { status: STATUS[result.code] ?? 503, headers: {
      ...headers, ...(result.code === "DATA_RIGHTS_RATE_LIMITED" ? { "Retry-After": "3600" } : {}) } });
  }
  return new Response(JSON.stringify(result.data.data, null, 2), { headers: {
    ...headers, "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="${result.data.filename}"`,
  } });
}
