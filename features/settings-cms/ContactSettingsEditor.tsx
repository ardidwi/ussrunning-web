"use client";
import { redirectForReauth } from "@/lib/auth/reauth-redirect";

import { useState } from "react";
import { Button, Field, Input, LinkButton } from "@/components/ui";
import type { SettingsSnapshot } from "@/lib/settings/settings-service";
import { normalizeWhatsAppLink, WHATSAPP_LINK_HINTS, WHATSAPP_LINK_KINDS } from "@/lib/site-content/whatsapp-links";
import { saveContactSettings } from "./settings-actions";

type Contact = SettingsSnapshot["contact"];
type Links = Pick<Contact, "contactEmail" | "instagram" | "strava" | "whatsappChannel" | "whatsappContact">;

const MESSAGES: Record<string, string> = {
  SETTINGS_FORBIDDEN: "You no longer have permission to change settings. Nothing was saved.",
  SETTINGS_INVALID: "Check the fields: use a valid email address and full https:// links. Nothing was saved.",
  SETTINGS_CONFLICT: "The website footer changed since you opened this page. Reload, then try again.",
  SETTINGS_FOOTER_DRAFT_PENDING: "The website footer has unpublished edits. Publish or discard them in Website first, so they are not published by accident.",
  SETTINGS_UNAVAILABLE: "Settings are temporarily unavailable. Nothing was saved. Try again.",
};

/** Client checks mirror the site-content validator; the server remains authoritative. */
export function contactIssues(links: Links): Partial<Record<keyof Links, string>> {
  const issues: Partial<Record<keyof Links, string>> = {};
  if (!/^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}$/.test(links.contactEmail.trim()) || links.contactEmail.length > 254) {
    issues.contactEmail = "Enter one email address, for example hello@example.com.";
  }
  for (const field of ["instagram", "strava"] as const) {
    try {
      const url = new URL(links[field].trim());
      if (url.protocol !== "https:" || url.username || url.password || links[field].length > 2048) throw new Error();
    } catch {
      issues[field] = "Enter a full https:// link.";
    }
  }
  for (const field of WHATSAPP_LINK_KINDS) {
    if (normalizeWhatsAppLink(field, links[field]) === null) issues[field] = WHATSAPP_LINK_HINTS[field];
  }
  return issues;
}

export function ContactSettingsEditor({ initial, save = saveContactSettings }: { initial: Contact; save?: typeof saveContactSettings }) {
  const [links, setLinks] = useState<Links>({ contactEmail: initial.contactEmail, instagram: initial.instagram, strava: initial.strava, whatsappChannel: initial.whatsappChannel ?? "", whatsappContact: initial.whatsappContact ?? "" });
  const [version, setVersion] = useState(initial.footerVersion);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const issues = contactIssues(links);
  const invalid = Object.keys(issues).length > 0;

  async function submit() {
    if (invalid) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await save(links, version);
      if (result.ok) {
        setVersion(result.version);
        setLinks(result.contact);
        setNotice({ tone: "success", text: "Saved and published to the website footer." });
      } else if (!redirectForReauth(result.code)) setNotice({ tone: "error", text: MESSAGES[result.code] ?? MESSAGES.SETTINGS_UNAVAILABLE });
    } catch {
      setNotice({ tone: "error", text: "The request did not complete. Nothing was saved. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="uss-settings-section" aria-labelledby="settings-contact-title">
      <h2 id="settings-contact-title">Contact and social links</h2>
      <p className="uss-settings-meta">
        {initial.source === "published" ? "Published on the website footer." : "Using the default USS links (not published yet)."}
        {" "}Email footers use the contact email, Instagram and Strava links.
      </p>
      {initial.draftPending && (
        <p role="note" className="uss-settings-notice uss-settings-error">
          The website footer has unpublished edits. Finish them in Website before changing links here.{" "}
          <LinkButton href="/admin?module=content" variant="text">Open Website</LinkButton>
        </p>
      )}
      <form className="uss-settings-form" noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
        <fieldset disabled={busy || initial.draftPending} className="uss-settings-fields">
          <legend className="uss-sr-only">Contact and social links</legend>
          <Field label="Contact email" error={issues.contactEmail}>
            <Input type="email" name="contactEmail" autoComplete="off" value={links.contactEmail}
              onChange={event => { const value = event.currentTarget.value; setLinks(current => ({ ...current, contactEmail: value })); }} />
          </Field>
          <Field label="Instagram link" error={issues.instagram}>
            <Input type="url" name="instagram" inputMode="url" value={links.instagram}
              onChange={event => { const value = event.currentTarget.value; setLinks(current => ({ ...current, instagram: value })); }} />
          </Field>
          <Field label="Strava link" error={issues.strava}>
            <Input type="url" name="strava" inputMode="url" value={links.strava}
              onChange={event => { const value = event.currentTarget.value; setLinks(current => ({ ...current, strava: value })); }} />
          </Field>
          <Field label="WhatsApp channel" hint="Optional. Paste your channel link (https://whatsapp.com/channel/…). Leave blank to hide it from the footer." error={issues.whatsappChannel}>
            <Input type="url" name="whatsappChannel" inputMode="url" value={links.whatsappChannel ?? ""}
              onChange={event => { const value = event.currentTarget.value; setLinks(current => ({ ...current, whatsappChannel: value })); }} />
          </Field>
          <Field label="WhatsApp contact" hint="Optional. Paste a wa.me link with the full number, for example https://wa.me/62812345678 (no +, spaces or dashes). Leave blank to hide it." error={issues.whatsappContact}>
            <Input type="url" name="whatsappContact" inputMode="url" value={links.whatsappContact ?? ""}
              onChange={event => { const value = event.currentTarget.value; setLinks(current => ({ ...current, whatsappContact: value })); }} />
          </Field>
        </fieldset>
        <div className="uss-settings-actions">
          <Button type="submit" loading={busy} loadingLabel="Saving…" disabled={busy || invalid || initial.draftPending}>Save and publish links</Button>
        </div>
        {notice && (
          <p role={notice.tone === "error" ? "alert" : "status"} className={`uss-settings-notice uss-settings-${notice.tone}`}>
            {notice.text}
          </p>
        )}
      </form>
    </section>
  );
}
