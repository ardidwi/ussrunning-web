import { getAuth } from "@/lib/auth/server";
import { contextFromHeaders, RESPONSE_REQUEST_ID_HEADER } from "@/lib/observability/request-context";
import { enforceRateLimits } from "@/lib/security/rate-limit";
import { isBrowserAuthPostAllowed } from "@/lib/auth/provider-proxy-policy";

type AuthRouteContext = {
  params: Promise<{ path: string[] }>;
};

/**
 * GET stays a pass-through: provider redirects/callbacks and `get-session` are reads or token-bound links
 * that cannot be enumerated offline (see docs/SYSTEM-AUDIT-2026-12.md, AUDIT-02).
 */
export async function GET(request: Request, context: AuthRouteContext) {
  const handlers = getAuth().handler();
  return handlers.GET(request, context);
}

/**
 * Provider pass-through, narrowed (AUDIT-02). Every application flow (sign-in, sign-up with the /join privacy
 * acknowledgment, password reset, sign-out) runs server-side through lib/auth/flow-service.ts, whose SDK calls
 * go straight to NEON_AUTH_BASE_URL and never through this route. Browser POSTs are therefore denied by default
 * (404, before any rate-limit or provider work) so the provider's full mutation API — sign-up/email,
 * sign-in/email, change-email, change-password, update-user, delete-user, ... — cannot bypass the app's consent
 * recording, validation and per-operation limits. Allowed paths still consume the shared per-client bucket,
 * which fails open (see rate-limit.ts).
 */
export async function POST(request: Request, context: AuthRouteContext) {
  const { clientKey, requestId } = contextFromHeaders(request.headers);
  const { path } = await context.params;
  if (!isBrowserAuthPostAllowed(path)) {
    return Response.json(
      { code: "NOT_FOUND", message: "Not found." },
      { status: 404, headers: { "Cache-Control": "no-store", [RESPONSE_REQUEST_ID_HEADER]: requestId } },
    );
  }
  const decision = await enforceRateLimits([{ scope: "auth.provider.network", client: clientKey }], requestId);
  if (!decision.allowed) {
    return Response.json(
      { code: "TOO_MANY_REQUESTS", message: "Too many requests. Please wait before trying again." },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(decision.retryAfterSeconds), [RESPONSE_REQUEST_ID_HEADER]: requestId } },
    );
  }
  const handlers = getAuth().handler();
  return handlers.POST(request, context);
}
