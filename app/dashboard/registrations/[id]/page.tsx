import { redirectIncompleteMember } from "@/features/member-onboarding/server";
import { readRunRegistration } from "@/features/event-pass/api/actions";
import { RunRegistrationScreen } from "@/features/event-pass/components/RunRegistrationScreen";
export const metadata = { title: "Run check-in — USS Running" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ eventId?: string }>;
}) {
  await redirectIncompleteMember();
  const { id } = await params,
    { eventId = "" } = await searchParams;
  const reference = { eventId, registrationId: id };
  const initial = await readRunRegistration(reference);
  return <RunRegistrationScreen reference={reference} initial={initial} />;
}
