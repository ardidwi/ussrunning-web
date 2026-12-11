import "server-only";
import { requirePermission } from "@/lib/authz/guards";
import { query } from "@/lib/db";
import type { EmailContent } from "@/lib/email/types";
import { verificationEmail } from "@/lib/email/templates";
import {
  EDITABLE_EMAIL_TEMPLATES, editableEmailTemplate, emailCopyIssues, validateEmailCopy,
  type EditableEmailTemplate, type EmailCopy, type EmailCopyIssue,
} from "@/lib/notifications/email-copy";
import { appOrigin, renderNotification } from "@/lib/notifications/notification-templates";
import { SITE_DEFAULTS } from "@/lib/site-content/site-defaults";
import {
  createSiteContentDraft, getManagedSiteContent, getPublicSiteContent, publishSiteContent, updateSiteContentDraft,
} from "@/lib/site-content/site-service";
import { SiteError } from "@/lib/site-content/site-errors";
import { requireRecentSignIn } from "@/lib/authz/reauth";

/**
 * D2.9 System Settings (Super Admin, settings.manage).
 * - Email copy: plain-text hero fields for T2/T4/T5/T6 via uss.publish_email_copy (028), which
 *   re-checks authority and validation in the database and writes the audit record.
 * - Contact and social links: the existing footer.global site content (validated, versioned,
 *   revisioned and audited by the site-content service). No second settings store.
 * T1 verification, links, tokens, recipients and provider credentials are never editable here.
 */
export type SettingsCode =
  | "SETTINGS_PUBLISHED" | "SETTINGS_SAVED" | "SETTINGS_FORBIDDEN" | "SETTINGS_INVALID" | "SETTINGS_CONFLICT"
  | "SETTINGS_FOOTER_DRAFT_PENDING" | "SETTINGS_UNAVAILABLE";
export type EmailTemplateSetting = { key: EditableEmailTemplate; version: number; copy: EmailCopy; updatedAt: string | null };
export type ContactLinks = { contactEmail: string; instagram: string; strava: string; whatsappChannel?: string; whatsappContact?: string };
export type SettingsSnapshot = {
  templates: EmailTemplateSetting[];
  contact: ContactLinks & { source: "published" | "default" | "empty"; footerVersion: number | null; draftPending: boolean };
};
export class SettingsError extends Error {
  constructor(readonly code: SettingsCode, readonly issues: Record<string, string> | null = null) { super(code); }
}

const PREVIEW_FALLBACK_ORIGIN = "https://ussrunning.example";
const PREVIEW_REGISTRATION = {
  eventName: "USS Community Run",
  eventSlug: "community-run",
  displayName: null,
  venue: "GBK Senayan, Gate 5",
  instructions: null,
  startsAt: "2026-12-19T22:30:00.000Z",
  timezone: "Asia/Jakarta",
  registrationId: "11111111-1111-4111-8111-111111111111",
};

async function authorize() {
  try {
    return await requirePermission("settings.manage");
  } catch {
    throw new SettingsError("SETTINGS_FORBIDDEN");
  }
}

function previewOrigin() {
  try { return appOrigin(process.env.APP_BASE_URL ?? ""); } catch { return PREVIEW_FALLBACK_ORIGIN; }
}

function footerLinks(payload: Partial<ContactLinks> | null | undefined): ContactLinks {
  const fallback = SITE_DEFAULTS["footer.global"];
  return {
    contactEmail: payload?.contactEmail ?? fallback.contactEmail,
    instagram: payload?.instagram ?? fallback.instagram,
    strava: payload?.strava ?? fallback.strava,
    ...(payload?.whatsappChannel ? { whatsappChannel: payload.whatsappChannel } : {}),
    ...(payload?.whatsappContact ? { whatsappContact: payload.whatsappContact } : {}),
  };
}

export async function readSettings(): Promise<SettingsSnapshot> {
  await authorize();
  try {
    const [rows, footer, managed] = await Promise.all([
      query<{ key: EditableEmailTemplate; version: number; copy: EmailCopy; updated_at: string | null }>(
        "SELECT key,version,editable_copy AS copy,updated_at FROM uss.notification_templates WHERE key=ANY($1::text[]) AND status='active'",
        [[...EDITABLE_EMAIL_TEMPLATES]],
      ),
      getPublicSiteContent("footer.global"),
      contactVersion(),
    ]);
    const templates = EDITABLE_EMAIL_TEMPLATES.map(key => {
      const row = rows.find(item => item.key === key);
      return row
        ? { key, version: row.version, copy: row.copy ?? {}, updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null }
        : { key, version: 0, copy: {}, updatedAt: null };
    });
    return { templates, contact: { ...footerLinks(footer.payload), source: footer.source, footerVersion: managed.version, draftPending: managed.draftPending } };
  } catch (error) {
    if (error instanceof SettingsError) throw error;
    throw new SettingsError("SETTINGS_UNAVAILABLE");
  }
}

export function copyIssues(template: unknown, input: unknown): Record<string, EmailCopyIssue> | null {
  try { return emailCopyIssues(editableEmailTemplate(template), input); } catch { return { template: "UNKNOWN_FIELD" }; }
}

