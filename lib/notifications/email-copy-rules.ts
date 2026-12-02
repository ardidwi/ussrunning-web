/**
 * D2.9 CMS-editable, non-security email copy rules. Pure and client-safe (the Settings editor
 * uses them for inline feedback); the server re-validates with lib/notifications/email-copy.ts
 * and uss.publish_email_copy (028) enforces the same rules in the database.
 *
 * T1 (verification) is code-owned and deliberately absent. Only plain-text hero copy is
 * editable; links, tokens, recipients, provider settings and the info card stay code-owned.
 */
export const EDITABLE_EMAIL_TEMPLATES = [
  "member_welcome", "registration_confirmed", "registration_waitlisted", "registration_cancelled",
] as const;

export type EditableEmailTemplate = typeof EDITABLE_EMAIL_TEMPLATES[number];
export type EmailCopyField = "headline" | "introduction" | "story" | "ctaLabel";
export type EmailCopy = Partial<Record<EmailCopyField, string>>;

export const EMAIL_COPY_FIELDS: readonly EmailCopyField[] = ["headline", "introduction", "story", "ctaLabel"];
export const EMAIL_COPY_LIMITS: Readonly<Record<EmailCopyField, number>> = { headline: 70, introduction: 280, story: 280, ctaLabel: 45 };

/** The only placeholders a template accepts; values are trusted server data, escaped at render. */
export const EMAIL_COPY_VARIABLES: Readonly<Record<EditableEmailTemplate, readonly string[]>> = {
  member_welcome: ["firstName"],
  registration_confirmed: ["eventTitle"],
  registration_waitlisted: ["eventTitle"],
  registration_cancelled: ["eventTitle"],
};

export type EmailCopyIssue = "UNKNOWN_FIELD" | "NOT_TEXT" | "TOO_LONG" | "MARKUP" | "LINK" | "VARIABLE";

// Markup, control characters and anything an email client could turn into a link.
const MARKUP = /[<>\u0000-\u001f\u007f]/u;
const LINK = /[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|data|vbscript|mailto|file|tel|sms):|www\.|@|\b[a-z0-9][a-z0-9-]+\.[a-z]{2,24}\b/iu;

function variableIssue(template: EditableEmailTemplate, text: string) {
  const allowed = EMAIL_COPY_VARIABLES[template];
  const remainder = text.replace(/\{([A-Za-z]+)\}/g, (match, name: string) => (allowed.includes(name) ? "" : match));
  return /[{}]/.test(remainder);
}

/** Per-field problems so the editor can explain them; null when the copy is valid. Never throws. */
export function emailCopyIssues(template: EditableEmailTemplate, value: unknown): Record<string, EmailCopyIssue> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { copy: "NOT_TEXT" };
  const issues: Record<string, EmailCopyIssue> = {};
  for (const [field, text] of Object.entries(value)) {
    if (!Object.hasOwn(EMAIL_COPY_LIMITS, field)) issues[field] = "UNKNOWN_FIELD";
    else if (typeof text !== "string") issues[field] = "NOT_TEXT";
    else if (text.trim().length > EMAIL_COPY_LIMITS[field as EmailCopyField]) issues[field] = "TOO_LONG";
    else if (MARKUP.test(text)) issues[field] = "MARKUP";
    else if (LINK.test(text)) issues[field] = "LINK";
    else if (variableIssue(template, text)) issues[field] = "VARIABLE";
  }
  return Object.keys(issues).length ? issues : null;
}

/** Substitutes allowed placeholders with plain text. The layout escapes the result. */
export function fillEmailCopy(text: string, values: Readonly<Record<string, string>>) {
  return text.replace(/\{([A-Za-z]+)\}/g, (match, name: string) => (Object.hasOwn(values, name) ? values[name] : match));
}

export function isEditableEmailTemplate(value: unknown): value is EditableEmailTemplate {
  return typeof value === "string" && EDITABLE_EMAIL_TEMPLATES.some(key => key === value);
}
