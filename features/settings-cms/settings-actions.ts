"use server";

import { AccountError } from "@/lib/auth/errors";
import {
  previewEmail, publishEmailCopy, saveContactLinks, SettingsError, type SettingsCode,
} from "@/lib/settings/settings-service";

/**
 * Server actions are public endpoints: each one re-authorizes settings.manage inside the
 * service (and publish_email_copy re-checks Super Admin in the database). Results are
 * code-only; no stack, SQL or provider detail reaches the client.
 */
type Failure = { ok: false; code: SettingsCode | "REAUTH_REQUIRED"; issues?: Record<string, string> };
function failure(error: unknown): Failure {
  if (error instanceof SettingsError) return error.issues ? { ok: false, code: error.code, issues: error.issues } : { ok: false, code: error.code };
  if (error instanceof AccountError && error.code === "REAUTH_REQUIRED") return { ok: false, code: "REAUTH_REQUIRED" };
  return { ok: false, code: "SETTINGS_UNAVAILABLE" };
}

export async function previewEmailSettings(template: unknown, copy: unknown) {
  try {
    return { ok: true as const, content: await previewEmail(template, copy) };
  } catch (error) {
    return failure(error);
  }
}

export async function publishEmailSettings(template: unknown, expectedVersion: unknown, copy: unknown) {
  try {
    return { ok: true as const, ...(await publishEmailCopy(template, expectedVersion, copy)) };
  } catch (error) {
    return failure(error);
  }
}

export async function saveContactSettings(links: unknown, expectedVersion: unknown) {
  try {
    return { ok: true as const, ...(await saveContactLinks(links, expectedVersion)) };
  } catch (error) {
    return failure(error);
  }
}
