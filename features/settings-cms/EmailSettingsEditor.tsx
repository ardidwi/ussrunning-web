"use client";
import { redirectForReauth } from "@/lib/auth/reauth-redirect";

import { useState, useTransition } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import type { EmailContent } from "@/lib/email/types";
import {
  EMAIL_COPY_FIELDS, EMAIL_COPY_LIMITS, EMAIL_COPY_VARIABLES, emailCopyIssues,
  type EditableEmailTemplate, type EmailCopy, type EmailCopyField,
} from "@/lib/notifications/email-copy-rules";
import { previewEmailSettings, publishEmailSettings } from "./settings-actions";

type Template = { key: EditableEmailTemplate; version: number; copy: EmailCopy; updatedAt: string | null };
type Defaults = Record<EditableEmailTemplate, Required<EmailCopy>>;
type Adapters = { preview: typeof previewEmailSettings; publish: typeof publishEmailSettings };
type TemplateChoice = EditableEmailTemplate | "verification";

export const TEMPLATE_LABELS: Record<TemplateChoice, string> = {
  verification: "Verify your email",
  member_welcome: "Welcome to the crew",
  registration_confirmed: "Run confirmed",
  registration_waitlisted: "Waitlist",
  registration_cancelled: "Registration cancelled",
};
const FIELD_LABELS: Record<EmailCopyField, string> = {
  headline: "Headline",
  introduction: "Opening sentence",
  story: "Crew story",
  ctaLabel: "Button label",
};
export const ISSUE_MESSAGES: Record<string, string> = {
  UNKNOWN_FIELD: "This field is not editable.",
  NOT_TEXT: "Enter plain text.",
  TOO_LONG: "Too long. Shorten this text.",
  MARKUP: "Remove < > and line breaks. Only plain text is allowed.",
  LINK: "Links, web addresses and email addresses are not allowed. Links are managed in code.",
  VARIABLE: "Unknown placeholder. Use only the placeholder listed for this template.",
};
const RESULT_MESSAGES: Record<string, string> = {
  SETTINGS_FORBIDDEN: "You no longer have permission to change settings. Nothing was published.",
  SETTINGS_INVALID: "Some fields need attention. Nothing was published.",
  SETTINGS_CONFLICT: "Another editor published this template first. Reload the page, then make your change again.",
  SETTINGS_UNAVAILABLE: "Settings are temporarily unavailable. Nothing was published. Try again.",
};

function EmailPreview({ content, width, onWidth }: { content: EmailContent; width: 320 | 600; onWidth: (value: 320 | 600) => void }) {
  return (
    <section aria-label="Email preview" className="uss-settings-preview">
      <div className="uss-settings-preview-head">
        <p><strong>Subject:</strong> {content.subject}</p>
        <div role="group" aria-label="Preview width" className="uss-settings-actions">
          {([320, 600] as const).map(value => (
            <Button key={value} variant={width === value ? "primary" : "secondary"} aria-pressed={width === value} onClick={() => onWidth(value)}>
              {value}px
            </Button>
          ))}
        </div>
      </div>
      <div className="uss-settings-frame">
        {/* Sandboxed: the rendered email cannot run script or navigate the CMS. */}
        <iframe title="Rendered email preview" sandbox="" srcDoc={content.html} style={{ width, height: 760 }} />
      </div>
      <details>
        <summary>Plain-text version</summary>
        <pre>{content.text}</pre>
      </details>
    </section>
  );
}

