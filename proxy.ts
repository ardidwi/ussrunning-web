import { NextResponse, type NextRequest } from "next/server";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neondatabase/auth/server";
import { malformedRequest } from "@/lib/security/malformed-request";

/** Kept in sync with lib/observability/request-context.ts (the proxy stays dependency-light). */
const REQUEST_ID_HEADER = "x-uss-request-id";
/** Kept in sync with lib/auth/signed-in.ts: the requested path, so a private shell can send an ended session to sign-in and back. */
const REQUEST_PATH_HEADER = "x-uss-path";
const RESPONSE_REQUEST_ID_HEADER = "x-request-id";
const PROTECTED = /^\/(?:dashboard|admin)(?:\/|$)/;
const IDLE_LOGIN = "/login?reason=idle&returnTo=%2Fadmin";
function withRequestId(response: NextResponse, requestId: string) {
  response.headers.set(RESPONSE_REQUEST_ID_HEADER, requestId);
  return response;
}

/**
 * 1. Request correlation (D5.3): every matched request gets a fresh server-generated id on the
 *    request (REQUEST_ID_HEADER, overwriting any client value) and the response (x-request-id).
 *    Public static pages are deliberately not matched so they stay CDN-cacheable without a proxy hop;
 *    their server actions fall back to the platform request id (request-context.ts).
 * 2. UX routing only — never authorization. Visitors with no auth session cookie at all have not
 *    signed in, so they are sent to the sign-in page instead of a member/admin shell that would tell
 *    them their "session expired" and offer "Sign out". Requests that carry a cookie continue
 *    unchanged: the server-side guards (requireAuthenticatedUser / requirePermission) remain the
 *    authority and correctly report a genuinely expired session.
 */
export function proxy(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const malformed = malformedRequest(request);
  if (malformed) {
    return NextResponse.json(
      { code: malformed === 404 ? "NOT_FOUND" : malformed === 403 ? "FORBIDDEN" : "BAD_REQUEST" },
      { status: malformed, headers: { "Cache-Control": "no-store", [RESPONSE_REQUEST_ID_HEADER]: requestId } },
    );
  }
  const { pathname, search } = request.nextUrl;
  if (PROTECTED.test(pathname) && !request.cookies.has(NEON_AUTH_SESSION_COOKIE_NAME)) {
    // /admin/idle only ends an idle admin session. Without a cookie it was already ended (two tabs, or the idle
    // watcher racing a navigation): show the idle sign-in, never a sign-in that returns to the sign-out route.
    if (pathname === "/admin/idle") return withRequestId(NextResponse.redirect(new URL(IDLE_LOGIN, request.url)), requestId);
    const login = new URL("/login", request.url);
    login.searchParams.set("returnTo", `${pathname}${search}`);
    const redirect = NextResponse.redirect(login);
    redirect.headers.set(RESPONSE_REQUEST_ID_HEADER, requestId);
    return redirect;
  }
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  headers.set(REQUEST_PATH_HEADER, `${pathname}${search}`);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(RESPONSE_REQUEST_ID_HEADER, requestId);
  return response;
}

export const config = {
  matcher: [
    "/dashboard", "/dashboard/:path*", "/admin", "/admin/:path*",
    "/api/:path*", "/login", "/join",
  ],
};
