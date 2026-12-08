"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { Badge, Button, Checkbox, FieldHint, FieldLabel, Input as SharedInput, Textarea } from "@/components/ui";
import { MediaAssetPicker } from "@/features/media/components/MediaAssetPicker";
import {
  archiveSiteContent,
  createSiteContentDraft,
  publishSiteContent,
  unpublishSiteContent,
  updateSiteContentDraft,
} from "@/lib/site-content/site-actions";
import type { ManagedSlot, SiteKey, SlotPayloads } from "@/lib/site-content/site-types";
import { SECTION_IDS } from "@/lib/site-content/site-types";
import type { MediaAsset } from "@/lib/media/media-types";
import { clonePayload, joinLines, siteContentMessage, splitLines } from "./model";
import styles from "./site-content-editor.module.css";

type Item = {
  key: SiteKey;
  label: { title: string; description: string };
  slot: ManagedSlot | null;
  fallback: SlotPayloads[SiteKey];
};

type Payload = Record<string, unknown>;
type Notice = { kind: "success" | "error"; text: string } | null;

function asPayload(value: unknown): Payload {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Payload)
    : {};
}

type TextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  helper?: string;
  multiline?: boolean;
  rows?: number;
  type?: "text" | "email" | "url" | "number";
};

function TextField({ label, value, onChange, helper, multiline = false, rows = 4, type = "text" }: TextFieldProps) {
  const id = useId();
  const hintId = helper ? id + "-hint" : undefined;
  return (
    <div className={multiline ? `uss-field ${styles.fullWidth}` : "uss-field"}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? (
        <Textarea id={id} aria-describedby={hintId} value={value} onChange={(event) => onChange(event.target.value)} rows={rows} />
      ) : (
        <SharedInput id={id} aria-describedby={hintId} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
      )}
      <FieldHint id={hintId}>{helper}</FieldHint>
    </div>
  );
}

type VisibilityProps = { label: string; checked: boolean; onChange: (value: boolean) => void; hint?: string };

function VisibilityField({ label, checked, onChange, hint = "Show this section on the homepage." }: VisibilityProps) {
  return (
    <Checkbox
      className={styles.visibility}
      label={label}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      hint={hint}
    />
  );
}

function PreviewValue({ label, value, multiline }: Pick<TextFieldProps, "label" | "value" | "multiline">) {
  return (
    <div className={multiline ? styles.fullWidth : undefined}>
      <dt>{label}</dt>
      <dd>{value || "Not set"}</dd>
    </div>
  );
}

function PreviewVisibility({ label, checked }: VisibilityProps) {
  return <PreviewValue label={label} value={checked ? "Shown" : "Hidden"} multiline />;
}

