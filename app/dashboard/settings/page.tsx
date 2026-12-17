import MemberFeedback from "@/components/dashboard/MemberFeedback";
import { loadMember } from "@/lib/member/server";
import { getOwnDeletionStatus } from "@/lib/data-rights/data-rights-actions";
import { DataRightsSettings } from "@/features/member-dashboard/components/DataRightsSettings";
import { SignOutEverywhere } from "@/features/member-dashboard/components/SignOutEverywhere";
import { loadMemberAppearance } from "@/lib/member/appearance-service";
import { AppearanceSettingsForm } from "@/features/member-dashboard/components/AppearanceSettings";
import { PageTitle } from "@/components/dashboard/PageTitle";
export const metadata = { title: "Settings — USS Running" };
/**
 * Data-subject rights stay reachable for incomplete profiles: a member without a photo must still
 * be able to export or delete their data, so this page does not redirect to onboarding.
 */
export default async function Page() {
  const [result, status, appearance] = await Promise.all([loadMember(), getOwnDeletionStatus(), loadMemberAppearance()]);
  if (result.state === "error")
    return <MemberFeedback code={result.code} returnTo="/dashboard/settings" />;
  return (
    <>
      <PageTitle kicker="MY USS / SETTINGS" title="SETTINGS."
        her={{ title: "YOUR SPACE.", accent: "YOUR STYLE.", note: "Choose your look and manage your account." }} />
      <p className="uss-dashboard-note">Your contact details live in Profile. Here you can sign out on every device, take a copy of your data or ask us to delete your account.</p>
      {/* USS HER (mockup): Appearance and account side by side; Classic: display:contents, unchanged order. */}
      <div className="uss-her-layout uss-her-grid">
        {appearance.settings && <AppearanceSettingsForm settings={appearance.settings} />}
        <SignOutEverywhere />
      </div>
      <DataRightsSettings initial={status} />
    </>
  );
}
