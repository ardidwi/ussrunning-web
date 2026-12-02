import { getAuth } from "@/lib/auth/server";
import { contextFromHeaders, RESPONSE_REQUEST_ID_HEADER } from "@/lib/observability/request-context";
import { enforceRateLimits } from "@/lib/security/rate-limit";

type AuthRouteContext = {
  params: Promise<{ path: string[] }>;
};

export async function GET(request: Request, context: AuthRouteContext) {
  const handlers = getAuth().handler();
  return handlers.GET(request, context);
}

/**
 * Provider pass-through. The application's own forms use the server-side auth flow (which has its
 * own per-operation limits), but this route still reaches credential endpoints directly, so every
 * POST consumes the shared per-client provider bucket. The policy fails open (see rate-limit.ts):
 * the provider applies its own limits and this route must survive a database incident.
 */
export async function POST(request: Request, context: AuthRouteContext) {
  const { clientKey, requestId } = contextFromHeaders(request.headers);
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