function SlotFields({ slotKey, payload, setField, openPicker, media, preview = false }: {
  slotKey: SiteKey;
  payload: Payload;
  setField: (name: string, value: unknown) => void;
  openPicker: (field: string) => void;
  media: readonly MediaAsset[];
  preview?: boolean;
}) {
  const idPrefix = useId();
  const Input = preview ? PreviewValue : TextField;
  const Toggle = preview ? PreviewVisibility : VisibilityField;
  const cta = asPayload(payload.cta);
  const text = (name: string) => typeof payload[name] === "string" ? String(payload[name]) : "";
  const bool = (name: string) => payload[name] === true;
  const number = (name: string, fallback = 50) => typeof payload[name] === "number" ? Number(payload[name]) : fallback;
  const list = (name: string) => Array.isArray(payload[name]) ? (payload[name] as string[]) : [];
  const setCta = (name: "label" | "href", value: string) => setField("cta", { ...cta, [name]: value });
  const mediaButton = (field: string, label: string) => {
    const selected = text(field);
    const asset = media.find(({ id }) => id === selected);
    const description = asset?.altText || asset?.caption || (selected ? "Media selected." : "No media selected.");
    if (preview) return <PreviewValue label={label} value={description} />;
    const id = idPrefix + "-" + field;
    return (
      <div className="uss-field">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <div className="uss-member-quick">
          <Button id={id} variant="secondary" aria-describedby={id + "-hint"} onClick={() => openPicker(field)}>Choose media</Button>
          {selected && <Button variant="ghost" onClick={() => setField(field, null)}>Clear</Button>}
        </div>
        <FieldHint id={id + "-hint"}>{description}</FieldHint>
      </div>
    );
  };
  const ctaFields = () => (
    <>
      <Input label="Button text" value={typeof cta.label === "string" ? cta.label : ""} onChange={(value) => setCta("label", value)} helper="The words on the button. Leave both button fields empty to show no button." />
      <Input label="Button link" value={typeof cta.href === "string" ? cta.href : ""} onChange={(value) => setCta("href", value)} helper="A page on this site like /runs, or a full https:// link." />
    </>
  );

  switch (slotKey) {
    case "homepage.hero":
      return <><Toggle label="Hero visibility" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} /><Input label="Eyebrow" value={text("eyebrow")} onChange={(v) => setField("eyebrow", v)} /><Input label="Established" value={text("established")} onChange={(v) => setField("established", v)} /><Input label="Headline" value={text("headline")} onChange={(v) => setField("headline", v)} multiline /><Input label="Description" value={text("description")} onChange={(v) => setField("description", v)} multiline />{ctaFields()}{mediaButton("desktopMediaId", "Desktop media")}{mediaButton("mobileMediaId", "Mobile media")}<Input label="Image focus" type="number" value={String(number("focus"))} onChange={(v) => setField("focus", Number(v))} helper="Which part of the image stays in view when it is cropped, from 0 to 100. 50 is the centre." /><Input label="Overlay" type="number" value={String(number("overlay", 55))} onChange={(v) => setField("overlay", Number(v))} helper="How dark the shade over the image is, from 0 (none) to 100." /></>;
    case "homepage.membership":
      return <><Toggle label="Section visibility" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} /><Input label="Kicker" value={text("kicker")} onChange={(v) => setField("kicker", v)} /><Input label="Headline" value={text("headline")} onChange={(v) => setField("headline", v)} multiline /><Input label="Description" value={text("description")} onChange={(v) => setField("description", v)} multiline />{ctaFields()}{mediaButton("imageMediaId", "Section image")}</>;
    case "homepage.manifesto":
      return <><Toggle label="Section visibility" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} /><Input label="Label" value={text("label")} onChange={(v) => setField("label", v)} /><Input label="Paragraphs" value={joinLines(list("paragraphs"))} onChange={(v) => setField("paragraphs", splitLines(v))} multiline rows={6} helper="One paragraph per line." /><Input label="Footnote" value={text("footnote")} onChange={(v) => setField("footnote", v)} />{ctaFields()}</>;
    case "homepage.marquee":
      return <><Toggle label="Marquee visibility" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} /><Input label="Marquee text" value={text("text")} onChange={(v) => setField("text", v)} /></>;
    case "homepage.featured":
      return <><Toggle label="Featured content" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} /><Input label="Story IDs" value={joinLines(list("storyIds"))} onChange={(v) => setField("storyIds", splitLines(v))} multiline helper="One ID per line. Copy it from the item's page in the admin." /><Input label="Gallery IDs" value={joinLines(list("galleryIds"))} onChange={(v) => setField("galleryIds", splitLines(v))} multiline helper="One ID per line. Copy it from the item's page in the admin." /><Input label="Partner IDs" value={joinLines(list("partnerIds"))} onChange={(v) => setField("partnerIds", splitLines(v))} multiline helper="One ID per line. Copy it from the item's page in the admin." /><Input label="Event IDs" value={joinLines(list("eventIds"))} onChange={(v) => setField("eventIds", splitLines(v))} multiline helper="One ID per line. Copy it from the item's page in the admin." /></>;
    case "homepage.sections":
      return <Input label="Section order" value={joinLines(list("order"))} onChange={(v) => setField("order", splitLines(v))} multiline rows={SECTION_IDS.length} helper={`One section per line, each used once: ${SECTION_IDS.join(", ")}.`} />;
    case "login.visual":
      return <><Toggle label="Visual visibility" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} hint="Show this image and text beside the sign-in form." /><Input label="Kicker" value={text("kicker")} onChange={(v) => setField("kicker", v)} /><Input label="Headline" value={text("headline")} onChange={(v) => setField("headline", v)} multiline /><Input label="Description" value={text("description")} onChange={(v) => setField("description", v)} multiline />{mediaButton("desktopMediaId", "Desktop media")}{mediaButton("mobileMediaId", "Mobile media")}<Input label="Image focus" type="number" value={String(number("focus"))} onChange={(v) => setField("focus", Number(v))} helper="Which part of the image stays in view when it is cropped, from 0 to 100. 50 is the centre." /><Input label="Overlay" type="number" value={String(number("overlay", 55))} onChange={(v) => setField("overlay", Number(v))} helper="How dark the shade over the image is, from 0 (none) to 100." /></>;
    case "auth.login":
      return <><Input label="Eyebrow" value={text("eyebrow")} onChange={(v) => setField("eyebrow", v)} /><Input label="Heading" value={text("heading")} onChange={(v) => setField("heading", v)} multiline /><Input label="Description" value={text("description")} onChange={(v) => setField("description", v)} multiline /></>;
    case "auth.register":
      return <><Toggle label="Join page content" checked={bool("enabled")} onChange={(v) => setField("enabled", v)} hint="Show this text and background on the Join page." /><Input label="Eyebrow" value={text("eyebrow")} onChange={(v) => setField("eyebrow", v)} /><Input label="Headline" value={text("headline")} onChange={(v) => setField("headline", v)} multiline /><Input label="Description" value={text("description")} onChange={(v) => setField("description", v)} multiline /><Input label="Form kicker" value={text("formKicker")} onChange={(v) => setField("formKicker", v)} /><Input label="Form description" value={text("formDescription")} onChange={(v) => setField("formDescription", v)} multiline />{mediaButton("backgroundMediaId", "Background media")}</>;
    case "footer.global":
      return <><Input label="Tagline" value={text("tagline")} onChange={(v) => setField("tagline", v)} /><Input label="Newsletter kicker" value={text("newsletterKicker")} onChange={(v) => setField("newsletterKicker", v)} /><Input label="Newsletter title" value={text("newsletterTitle")} onChange={(v) => setField("newsletterTitle", v)} /><Input label="Newsletter description" value={text("newsletterDescription")} onChange={(v) => setField("newsletterDescription", v)} multiline /><Input label="Copyright" value={text("copyright")} onChange={(v) => setField("copyright", v)} /><Input label="Instagram" type="url" value={text("instagram")} onChange={(v) => setField("instagram", v)} helper="A full https:// link." /><Input label="Strava" type="url" value={text("strava")} onChange={(v) => setField("strava", v)} helper="A full https:// link." /><Input label="Contact email" type="email" value={text("contactEmail")} onChange={(v) => setField("contactEmail", v)} /></>;
  }
}

