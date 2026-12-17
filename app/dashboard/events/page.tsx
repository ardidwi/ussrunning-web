import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { loadRegistrationHistory } from "@/features/event-registration/api/server";
import { RegistrationHistory } from "@/features/event-registration/components/RegistrationHistory";
import { AttendanceHistory } from "@/features/member-dashboard/components/AttendanceHistory";
import { PageTitle } from "@/components/dashboard/PageTitle";
export const metadata = { title: "Registrations — USS Running" };
export default async function Page({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  await redirectIncompleteMember();
  const [initial, { before }] = await Promise.all([loadRegistrationHistory(), searchParams]);
  return (
    <>
      <PageTitle kicker="MY USS / EVENTS" title="YOUR" accent="RUNS."
        her={{ title: "GOOD MILES.", accent: "GOOD COMPANY.", note: "Find a run or view your registration history." }} />
      <div className="uss-member-panel uss-her-card-surface">
        <RegistrationHistory key={JSON.stringify(initial)} initial={initial} />
      </div>
      <AttendanceHistory before={before} />
    </>
  );
}
