"use client";
import Link from "next/link";
import { Checkbox, Field, FieldError, FormSection, Input, Select } from "@/components/ui";
import { PROFILE_POLICY } from "@/lib/member/profile-policy";
import type { ProfileDetails, ProfileIssueField } from "@/lib/member/contract";
// Display labels only; the submitted values stay the policy enums.
const GENDER_LABELS: Record<string, string> = { female: "Female", male: "Male", non_binary: "Non-binary", prefer_not_to_say: "Prefer not to say" };
export function MemberProfileDetailsFields({ details, onChange, disabled, errors, maximumBirthDate }: { details:ProfileDetails; onChange:(value:ProfileDetails)=>void; disabled:boolean; errors:Partial<Record<ProfileIssueField,string>>; maximumBirthDate?:string }) {
  return <>
    <FormSection title="PERSONAL DETAILS" description="Optional. Share only what you're happy to.">
      <div className="uss-member-fields">
        <Field id="profile-birthDate" label="Birth date" hint="Your date of birth." error={errors.birthDate}><Input name="birthDate" type="date" max={maximumBirthDate} value={details.birthDate} disabled={disabled} onChange={e=>onChange({...details,birthDate:e.target.value})} /></Field>
        <Field id="profile-gender" label="Gender" hint="Optional. Choose the option you prefer to share." error={errors.gender}><Select name="gender" value={details.gender} disabled={disabled} onChange={e=>onChange({...details,gender:e.target.value})}><option value="">Not specified</option>{PROFILE_POLICY.genderValues.map(value=><option key={value} value={value}>{GENDER_LABELS[value] ?? value}</option>)}</Select></Field>
        <Field id="profile-jerseySize" label="Jersey size" hint="Choose the jersey size that fits you." error={errors.jerseySize}><Select name="jerseySize" value={details.jerseySize} disabled={disabled} onChange={e=>onChange({...details,jerseySize:e.target.value})}><option value="">Not specified</option>{PROFILE_POLICY.jerseySizes.map(value=><option key={value}>{value}</option>)}</Select></Field>
      </div>
    </FormSection>
    <FormSection title="RUNNING PREFERENCES" description="Pick the days you like to run.">
      <div role="group" id="profile-runningPreferences" tabIndex={-1} aria-describedby="profile-runningPreferences-error" aria-label="Preferred running days" className="uss-member-day-choices">{PROFILE_POLICY.days.map(day=><Checkbox key={day} id={`profile-day-${day}`} label={day.toUpperCase()} checked={details.runningPreferences.days?.includes(day)??false} disabled={disabled} onChange={e=>onChange({...details,runningPreferences:{...details.runningPreferences,days:e.target.checked?[...(details.runningPreferences.days??[]),day]:(details.runningPreferences.days??[]).filter(value=>value!==day)}})} />)}</div>
      <FieldError id="profile-runningPreferences-error">{errors.runningPreferences}</FieldError>
    </FormSection>
    <FormSection title="PRIVACY & COMMUNICATION" description="Choose whether to hear from USS.">
      {details.privacyAccepted?<p>You&apos;ve acknowledged the Privacy Policy.</p>:<Checkbox name="privacyConsent" label={<>I acknowledge the <Link href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</>} hint="Please read the Privacy Policy before you continue." checked={details.privacyConsent===true} disabled={disabled} error={errors.privacyConsent} onChange={e=>onChange({...details,privacyConsent:e.target.checked})} />}
      <Checkbox name="marketingConsent" label="Receive marketing and community updates" hint="Optional. You can change this any time." checked={details.marketingConsent} disabled={disabled} error={errors.marketingConsent} onChange={e=>onChange({...details,marketingConsent:e.target.checked})} />
    </FormSection>
  </>;
}
