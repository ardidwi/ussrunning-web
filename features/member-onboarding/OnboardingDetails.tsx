"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { eventReturnPath } from "@/lib/auth/return-path";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { FieldLabel } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { updateOwnMemberProfile } from "@/lib/member/profile-actions";
import type { MemberProfileDTO } from "@/lib/member/profile-types";

const fields = [
  { key: "fullName", label: "Full name", autoComplete: "name", type: "text" },
  { key: "phone", label: "Mobile number", autoComplete: "tel", type: "tel" },
  { key: "emergencyContactName", label: "Emergency contact name", autoComplete: "off", type: "text" },
  { key: "emergencyContactPhone", label: "Emergency contact number", autoComplete: "off", type: "tel" },
] as const;

type DetailsField = typeof fields[number]["key"];
type DetailsErrors = Partial<Record<DetailsField, string>>;

const fieldMessages: Record<DetailsField, string> = {
  fullName: "Enter your full name using at least two characters.",
  phone: "Enter a mobile number with 7 to 15 digits.",
  emergencyContactName: "Enter your emergency contactâ€™s name using at least two characters.",
  emergencyContactPhone: "Enter an emergency contact number with 7 to 15 digits.",
};

export function OnboardingDetails({ profile, update = updateOwnMemberProfile, onCompleted, completionHref }: {
  profile: Pick<MemberProfileDTO["profile"], DetailsField | "version">;
  update?: typeof updateOwnMemberProfile;
  onCompleted?: () => void;
  completionHref?: string;
}) {
  const router = useRouter();
  const eventPath = eventReturnPath(completionHref);
  const lock = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const focusAfterSubmit = useRef<DetailsField | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<DetailsErrors>({});
  const invalidFields = fields.filter(({ key }) => errors[key]);

  useEffect(() => {
    if (busy || !focusAfterSubmit.current) return;
    const input = form.current?.elements.namedItem(focusAfterSubmit.current);
    focusAfterSubmit.current = null;
    if (input instanceof HTMLInputElement) input.focus();
  }, [busy, errors]);

  function showErrors(next: DetailsErrors) {
    const first = fields.find(({ key }) => next[key]);
    if (!first) return false;
    focusAfterSubmit.current = first.key;
    setErrors(next);
    return true;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const values = new FormData(event.currentTarget);
    const changes = Object.fromEntries(fields.map(({ key }) => [key, String(values.get(key) ?? "").trim()]));
    const invalid: DetailsErrors = {};
    for (const { key, type } of fields) {
      const value = changes[key];
      const valid = type === "tel" ? /^\+?[0-9]{7,15}$/.test(value.replace(/[ ()-]/g, "")) : value.length >= 2;
      if (!valid) invalid[key] = fieldMessages[key];
    }
    setMessage("");
    if (showErrors(invalid)) return;

    lock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await update({ expectedVersion: profile.version, changes });
      if (!result.ok) {
        if (result.code === "PROFILE_VALIDATION_ERROR" && result.fieldErrors) {
          const invalid: DetailsErrors = {};
          for (const { key } of fields) if (result.fieldErrors[key]) invalid[key] = fieldMessages[key];
          if (showErrors(invalid)) return;
        }
        setMessage(result.code === "CONFLICT"
          ? "Your profile changed. Reload the page before saving again."
          : "Your details could not be saved. Check the fields and try again.");
        return;
      }
      if (result.data.completion.missingFields.length) router.refresh();
      else if (onCompleted) onCompleted();
      else router.replace(eventPath ?? "/dashboard/member-card");
    } catch {
      setMessage("Your details could not be saved. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form ref={form} className="uss-avatar-editor" method="post" onSubmit={save} noValidate>
      <div className="uss-onboarding-error-summary" data-visible={Boolean(invalidFields.length || message)}>
        <p role="alert">{invalidFields.length ? "Check the fields below." : message}</p>
        {invalidFields.length > 0 && (
          <ul>
            {invalidFields.map(({ key, label }) => (
              <li key={key}><a href={`#onboarding-${key}`}>{label}</a></li>
            ))}
          </ul>
        )}
      </div>
      <div className="uss-onboarding-fields">
        {fields.map(({ key, label, autoComplete, type }) => {
          const id = `onboarding-${key}`;
          const error = errors[key];
          return (
            <div className="uss-field" key={key}>
              <FieldLabel htmlFor={id} required>{label}</FieldLabel>
              <Input id={id} name={key} type={type} autoComplete={autoComplete}
                defaultValue={profile[key] ?? ""} maxLength={type === "tel" ? 40 : 120} required disabled={busy}
                aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
                onChange={() => setErrors((current) => current[key] ? { ...current, [key]: undefined } : current)} />
              {error && <p className="uss-field-error" id={`${id}-error`}>{error}</p>}
            </div>
          );
        })}
      </div>
      <Button type="submit" disabled={busy}>{busy ? "Saving details…" : eventPath ? "Save details and return to run" : "Save details and open card"}</Button>
    </form>
  );
}
