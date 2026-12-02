import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { loadRegistrationHistory } from "@/features/event-registration/api/server";
import { RegistrationHistory } from "@/features/event-registration/components/RegistrationHistory";
import { AttendanceHistory } from "@/features/member-dashboard/components/AttendanceHistory";
export const metadata = { title: "Registrations — USS Running" };
export default async function Page({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  await redirectIncompleteMember();
  const [initial, { before }] = await Promise.all([loadRegistrationHistory(), searchParams]);
  return (
    <>
      <p className="uss-member-kicker">MY USS / EVENTS</p>
      <h1>YOUR RUNS.</h1>
      <div className="uss-member-panel">
        <RegistrationHistory key={JSON.stringify(initial)} initial={initial} />
      </div>
      <AttendanceHistory before={before} />
    </>
  );
}
