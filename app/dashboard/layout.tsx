import type { ReactNode } from "react";
import MemberDashboardShell from "@/components/dashboard/MemberDashboardShell";
import { PermissionsProvider } from "@/features/permissions/Permissions";
import { loadPermissions } from "@/features/permissions/server";
import { signOut } from "@/lib/auth/flow-actions";
import { redirectWhenSessionEnded } from "@/lib/auth/signed-in";
import { raceNavigationVisible } from "@/lib/races/race-access";
import { loadMemberAppearance } from "@/lib/member/appearance-service";
import { herHandwriting } from "@/components/dashboard/her-font";
import "@/components/ui/her-tokens.css";
import "@/components/ui/her-pages.css";
import "@/components/ui/her-cursor.css";
import "@/components/ui/her-art.css";
import "@/components/dashboard/member-appearance.css";
import "@/components/dashboard/her-editorial.css";

export const dynamic = "force-dynamic";
export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  // P0b: an expired session goes to sign-in (and back here) instead of a member shell around an error.
  await redirectWhenSessionEnded();
  const [permissions, showRaces, appearance] = await Promise.all([
    loadPermissions(), raceNavigationVisible("race_journey"), loadMemberAppearance(),
  ]);
  return (
    <PermissionsProvider snapshot={permissions.ok ? permissions.data : null}>
      <MemberDashboardShell signOutAction={signOut} showRaces={showRaces}
        theme={appearance.theme} cursorEffects={appearance.cursorEffects}
        showAppearanceNotice={appearance.showNotice} staffAppearancePreview={appearance.staffPreview}
        herFontClassName={herHandwriting.variable}>
        {children}
      </MemberDashboardShell>
    </PermissionsProvider>
  );
}
