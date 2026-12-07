"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { eventReturnPath } from "@/lib/auth/return-path";
import { useRouter } from "next/navigation";
import { Button, Checkbox } from "@/components/ui";
import { profileIssueLabels } from "@/lib/member/contract";
import { updateOwnMemberProfile } from "@/lib/member/profile-actions";

/**
 * AUDIT-01 (migration 030): accounts that did not sign up through /join (for example a direct provider sign-up)
 * have no privacy acknowledgment, which uss.member_profile_missing now reports as `privacyConsent`. This step
 * records it through the existing audited owner path (member.privacy_consent.accepted); nothing is pre-ticked.
 */
export function OnboardingPrivacy({ version, update = updateOwnMemberProfile, completionHref }: {
  version: string;
  completionHref?: string;
  update?: typeof updateOwnMemberProfile;
}) {
  const router = useRouter();
  const lock = useRef(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    if (!checked) {
      setError("Tick the box to acknowledge the Privacy Policy before continuing.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await update({ expectedVersion: version, changes: { privacyConsent: true } });
      if (!result.ok) {
        setError(result.code === "CONFLICT"
          ? "Your profile changed. Reload the page and try again."
          : "Your acknowledgment could not be saved. Try again.");
        return;
      }
      if (result.data.completion.missingFields.length) router.refresh();
      else router.replace(eventReturnPath(completionHref) ?? "/dashboard/member-card");
    } catch {
      setError("Your acknowledgment could not be saved. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="uss-avatar-editor" onSubmit={save} noValidate>
      <p>We use your profile photo and contact details only to run USS membership and events. Please read the{" "}
        <Link href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link> before you continue.</p>
      <Checkbox id="onboarding-privacyConsent" name="privacyConsent" required checked={checked} disabled={busy}
        label={<>I acknowledge the <Link href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</>}
        hint={`${profileIssueLabels.privacyConsent} is recorded once and cannot be withdrawn through this form.`}
        error={error || undefined}
        onChange={e => { setChecked(e.target.checked); if (error) setError(""); }} />
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Acknowledge and continue"}</Button>
    </form>
  );
}
