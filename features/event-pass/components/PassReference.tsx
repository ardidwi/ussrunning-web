"use client";
import MemberDashboardShell from "@/components/dashboard/MemberDashboardShell";
import { PageLoading, Skeleton } from "@/components/ui";
import type { RegistrationDTO } from "@/lib/registrations/registration-types";
import { RunRegistrationScreen } from "./RunRegistrationScreen";
import { PassEntry } from "./PassEntry";
import { DashboardRegistrations } from "@/features/event-registration/components/DashboardRegistrations";
import { RegistrationHistory } from "@/features/event-registration/components/RegistrationHistory";
import type { PassScreenResult } from "../model";

/** Development-only fictional run registration views. Check-in uses the Member Card; no credential exists here. */
export default function PassReference({ scenario }: { scenario: string }) {
  if (process.env.NODE_ENV !== "development") return null;
  const reference = {
    eventId: "11111111-1111-4111-8111-111111111111",
    registrationId: "22222222-2222-4222-8222-222222222222",
  };
  const registration: RegistrationDTO = {
    id: reference.registrationId,
    event: {
      id: reference.eventId,
      slug: "preview-run",
      title:
        scenario === "long"
          ? "A fictional event with an intentionally long editorial title for narrow screens and high zoom"
          : "Preview Community Run",
      startsAt: "2035-10-12T00:00:00Z",
      timezone: "Asia/Jakarta",
      status: "registration_open",
    },
    status:
      scenario === "waitlisted"
        ? "waitlisted"
        : scenario === "cancelled"
          ? "cancelled"
          : "confirmed",
    registeredAt: "2035-10-01T00:00:00Z",
    updatedAt: "2035-10-01T00:00:00Z",
    cancelledAt: scenario === "cancelled" ? "2035-10-02T00:00:00Z" : null,
    version: "a".repeat(64),
  };
  const failures = {
    missing: "REGISTRATION_NOT_FOUND",
    network: "NETWORK_ERROR",
    unauthenticated: "UNAUTHENTICATED",
    pending: "EMAIL_NOT_VERIFIED",
    suspended: "ACCOUNT_SUSPENDED",
    deactivated: "ACCOUNT_DEACTIVATED",
    denied: "INSUFFICIENT_PERMISSION",
  } as const;
  const code = failures[scenario as keyof typeof failures];
  const initial: PassScreenResult = code
    ? { ok: false, code }
    : { ok: true, data: { registration } };
  const history = {
    ok: true as const,
    data: { items: [registration], nextCursor: null },
  };
  return (
    <MemberDashboardShell>
      <p>Development-only fictional registration. Not valid for admission.</p>
      {scenario === "loading" ? (
        <PageLoading label="Loading registration">
          <Skeleton height="28rem" />
        </PageLoading>
      ) : scenario === "dashboard" ? (
        <DashboardRegistrations initial={history} adapter={async () => history} />
      ) : scenario === "history" ? (
        <RegistrationHistory
          initial={history}
          adapter={{
            read: async () => history,
            cancel: async () => ({
              ok: false,
              code: "REGISTRATION_UNAVAILABLE",
            }),
          }}
        />
      ) : scenario === "entry" ? (
        <PassEntry />
      ) : (
        <RunRegistrationScreen reference={reference} initial={initial} />
      )}
    </MemberDashboardShell>
  );
}
