"use server";
import { requireAnyPermission } from "./guards";
import { AuthorizationError } from "./errors";
import { CMS_ACCESS } from "@/features/permissions/model";

/** 037: real CMS activity in the browser (typing, clicking) keeps the admin session alive. */
export async function recordAdminActivity(): Promise<{ state: "active" | "idle" | "unavailable" }> {
  try {
    await requireAnyPermission(CMS_ACCESS);
    return { state: "active" };
  } catch (error) {
    return { state: error instanceof AuthorizationError && error.code === "SESSION_IDLE" ? "idle" : "unavailable" };
  }
}
