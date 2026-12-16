import "server-only";
import { cookies, headers } from "next/headers";
import { createNeonAuth } from "@neondatabase/auth/next/server";
import { createAuthServer, NEON_AUTH_COOKIE_PREFIX, resolveNeonAuthLogging } from "@neondatabase/auth/server";

export function isAuthConfigured() {
  return Boolean(
    process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_COOKIE_SECRET
  );
}

type CookieEntry = Readonly<{ name: string; value: string }>;

/**
 * P0a: the SDK's Next adapter reads the immutable request `Cookie` header, so a session created earlier in the
 * same server action (signUp/signIn) was invisible to getSession() and the new member was never provisioned in
 * that request. Next's cookie store reflects cookies set during this request; serialize its Neon Auth cookies
 * exactly as a request header would carry them (values URL-encoded, as Next writes them).
 */
export function serializeAuthCookies(entries: readonly CookieEntry[]): string {
  return entries
    .filter(entry => entry.name.startsWith(NEON_AUTH_COOKIE_PREFIX) && entry.value !== "")
    .map(entry => `${entry.name}=${encodeURIComponent(entry.value)}`)
    .join("; ");
}

/**
 * Origin sent to Neon Auth on server-side calls. A navigation (a GET such as /admin/idle reached by Back, a
 * redirect or a typed URL) carries no Origin and often no Referer, and Neon Auth refuses a POST such as
 * /sign-out with an empty Origin (403, production 2026-12-14). Order: the browser's Origin, a same-host Referer,
 * this request's own host (what the browser used), then APP_BASE_URL. Never empty when any of them is known.
 */
export function requestOrigin(header: (name: string) => string | null, appBaseUrl = process.env.APP_BASE_URL): string {
  const origin = header("origin");
  if (origin && origin !== "null") return origin;
  const host = header("x-forwarded-host") ?? header("host");
  const referer = header("referer");
  if (referer && host) {
    try { const url = new URL(referer); if (url.host === host) return url.origin; } catch { /* not a URL */ }
  }
  if (host) {
    const proto = header("x-forwarded-proto")?.split(",")[0]?.trim() || (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
    return proto + "://" + host;
  }
  try { return appBaseUrl ? new URL(appBaseUrl).origin : ""; } catch { return ""; }
}

async function currentRequestAuthContext() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  return {
    getCookies: () => serializeAuthCookies(cookieStore.getAll()),
    setCookie: (name: string, value: string, options: Parameters<typeof cookieStore.set>[2]) => { cookieStore.set(name, value, options); },
    getHeader: (name: string) => headerStore.get(name) ?? null,
    getOrigin: () => requestOrigin(name => headerStore.get(name)),
    getFramework: () => "nextjs" as const,
  };
}

export function getAuth() {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;

  if (!baseUrl || !secret) {
    throw new Error(
      "Managed Neon Auth is not fully configured. NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET are required."
    );
  }

  const config = { baseUrl, cookies: { secret }, logLevel: "silent" as const };
  // Route handler and middleware stay on the SDK's own Next integration (they receive the real request).
  const neonAuth = createNeonAuth(config);
  // Server methods (signIn, signUp, getSession, signOut, admin, ...) use the request-current cookie store.
  const server = createAuthServer({
    baseUrl,
    context: currentRequestAuthContext,
    cookieSecret: secret,
    log: resolveNeonAuthLogging(config),
  }) as unknown as typeof neonAuth;
  server.handler = neonAuth.handler;
  return server;
}
