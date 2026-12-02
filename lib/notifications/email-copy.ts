import { NotificationError } from "./notification-errors";

export const EDITABLE_EMAIL_TEMPLATES = [
  "member_welcome", "registration_confirmed", "registration_waitlisted", "registration_cancelled",
] as const;

export type EditableEmailTemplate = typeof EDITABLE_EMAIL_TEMPLATES[number];
export type EmailCopy = Partial<{ headline: string; introduction: string; story: string; ctaLabel: string }>;

export const EMAIL_COPY_LIMITS = { headline: 70, introduction: 280, story: 280, ctaLabel: 45 } as const;

export function editableEmailTemplate(value: unknown): EditableEmailTemplate {
  if (typeof value !== "string" || !EDITABLE_EMAIL_TEMPLATES.some(key => key === value)) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  return value as EditableEmailTemplate;
}

export function validateEmailCopy(value: unknown): EmailCopy {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  }
  const copy: EmailCopy = {};
  for (const [field, text] of Object.entries(value)) {
    if (!Object.hasOwn(EMAIL_COPY_LIMITS, field) || typeof text !== "string" || /[<>\u0000-\u001f\u007f]/u.test(text)) {
      throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
    }
    const key = field as keyof EmailCopy;
    const value = text.trim();
    if (value.length > EMAIL_COPY_LIMITS[key]) throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
    if (value) copy[key] = value;
  }
  return copy;
}