function TemplateEditor({ initial, defaults, adapters }: { initial: Template; defaults: Required<EmailCopy>; adapters: Adapters }) {
  const [version, setVersion] = useState(initial.version);
  const [copy, setCopy] = useState<EmailCopy>(initial.copy);
  const [preview, setPreview] = useState<EmailContent | null>(null);
  const [width, setWidth] = useState<320 | 600>(600);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [serverIssues, setServerIssues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"preview" | "publish" | null>(null);
  const [, startTransition] = useTransition();
  const localIssues = emailCopyIssues(initial.key, copy) ?? {};
  const issues: Record<string, string> = { ...serverIssues, ...localIssues };
  const variables = EMAIL_COPY_VARIABLES[initial.key];
  const blocked = busy !== null || Object.keys(localIssues).length > 0;

  function run(kind: "preview" | "publish") {
    setNotice(null);
    setBusy(kind);
    startTransition(async () => {
      try {
        if (kind === "preview") {
          const result = await adapters.preview(initial.key, copy);
          if (result.ok) setPreview(result.content);
          else {
            setPreview(null);
            setServerIssues(result.issues ?? {});
            setNotice({ tone: "error", text: RESULT_MESSAGES[result.code] ?? RESULT_MESSAGES.SETTINGS_UNAVAILABLE });
          }
        } else {
          const result = await adapters.publish(initial.key, version, copy);
          if (result.ok) {
            setVersion(result.version);
            setCopy(result.copy);
            setServerIssues({});
            setNotice({ tone: "success", text: `Published version ${result.version}. New emails use this copy; emails already queued keep theirs.` });
          } else if (!redirectForReauth(result.code)) {
            setServerIssues(result.issues ?? {});
            setNotice({ tone: "error", text: RESULT_MESSAGES[result.code] ?? RESULT_MESSAGES.SETTINGS_UNAVAILABLE });
          }
        }
      } catch {
        setNotice({ tone: "error", text: "The request did not complete. Nothing was published. Check your connection and try again." });
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <form className="uss-settings-form" onSubmit={event => { event.preventDefault(); run("publish"); }} noValidate>
      <p className="uss-settings-meta">
        {version ? `Published version ${version}.` : "Using the default USS copy (nothing published yet)."}
        {" "}Leave a field empty to use the default shown under it.
        {variables.length ? <> Allowed placeholder: {variables.map(name => <code key={name}>{`{${name}}`}</code>)}.</> : null}
      </p>
      <fieldset disabled={busy !== null} className="uss-settings-fields">
        <legend className="uss-sr-only">Editable copy</legend>
        {EMAIL_COPY_FIELDS.map(field => {
          const value = copy[field] ?? "";
          const multiline = field === "introduction" || field === "story";
          const change = (next: string) => {
            setCopy(current => ({ ...current, [field]: next }));
            setServerIssues(current => { const rest = { ...current }; delete rest[field]; return rest; });
            setPreview(null);
          };
          return (
            <Field
              key={field}
              label={FIELD_LABELS[field]}
              hint={`${value.trim().length}/${EMAIL_COPY_LIMITS[field]} · Default: ${defaults[field] || "(none)"}`}
              error={issues[field] ? ISSUE_MESSAGES[issues[field]] : undefined}
            >
              {multiline
                ? <Textarea name={field} value={value} rows={3} maxLength={EMAIL_COPY_LIMITS[field]} onChange={event => change(event.currentTarget.value)} />
                : <Input name={field} value={value} maxLength={EMAIL_COPY_LIMITS[field]} onChange={event => change(event.currentTarget.value)} />}
            </Field>
          );
        })}
      </fieldset>
      <div className="uss-settings-actions">
        <Button variant="secondary" loading={busy === "preview"} loadingLabel="Rendering…" disabled={blocked} onClick={() => run("preview")}>
          Preview email
        </Button>
        <Button type="submit" loading={busy === "publish"} loadingLabel="Publishing…" disabled={blocked}>
          Publish copy
        </Button>
      </div>
      {notice && (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`uss-settings-notice uss-settings-${notice.tone}`}>
          {notice.text}
        </p>
      )}
      {preview && <EmailPreview content={preview} width={width} onWidth={setWidth} />}
    </form>
  );
}

function VerificationPreview({ adapters }: { adapters: Adapters }) {
  const [preview, setPreview] = useState<EmailContent | null>(null);
  const [width, setWidth] = useState<320 | 600>(600);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  async function load() {
    setState("loading");
    try {
      const result = await adapters.preview("verification", {});
      if (result.ok) { setPreview(result.content); setState("idle"); } else setState("error");
    } catch {
      setState("error");
    }
  }
  return (
    <div className="uss-settings-form">
      <p className="uss-settings-meta">
        Preview the verification email. Its text and one-time link are managed by USS.
      </p>
      <div className="uss-settings-actions">
        <Button variant="secondary" loading={state === "loading"} loadingLabel="Rendering…" onClick={() => void load()}>Preview email</Button>
      </div>
      {state === "error" && <p role="alert" className="uss-settings-notice">Preview is unavailable. Try again.</p>}
      {preview && <EmailPreview content={preview} width={width} onWidth={setWidth} />}
    </div>
  );
}

export function EmailSettingsEditor({ templates, defaults, adapters = { preview: previewEmailSettings, publish: publishEmailSettings } }: {
  templates: Template[];
  defaults: Defaults;
  adapters?: Adapters;
}) {
  const [key, setKey] = useState<TemplateChoice>("member_welcome");
  const template = key === "verification" ? null : templates.find(item => item.key === key) ?? null;
  return (
    <section className="uss-settings-section" aria-labelledby="settings-email-title">
      <h2 id="settings-email-title">Member email copy</h2>
      <Field label="Email template" hint="Changes apply to emails queued after publishing.">
        <Select value={key} onChange={event => setKey(event.currentTarget.value as TemplateChoice)}>
          {(Object.keys(TEMPLATE_LABELS) as TemplateChoice[]).map(value => <option key={value} value={value}>{TEMPLATE_LABELS[value]}</option>)}
        </Select>
      </Field>
      {key === "verification" ? <VerificationPreview adapters={adapters} />
        : template ? <TemplateEditor key={key} initial={template} defaults={defaults[template.key]} adapters={adapters} />
          : <p role="alert">This template is unavailable. Refresh the page.</p>}
    </section>
  );
}
