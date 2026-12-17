import { HerCopy } from "@/components/dashboard/member-theme";
import { Badge, LinkButton } from "@/components/ui";
import {
  eventDate,
  registrationLabels,
} from "@/features/event-registration/model";
import {
  memberCardHref,
  passPath,
  type PassReference,
  type PassScreenResult,
} from "../model";
import { PassFeedback } from "./PassFeedback";
/**
 * The member's registration for one run. Check-in uses the permanent Member Card (scanned or typed as the USS ID);
 * a confirmed registration is still required. No per-event credential is shown or serialized.
 */
export function RunRegistrationScreen({
  reference,
  initial,
}: {
  reference: PassReference;
  initial: PassScreenResult;
}) {
  if (!initial.ok)
    return <PassFeedback code={initial.code} returnTo={passPath(reference)} />;
  const { registration } = initial.data;
  const confirmed =
    registration.status === "confirmed" && !registration.cancelledAt;
  return (
    <section className="uss-event-pass" aria-label="Run registration">
      <div className="uss-pass-paper">
        <header>
          <p className="uss-member-kicker">
            USS RUNNING / RUN CHECK-IN
            <span className="uss-her-only uss-her-sticker" aria-hidden="true">HER EDITION ✦</span>
          </p>
          <HerCopy classic={<h1>{registration.event.title}</h1>}
            her={<><h1 className="uss-her-headline">YOUR RUN <span className="uss-her-headline-accent">DETAILS.</span></h1>
              <h2 className="uss-her-hero-title uss-her-race-name">{registration.event.title}</h2>
              <p className="uss-her-note">Your registration for this run.</p></>} />
        </header>
        <dl>
          <div>
            <dt>Run</dt>
            <dd>
              <time dateTime={registration.event.startsAt}>
                {eventDate(
                  registration.event.startsAt,
                  registration.event.timezone,
                )}
              </time>
            </dd>
          </div>
          <div>
            <dt>Registration</dt>
            <dd role="status">
              <Badge tone={confirmed ? "success" : "warning"}>
                {registrationLabels[registration.status]}
              </Badge>
            </dd>
          </div>
        </dl>
        {confirmed ? (
          <>
            <h2>Show your Member Card at check-in.</h2>
            <p>
              Your USS Member Card is your check-in for every run. Staff scan
              it, or type your USS ID, and confirm your registration for this
              run.
            </p>
            <LinkButton href={memberCardHref}>Open Member Card</LinkButton>
          </>
        ) : (
          <p role="status">
            {registration.status === "waitlisted"
              ? "You're on the waitlist. You can check in only after your place is confirmed."
              : registration.status === "cancelled"
                ? "This registration is cancelled, so you can't check in to this run."
                : "This registration isn't confirmed, so you can't check in to this run."}
          </p>
        )}
      </div>
      <div className="uss-registration-actions">
        <LinkButton href="/dashboard/events" variant="text">
          Registration history
        </LinkButton>
      </div>
    </section>
  );
}
