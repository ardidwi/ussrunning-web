"use client";

import { useState, useTransition } from "react";
import type { EmailContent } from "@/lib/email/types";
import { EMAIL_COPY_LIMITS, type EditableEmailTemplate, type EmailCopy } from "@/lib/notifications/email-copy";
import { previewEmailSettings, publishEmailSettings } from "./email-settings-actions";

type Template = { key: EditableEmailTemplate; version: number; copy: EmailCopy };
const labels = {
  verification: "Verify your email",
  member_welcome: "Welcome to the crew",
  registration_confirmed: "Registration confirmed",
  registration_waitlisted: "Registration waitlisted",
  registration_cancelled: "Registration cancelled",
};
const fields = {
  headline: "Headline",
  introduction: "Introduction",
  story: "Crew story",
  ctaLabel: "Button label",
};

function TemplateEditor({ initial }: { initial: Template | null }) {
  const [revision, setRevision] = useState(initial?.version ?? 0);
  const [copy, setCopy] = useState<EmailCopy>(initial?.copy ?? {});
  const [preview, setPreview] = useState<EmailContent | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  const template = initial?.key ?? "verification";

  function showPreview() {
    setNotice("");
    startTransition(async () => {
      const result = await previewEmailSettings(template, copy);
      setPreview(result.ok ? result.content : null);
      if (!result.ok) setNotice("Preview is unavailable. Check the copy and try again.");
    });
  }

  function publish() {
    if (!initial) return;
    setNotice("");
    startTransition(async () => {
      const result = await publishEmailSettings(initial.key, revision, copy);
      if (result.ok) {
        setRevision(result.version);
        setCopy(result.copy);
        setNotice("Copy published for newly queued messages.");
      } else {
        setNotice(result.code === "SETTINGS_CONFLICT"
          ? "Another editor changed this template. Reload the page before publishing."
          : "Copy could not be published. Review the fields and try again.");
      }
    });
  }

  return (
    <>
      {initial ? (
        <form onSubmit={event => { event.preventDefault(); publish(); }}>
          <p>{revision ? "Published version " + revision : "Using the default USS copy"}</p>
          <p>Leave a field empty to use the default copy. Publishing changes future emails.</p>
          <fieldset disabled={pending}>
            {Object.entries(fields).map(([key, label]) => {
              const field = key as keyof EmailCopy;
              return (
                <label key={field} className="uss-field">
                  <span>{label}</span>
                  <input value={copy[field] ?? ""} maxLength={EMAIL_COPY_LIMITS[field]} onChange={event => {
                    const value = event.currentTarget.value;
                    setCopy(current => ({ ...current, [field]: value }));
                    setPreview(null);
                  }} />
                </label>
              );
            })}
            <button type="submit" className="uss-button">Publish copy</button>
          </fieldset>
        </form>
      ) : <p>Verification copy and links are managed in code.</p>}
      <button type="button" className="uss-button" disabled={pending} onClick={showPreview}>Preview email</button>
      <p role="status">{pending ? "Working…" : notice}</p>
      {preview && (
        <section aria-label="Email preview">
          <h2>{preview.subject}</h2>
          <iframe title="Email preview" sandbox="" srcDoc={preview.html}
            style={{ width: "100%", maxWidth: 600, height: 540, border: 0 }} />
          <details>
            <summary>Plain-text preview</summary>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{preview.text}</pre>
          </details>
        </section>
      )}
    </>
  );
}

export function EmailSettingsEditor({ templates }: { templates: Template[] }) {
  const [key, setKey] = useState<keyof typeof labels>("verification");
  const initial = templates.find(template => template.key === key) ?? null;
  return (
    <>
      <label className="uss-field">
        <span>Email template</span>
        <select value={key} onChange={event => setKey(event.currentTarget.value as keyof typeof labels)}>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <TemplateEditor key={key} initial={initial} />
    </>
  );
}
