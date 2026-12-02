import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { loadDashboard } from "@/features/member-dashboard/api/server";
import { DashboardScreen } from "@/features/member-dashboard/components/DashboardScreen";
import { loadRegistrationHistory } from "@/features/event-registration/api/server";
import { readMemberDashboardSummary, type MemberDashboardSummary } from "@/lib/member/dashboard-summary";
export const metadata = { title: "MY USS — USS Running" };
async function loadSummary(): Promise<MemberDashboardSummary | undefined> {
  // Lifecycle/authorization failures are surfaced by loadDashboard; the summary then stays absent.
  try { return await readMemberDashboardSummary(); } catch { return undefined; }
}
export default async function DashboardPage() {
  await redirectIncompleteMember();
  const [initial, registrations, summary] = await Promise.all([
    loadDashboard(),
    loadRegistrationHistory(),
    loadSummary(),
  ]);
  return (
    <DashboardScreen
      key={JSON.stringify({ initial, registrations, summary })}
      initial={initial}
      registrations={registrations}
      summary={summary}
    />
  );
}