/** Plain-language state of a slot. The public site shows only published content; otherwise the default text. */
function statusLabel(slot: ManagedSlot | null | undefined) {
  if (!slot) return "Not saved yet";
  if (slot.status === "published") return "Published";
  return slot.status === "archived" ? "Archived" : "Draft";
}
function statusDetail(slot: ManagedSlot | null | undefined) {
  if (slot?.status === "published") return slot.hasUnpublishedChanges ? "You have changes that are not published yet." : "The site shows this content.";
  return "The site shows the default text.";
}

function EditorCard({ item }: { item: Item }) {
  const [slot, setSlot] = useState<ManagedSlot | null>(item.slot);
  const [payload, setPayload] = useState<Payload>(() => asPayload(clonePayload((item.slot?.payload ?? item.fallback) as SlotPayloads[SiteKey])));
  const [notice, setNotice] = useState<Notice>(null);
  const [preview, setPreview] = useState(false);
  const previewId = useId();
  const [pickerField, setPickerField] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = useMemo(() => JSON.stringify(payload) !== JSON.stringify(asPayload(slot?.payload ?? item.fallback)), [payload, slot, item.fallback]);
  const setField = (name: string, value: unknown) => { setPayload((current) => ({ ...current, [name]: value })); setNotice(null); };
  const applyResult = (result: Awaited<ReturnType<typeof updateSiteContentDraft>>) => {
    if (!result.ok) { setNotice({ kind: "error", text: siteContentMessage(result.code) }); return; }
    setSlot(result.data);
    setPayload(asPayload(clonePayload(result.data.payload as SlotPayloads[SiteKey])));
    setNotice({ kind: "success", text: "Draft saved." });
  };
  const save = () => startTransition(async () => {
    const result = slot
      ? await updateSiteContentDraft({ key: item.key, expectedVersion: slot.version, payload })
      : await createSiteContentDraft({ key: item.key, payload });
    applyResult(result);
  });
  const lifecycle = (operation: "publish" | "unpublish" | "archive") => {
    if (!slot || dirty) { setNotice({ kind: "error", text: dirty ? "Save the draft before changing its lifecycle." : "Create the draft first." }); return; }
    startTransition(async () => {
      const action = operation === "publish" ? publishSiteContent : operation === "unpublish" ? unpublishSiteContent : archiveSiteContent;
      const result = await action({ key: item.key, expectedVersion: slot.version });
      if (!result.ok) { setNotice({ kind: "error", text: siteContentMessage(result.code) }); return; }
      setSlot(result.data);
      setPayload(asPayload(clonePayload(result.data.payload as SlotPayloads[SiteKey])));
      setNotice({ kind: "success", text: operation === "publish" ? "Published to the website." : operation === "unpublish" ? "Unpublished. Public presentation now uses the approved fallback." : "Archived." });
    });
  };
  const selectMedia = (asset: MediaAsset) => { if (pickerField) setField(pickerField, asset.id); };
  const published = slot?.status === "published";
  const fields = { slotKey: item.key, payload, setField, openPicker: setPickerField, media: slot?.media ?? [] };

  return (
    <article className={`uss-member-panel ${styles.card}`}>
      <header className={styles.header}>
        <div>
          <h2>{item.label.title}</h2>
          <p>{item.label.description}</p>
        </div>
        <div className={styles.status}>
          <Badge tone={published ? "success" : "info"}>{statusLabel(slot)}</Badge>
          <p>{statusDetail(slot)}</p>
        </div>
      </header>
      <div className="uss-form-grid">
        <SlotFields {...fields} />
      </div>
      {notice && <div className="uss-story-notice" role={notice.kind === "error" ? "alert" : "status"}><p>{notice.text}</p></div>}
      <section id={previewId} hidden={!preview} className={styles.preview} aria-labelledby={previewId + "-heading"}>
        <h3 id={previewId + "-heading"}>Draft preview</h3>
        {preview && <dl className="uss-form-grid"><SlotFields {...fields} preview /></dl>}
      </section>
      <div className={`uss-member-quick ${styles.actions}`}>
        <Button loading={pending} loadingLabel="Saving…" onClick={save} disabled={!dirty && Boolean(slot)}>Save draft</Button>
        <Button variant="secondary" aria-expanded={preview} aria-controls={previewId} onClick={() => setPreview((value) => !value)}>{preview ? "Hide preview" : "Preview draft"}</Button>
        <Button variant="secondary" loading={pending} onClick={() => lifecycle("publish")} disabled={!slot || dirty}>Publish</Button>
        {slot?.status === "published" ? <Button variant="ghost" loading={pending} onClick={() => lifecycle("unpublish")} disabled={dirty}>Unpublish</Button> : null}
        {slot && slot.status !== "archived" ? <Button variant="danger" loading={pending} onClick={() => lifecycle("archive")} disabled={dirty}>Archive</Button> : null}
      </div>
      <MediaAssetPicker open={Boolean(pickerField)} onClose={() => setPickerField(null)} onSelect={selectMedia} selectedId={pickerField && typeof payload[pickerField] === "string" ? String(payload[pickerField]) : null} title="Select website media" />
    </article>
  );
}

export function SiteContentEditor({ items }: { items: Item[] }) {
  return <div style={{ display: "grid", gap: "24px", minWidth: 0 }}>{items.map((item) => <EditorCard key={item.key} item={item} />)}</div>;
}
