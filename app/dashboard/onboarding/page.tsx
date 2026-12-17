import { HerCopy } from "@/components/dashboard/member-theme";
import { eventReturnPath, onboardingHref } from "@/lib/auth/return-path";
import { redirect } from "next/navigation";
import { AvatarEditor } from "@/features/member-onboarding/AvatarEditor";
import { OnboardingDetails } from "@/features/member-onboarding/OnboardingDetails";
import { OnboardingPrivacy } from "@/features/member-onboarding/OnboardingPrivacy";
import { loadOnboarding } from "@/features/member-onboarding/server";
import { ServiceFeedback } from "@/features/shared/ServiceFeedback";
import { profileIssueLabels } from "@/lib/member/contract";

export const metadata = { title: "Set up your membership — USS Running" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const eventPath = eventReturnPath((await searchParams).returnTo);
  const completionHref = eventPath ?? "/dashboard/member-card";
  const result = await loadOnboarding();
  if (!result.ok) return <ServiceFeedback code={result.code} returnTo={onboardingHref(eventPath)} />;
  const { account, profile, completion } = result.data;
  if (!completion.missingFields.length) redirect(completionHref);
  // AUDIT-01 (030): the privacy acknowledgment comes first because photo processing requires it.
  const needsPrivacy = completion.missingFields.includes("privacyConsent");
  const needsPhoto = completion.missingFields.includes("avatar");
  // Fixed numbering (P0): 1 Privacy, 2 Photo, 3 Contact. A step already done (e.g. privacy accepted at signup) is
  // skipped, but the remaining steps keep their numbers so the counter never jumps backwards.
  const heading = needsPrivacy ? `1 of 3 · ${profileIssueLabels.privacyConsent}`
    : needsPhoto ? "2 of 3 · Add a profile photo" : "3 of 3 · Add your contact details";
  return (
    <>
      <header className="uss-member-intro">
        <p className="uss-her-only uss-member-kicker" aria-hidden="true">
          MY USS / WELCOME <span className="uss-her-sticker">HER EDITION ✦</span>
        </p>
        <HerCopy classic={<h1 className="uss-her-headline">Set up <span className="uss-her-headline-accent">your membership.</span></h1>}
          her={<h1 className="uss-her-headline">SET UP YOUR <span className="uss-her-headline-accent">MEMBERSHIP.</span></h1>} />
        <p>Complete your profile to open your Member Card and RSVP to USS events. You can come back anytime.</p>
        {eventPath && <p role="status">After setup, you will return to your selected run. Your place is not reserved yet.</p>}
      </header>
      <section className="uss-member-panel" aria-labelledby="onboarding-step">
        <h2 id="onboarding-step">{heading}</h2>
        {needsPrivacy ? <OnboardingPrivacy key={profile.version} version={profile.version} completionHref={completionHref} /> : needsPhoto ? (
          <>
            <p>Use a clear photo of your face so USS staff can confirm your identity when you show your Member Card.</p>
            {profile.avatarStatus === "rejected" && <p role="status">Your photo needs replacing. {profile.avatarRejectionReason}</p>}
            <AvatarEditor key={profile.version} photo={profile.avatar} name={profile.fullName ?? account.memberId} version={profile.version} />
          </>
        ) : <OnboardingDetails key={profile.version} completionHref={completionHref} profile={{ fullName: profile.fullName, phone: profile.phone,
          emergencyContactName: profile.emergencyContactName, emergencyContactPhone: profile.emergencyContactPhone,
          version: profile.version }} />}
      </section>
    </>
  );
}
