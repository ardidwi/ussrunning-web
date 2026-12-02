"use server";

import { requirePermission } from "@/lib/authz/guards";
import { query } from "@/lib/db";
import { verificationEmail } from "@/lib/email/templates";
import { EDITABLE_EMAIL_TEMPLATES, editableEmailTemplate, validateEmailCopy, type EditableEmailTemplate, type EmailCopy } from "@/lib/notifications/email-copy";
import { renderNotification } from "@/lib/notifications/notification-templates";
import { getPublicSiteContent } from "@/lib/site-content/site-service";

const previewOrigin = "https://ussrunning.example";
const fixtureRegistration = {
  eventName: "USS Community Run",
  eventSlug: "community-run",
  displayName: null,
  venue: "Jakarta",
  instructions: null,
  startsAt: "2026-12-19T00:00:00.000Z",
  timezone: "Asia/Jakarta",
  registrationId: "11111111-1111-4111-8111-111111111111",
};

export async function readEmailSettings() {
  try {
    await requirePermission("settings.manage");
    const [rows, footer] = await Promise.all([
      query<{ key: EditableEmailTemplate; version: number; copy: EmailCopy }>(
        "SELECT key,version,editable_copy AS copy FROM uss.notification_templates WHERE key=ANY($1::text[]) AND status='active'",
        [[...EDITABLE_EMAIL_TEMPLATES]],
      ),
      getPublicSiteContent("footer.global"),
    ]);
    const templates = EDITABLE_EMAIL_TEMPLATES.map(key => rows.find(row => row.key === key) ?? { key, version: 0, copy: {} });
    const { instagram, strava, contactEmail } = footer.payload ?? {};
    return { ok: true as const, templates, footer: { instagram, strava, contactEmail } };
  } catch {
    return { ok: false as const, code: "SETTINGS_UNAVAILABLE" };
  }
}

export async function previewEmailSettings(template: unknown, input: unknown) {
  try {
    await requirePermission("settings.manage");
    if (template === "verification") {
      return { ok: true as const, content: verificationEmail(previewOrigin + "/api/account/verify-email", 30) };
    }
    const key = editableEmailTemplate(template);
    const copy = validateEmailCopy(input);
    const { payload: footer } = await getPublicSiteContent("footer.global");
    const presentation = { copy, footer: { instagram: footer?.instagram, strava: footer?.strava, contactEmail: footer?.contactEmail } };
    const payload = key === "member_welcome"
      ? { displayName: "Preview Runner", memberId: "USS-000123", presentation }
      : { ...fixtureRegistration, registrationStatus: key.slice("registration_".length), presentation };
    const content = renderNotification(key, payload, previewOrigin, 2, {
      eventId: "22222222-2222-4222-8222-222222222222",
      passReady: key === "registration_confirmed",
    });
    return { ok: true as const, content };
  } catch {
    return { ok: false as const, code: "SETTINGS_PREVIEW_UNAVAILABLE" };
  }
}

export async function publishEmailSettings(template: unknown, revision: unknown, input: unknown) {
  try {
    const { account } = await requirePermission("settings.manage");
    const key = editableEmailTemplate(template);
    const copy = validateEmailCopy(input);
    if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647) {
      return { ok: false as const, code: "SETTINGS_INVALID" };
    }
    const [row] = await query<{ code: string }>("SELECT uss.publish_email_copy($1,$2,$3,$4) AS code",
      [account.id, key, revision, JSON.stringify(copy)]);
    if (row?.code === "SETTINGS_PUBLISHED") return { ok: true as const, version: revision + 1, copy };
    return { ok: false as const, code: row?.code ?? "SETTINGS_UNAVAILABLE" };
  } catch {
    return { ok: false as const, code: "SETTINGS_UNAVAILABLE" };
  }
}
