import { NotificationError } from "./notification-errors";
import { emailCopyIssues, isEditableEmailTemplate, type EditableEmailTemplate, type EmailCopy, type EmailCopyField } from "./email-copy-rules";

export * from "./email-copy-rules";

export function editableEmailTemplate(value: unknown): EditableEmailTemplate {
  if (!isEditableEmailTemplate(value)) throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  return value;
}

export function validateEmailCopy(template: EditableEmailTemplate, value: unknown): EmailCopy {
  if (emailCopyIssues(template, value)) throw new NotificationError("NOTIFICATION_INVALID_TEMPLATE");
  const copy: EmailCopy = {};
  for (const [field, text] of Object.entries(value as Record<string, string>)) {
    const trimmed = text.trim();
    if (trimmed) copy[field as EmailCopyField] = trimmed;
  }
  return copy;
}

