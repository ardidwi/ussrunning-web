"use client";
import { Button, LinkButton } from "@/components/ui";
import { ServiceFeedback } from "@/features/shared/ServiceFeedback";
import { eventReturnPath } from "@/lib/auth/return-path";
import { registrationMessages } from "../model";
export function RegistrationFeedback({
  code,
  retry,
  retryLabel = "Try again",
  returnTo = "/dashboard/events",
}: {
  code: string;
  retry?: () => void;
  retryLabel?: string;
  returnTo?: string;
}) {
  const eventPath = eventReturnPath(returnTo);
  if (code === "UNAUTHENTICATED" && eventPath) {
    const intent = encodeURIComponent(eventPath);
    return (
      <section className="uss-registration-panel" aria-label="Join this run">
        <h2>Join this run</h2>
        <p>Sign in with your USS ID or create a free membership to register.</p>
        <LinkButton href={`/login?returnTo=${intent}`}>Sign in to join</LinkButton>
        <LinkButton href={`/join?returnTo=${intent}`} variant="secondary">Create a USS ID</LinkButton>
      </section>
    );
  }
  const message = registrationMessages[code];
  if (!message)
    return <ServiceFeedback code={code} retry={retry} returnTo={returnTo} />;
  return (
    <div className="uss-registration-feedback" role="alert">
      <p>{message}</p>
      {retry && (
        <Button variant="secondary" onClick={retry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
