import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NEON_AUTH_SESSION_COOKIE_NAME, NEON_AUTH_SESSION_DATA_COOKIE_NAME } from "@neondatabase/auth/server";
import { requireAnyPermission } from "@/lib/authz/guards";
import { AuthorizationError } from "@/lib/authz/errors";
import { CMS_ACCESS } from "@/features/permissions/model";
import { getAuth, isAuthConfigured } from "@/lib/auth/server";
import { logEvent } from "@/lib/observability/logger";
import { sessionPresence } from "@/lib/auth/signed-in";

export const dynamic = "force-dynamic";
const IDLE_LOGIN = "/login?reason=idle&returnTo=%2Fadmin";

/**
 * 037: idle admin sign-out. Signs out ONLY when the server itself finds the CMS session idle (2 hours
 * without CMS activity), so a link to this route can never sign anyone out early; otherwise back to /admin.
 * If the provider sign-out fails, the session cookies are still cleared here, so this browser always lands on
 * the sign-in form (/login keeps the form for reason=idle as well).
 */
export async function GET() {
  let idle = false;
  try {
    await requireAnyPermission(CMS_ACCESS);
  } catch (error) {
    idle = error instanceof AuthorizationError && error.code === "SESSION_IDLE";
  }
  if (!idle) {
    // Two requests can reach this route together (the idle watcher and the router's own refetch); the later one
    // finds the session already ended. It still belongs on the idle sign-in, not on a "session expired" bounce.
    const presence = await sessionPresence();
    redirect(presence === "none" || presence === "expired" ? IDLE_LOGIN : "/admin");
  }
  let signedOut = false;
  if (isAuthConfigured()) {
    try {
      const result = await getAuth().signOut();
      signedOut = !result?.error;
      if (!signedOut) logEvent("warn", "auth.failure", { operation: "admin_idle_sign_out", code: "PROVIDER_REFUSED", status: result?.error?.status ?? null });
    } catch (error) {
      logEvent("error", "auth.failure", { operation: "admin_idle_sign_out", code: "AUTH_UNAVAILABLE", cause: error });
    }
  }
  if (!signedOut) {
    const jar = await cookies();
    for (const name of [NEON_AUTH_SESSION_COOKIE_NAME, NEON_AUTH_SESSION_DATA_COOKIE_NAME]) {
      if (jar.has(name)) jar.delete({ name, path: "/", secure: true, httpOnly: true, sameSite: "lax" });
    }
  }
  redirect(IDLE_LOGIN);
}
