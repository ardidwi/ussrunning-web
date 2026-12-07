"use client";
import { Button, LinkButton } from "@/components/ui";
import { ServiceFeedback } from "@/features/shared/ServiceFeedback";
import { safeReturnPath } from "@/lib/auth/return-path";
import { registrationMessages } from "../model";
export function RegistrationFeedback({
  code,
  retry,
  returnTo = "/dashboard/events",
}: {
  code: string;
  retry?: () => void;
  returnTo?: string;
}) {
  // P0b: on a public run page a visitor without a session is asked to sign in (and comes back to this run),
  // not told their session expired. The registration API stays the authority on who may register.
  if (code === "UNAUTHENTICATED" && returnTo.startsWith("/runs/")) {
    const back = encodeURIComponent(safeReturnPath(returnTo));
    return (
      <div className="uss-registration-feedback" role="status">
        <p>Sign in to your USS account to register for this run.</p>
        <LinkButton href={`/login?returnTo=${back}`}>Sign in to register</LinkButton>
        <LinkButton href={`/join?returnTo=${back}`} variant="text">
          New to USS? Create your USS ID
        </LinkButton>
      </div>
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
          Try again
        </Button>
      )}
    </div>
  );
}
