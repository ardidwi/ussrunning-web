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

async function currentRequestAuthContext() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  return {
    getCookies: () => serializeAuthCookies(cookieStore.getAll()),
    setCookie: (name: string, value: string, options: Parameters<typeof cookieStore.set>[2]) => { cookieStore.set(name, value, options); },
    getHeader: (name: string) => headerStore.get(name) ?? null,
    getOrigin: () => headerStore.get("origin") || headerStore.get("referer")?.split("/").slice(0, 3).join("/") || "",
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