/** Renders the exact production template with fixture data. No database write, no send. */
export async function previewEmail(template: unknown, input: unknown): Promise<EmailContent> {
  await authorize();
  const origin = previewOrigin();
  if (template === "verification") return verificationEmail(origin + "/api/account/verify-email?token=preview-only", 30);
  let key: EditableEmailTemplate;
  try { key = editableEmailTemplate(template); } catch { throw new SettingsError("SETTINGS_INVALID"); }
  const issues = copyIssues(key, input);
  if (issues) throw new SettingsError("SETTINGS_INVALID", issues);
  const copy = validateEmailCopy(key, input);
  const { contactEmail, instagram, strava } = await getPublicSiteContent("footer.global")
    .then(slot => footerLinks(slot.payload)).catch(() => footerLinks(null));
  const presentation = { copy, footer: { contactEmail, instagram, strava } };
  const payload = key === "member_welcome"
    ? { displayName: "Preview Runner", memberId: "USS-000123", presentation }
    : { ...PREVIEW_REGISTRATION, registrationStatus: key.slice("registration_".length), presentation };
  try {
    return renderNotification(key, payload, origin, 2, {
      eventId: "22222222-2222-4222-8222-222222222222",
      passReady: key === "registration_confirmed",
    });
  } catch {
    throw new SettingsError("SETTINGS_INVALID");
  }
}

export async function publishEmailCopy(template: unknown, expectedVersion: unknown, input: unknown) {
  const { account } = await authorize();
  await requireRecentSignIn();
  let key: EditableEmailTemplate;
  try { key = editableEmailTemplate(template); } catch { throw new SettingsError("SETTINGS_INVALID"); }
  const issues = copyIssues(key, input);
  if (issues) throw new SettingsError("SETTINGS_INVALID", issues);
  if (typeof expectedVersion !== "number" || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= 2147483647) {
    throw new SettingsError("SETTINGS_INVALID");
  }
  const copy = validateEmailCopy(key, input);
  let code: string | undefined;
  try {
    [{ code } = { code: undefined }] = await query<{ code: string }>(
      "SELECT uss.publish_email_copy($1,$2,$3,$4::jsonb) AS code", [account.id, key, expectedVersion, JSON.stringify(copy)],
    );
  } catch {
    throw new SettingsError("SETTINGS_UNAVAILABLE");
  }
  if (code !== "SETTINGS_PUBLISHED") {
    throw new SettingsError(["SETTINGS_FORBIDDEN", "SETTINGS_INVALID", "SETTINGS_CONFLICT"].includes(code ?? "") ? code as SettingsCode : "SETTINGS_UNAVAILABLE");
  }
  return { key, version: expectedVersion + 1, copy };
}

const CONTACT_FIELDS = ["contactEmail", "instagram", "strava"] as const;
/** Optional: omitted keeps the published value, "" hides the link. Validated by site-content. */
const OPTIONAL_CONTACT_FIELDS = ["whatsappChannel", "whatsappContact"] as const;

/**
 * Updates only the footer contact/social fields through the site-content service and publishes
 * them. Refuses when the footer already has someone else's unpublished draft, so Settings never
 * publishes unrelated website copy.
 */
export async function saveContactLinks(input: unknown, expectedVersion: unknown) {
  await authorize();
  await requireRecentSignIn();
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !([...CONTACT_FIELDS, ...OPTIONAL_CONTACT_FIELDS] as readonly string[]).includes(key))) {
    throw new SettingsError("SETTINGS_INVALID");
  }
  const values = input as Record<string, unknown>;
  if (CONTACT_FIELDS.some(field => typeof values[field] !== "string") ||
    OPTIONAL_CONTACT_FIELDS.some(field => values[field] !== undefined && typeof values[field] !== "string")) throw new SettingsError("SETTINGS_INVALID");
  const links = Object.fromEntries(CONTACT_FIELDS.map(field => [field, (values[field] as string).trim()])) as ContactLinks;
  try {
    let current;
    try {
      current = await getManagedSiteContent({ key: "footer.global" });
    } catch (error) {
      if (!(error instanceof SiteError && error.code === "SITE_CONTENT_NOT_FOUND")) throw error;
      current = null;
    }
    if (current && expectedVersion !== current.version) throw new SettingsError("SETTINGS_CONFLICT");
    if (!current && expectedVersion !== null) throw new SettingsError("SETTINGS_CONFLICT");
    if (current?.hasUnpublishedChanges) throw new SettingsError("SETTINGS_FOOTER_DRAFT_PENDING");
    const base = (current?.payload ?? SITE_DEFAULTS["footer.global"]) as Record<string, unknown>;
    const optional = Object.fromEntries(OPTIONAL_CONTACT_FIELDS.filter(field => typeof values[field] === "string").map(field => [field, (values[field] as string).trim()]));
    const payload = { ...base, ...links, ...optional };
    const draft = current
      ? await updateSiteContentDraft({ key: "footer.global", expectedVersion: current.version, payload })
      : await createSiteContentDraft({ key: "footer.global", payload });
    const published = await publishSiteContent({ key: "footer.global", expectedVersion: draft.version });
    return { version: published.version, contact: footerLinks((published.publishedPayload ?? published.payload) as Partial<ContactLinks>) };
  } catch (error) {
    if (error instanceof SettingsError) throw error;
    if (error instanceof SiteError) {
      if (error.code === "SITE_CONTENT_CONFLICT") throw new SettingsError("SETTINGS_CONFLICT");
      if (error.code === "SITE_CONTENT_FORBIDDEN") throw new SettingsError("SETTINGS_FORBIDDEN");
      if (["SITE_CONTENT_INVALID_PAYLOAD", "SITE_CONTENT_INVALID_URL"].includes(error.code)) throw new SettingsError("SETTINGS_INVALID");
    }
    throw new SettingsError("SETTINGS_UNAVAILABLE");
  }
}

/** Managed footer version for the optimistic-concurrency check in the editor. */
async function contactVersion(): Promise<{ version: number | null; draftPending: boolean }> {
  try {
    const current = await getManagedSiteContent({ key: "footer.global" });
    return { version: current.version, draftPending: current.hasUnpublishedChanges };
  } catch (error) {
    if (error instanceof SiteError && error.code === "SITE_CONTENT_NOT_FOUND") return { version: null, draftPending: false };
    throw error;
  }
}
