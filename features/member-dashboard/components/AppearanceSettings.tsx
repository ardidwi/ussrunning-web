"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button, FormSection, Switch } from "@/components/ui";
import { saveAppearance } from "@/lib/member/appearance-actions";
import type { AppearancePreference, AppearanceSettings } from "@/lib/member/appearance-policy";

const options = [
  { value: "automatic", label: "Automatic", hint: "Follow the default appearance for your saved profile. You can choose either theme anytime." },
  { value: "classic", label: "Classic USS", hint: "The original USS look. Black, white and red." },
  { value: "her", label: "USS HER", hint: "In Bloom. Pink, florals and your own pace. Available to every member." },
] as const;

export function AppearanceSettingsForm({ settings }: { settings: AppearanceSettings }) {
  const [preference, setPreference] = useState<AppearancePreference>(settings.preference);
  const [cursor, setCursor] = useState(settings.cursorEffects);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof saveAppearance>> | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setResult(null);
    startTransition(async () => {
      try { setResult(await saveAppearance(form)); }
      catch { setResult("uncertain"); }
    });
  }

  return (
    <form id="appearance" className="uss-appearance-form" onSubmit={submit}>
      <FormSection title="Appearance" description="Your space, your style. Choose how MY USS looks. Your membership and race access stay the same.">
        <fieldset className="uss-appearance-themes" disabled={pending}>
          <legend className="uss-field-label">Theme</legend>
          {options.map(({ value, label, hint }) => (
            <label className="uss-appearance-choice" key={value}>
              <input type="radio" name="appearanceTheme" value={value} checked={preference === value}
                aria-labelledby={`appearance-${value}-label`} aria-describedby={`appearance-${value}-hint`}
                onChange={() => { setPreference(value); setResult(null); }} />
              <span>
                <strong id={`appearance-${value}-label`}>{label}</strong>
                <span id={`appearance-${value}-hint`} className="uss-field-hint">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Switch name="cursorEffects" label="Flower pointer and click sparkles" checked={cursor} disabled={pending}
          onChange={(event) => { setCursor(event.target.checked); setResult(null); }}
          hint="Desktop mouse only, in USS HER. Text fields keep their usual cursor. Effects are off on touch screens and when reduced motion is enabled." />
        {preference === "classic" &&
          <p className="uss-field-hint">Available in USS HER. Classic USS uses the standard cursor.</p>}
        <Button type="submit" loading={pending} loadingLabel="Saving appearance...">Save appearance</Button>
        {result === "saved" && <p className="uss-field-success" role="status">Appearance updated.</p>}
        {result === "failed" && <p className="uss-field-error" role="alert">We couldn&apos;t update your appearance. Try again.</p>}
        {result === "uncertain" && <p className="uss-field-error" role="alert">We couldn&apos;t confirm the change. Check your appearance settings before trying again.</p>}
      </FormSection>
    </form>
  );
}
