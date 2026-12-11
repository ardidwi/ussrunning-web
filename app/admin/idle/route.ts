import { redirect } from "next/navigation";
import { requireAnyPermission } from "@/lib/authz/guards";
import { AuthorizationError } from "@/lib/authz/errors";
import { CMS_ACCESS } from "@/features/permissions/model";
import { getAuth, isAuthConfigured } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

/**
 * 037: idle admin sign-out. Signs out ONLY when the server itself finds the CMS session idle (2 hours
 * without CMS activity), so a link to this route can never sign anyone out early; otherwise back to /admin.
 */
export async function GET() {
  let idle = false;
  try {
    await requireAnyPermission(CMS_ACCESS);
  } catch (error) {
    idle = error instanceof AuthorizationError && error.code === "SESSION_IDLE";
  }
  if (!idle) redirect("/admin");
  if (isAuthConfigured()) {
    try { await getAuth().signOut(); } catch { /* the session is refused by the idle clock either way */ }
  }
  redirect("/login?reason=idle&returnTo=%2Fadmin");
}
