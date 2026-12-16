"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, LinkButton, PageLoading, Skeleton } from "@/components/ui";
import type { PublicEventDTO } from "@/lib/events/event-types";
import { memberCardHref } from "@/features/event-pass/model";
import { UPCOMING_EVENT_STATES } from "@/lib/events/event-policy";
import { readHistory, registerForEvent } from "../api/actions";
import {
  restrictedAccount,
  uncertainResult,
  type HistoryResult,
  type MutationResult,
} from "../model";
import { RegistrationFeedback } from "./RegistrationFeedback";
import { RegistrationList } from "./RegistrationList";
const WAITLIST_NOTE = "You're on the waitlist. A place is not confirmed.";
export function EventRegistration({
  event,
  initial,
  adapter = { register: registerForEvent, read: readHistory },
}: {
  event: PublicEventDTO;
  initial: HistoryResult;
  adapter?: { register: typeof registerForEvent; read: typeof readHistory };
}) {
  const [result, setResult] = useState(initial),
    [phase, setPhase] = useState<"idle" | "registering" | "loading">("idle"),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null),
    // True after an attempt we could not confirm, until a fresh read of the saved registration succeeds.
    [unconfirmed, setUnconfirmed] = useState(false);
  const lock = useRef(false),
    router = useRouter(),
    existing = result.ok ? result.data.items[0] : undefined,
    // A finished or cancelled run gets no check-in or waitlist call to action.
    upcoming = UPCOMING_EVENT_STATES.includes(event.status);
  async function request(kind: "register" | "reload") {
    if (lock.current) return;
    lock.current = true;
    setPhase(kind === "register" ? "registering" : "loading");
    setError(null);
    setNotice(null);
    try {
      if (kind === "reload") setResult(await adapter.read(null, event.id));
      else {
        const response: MutationResult = await adapter.register(event.id);
        if (response.ok) {
          setResult({
            ok: true,
            data: { items: [response.data], nextCursor: null },
          });
          setNotice(
            response.data.status === "confirmed"
              ? "Your registration is confirmed."
              : WAITLIST_NOTE,
          );
          router.refresh();
        } else if (uncertainResult(response.code)) {
          await reconcile();
        } else {
          setError(response.code);
          if (restrictedAccount(response.code)) setResult(response);
        }
      }
    } catch {
      if (kind === "reload") setResult({ ok: false, code: "NETWORK_ERROR" });
      else await reconcile();
    } finally {
      lock.current = false;
      setPhase("idle");
    }
  }
  /**
   * The register request may have been saved even though no answer came back. Read the saved registration before
   * offering Register again; the server also never creates a second registration for the same run.
   */
  async function reconcile() {
    setError("RESULT_UNCERTAIN");
    setUnconfirmed(true);
    try {
      const fresh = await adapter.read(null, event.id);
      if (fresh.ok) {
        setResult(fresh);
        setUnconfirmed(false);
        router.refresh();
      }
    } catch {
      // Still unconfirmed: Register stays hidden; "Check my status" reads again.
    }
  }
  async function checkStatus() {
    if (lock.current) return;
    lock.current = true;
    setPhase("registering");
    try {
      await reconcile();
    } finally {
      lock.current = false;
      setPhase("idle");
    }
  }
  const returnTo = `/runs/${encodeURIComponent(event.slug)}`;
  if (phase === "loading")
    return (
      <PageLoading label="Checking registration">
        <Skeleton height="16rem" />
      </PageLoading>
    );
  if (!result.ok)
    return (
      <RegistrationFeedback
        code={result.code}
        retry={() => request("reload")}
        returnTo={returnTo}
      />
    );
  return (
    <section className="uss-registration-panel" aria-label="Event registration">
      <h2>Your registration</h2>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <RegistrationFeedback
          code={error}
          retry={error === "RESULT_UNCERTAIN" ? (unconfirmed ? () => void checkStatus() : undefined) : () => request("reload")}
          retryLabel={error === "RESULT_UNCERTAIN" ? "Check my status" : undefined}
          returnTo={returnTo}
        />
      )}
      {existing && <RegistrationList items={[existing]} />}
      {!unconfirmed && upcoming && existing?.status === "confirmed" && (
        <>
          <p>You&apos;re in. Check in with your permanent Member Card.</p>
          <LinkButton href={memberCardHref}>Show Member Card</LinkButton>
        </>
      )}
      {!unconfirmed && upcoming && existing?.status === "waitlisted" && !notice && <p>{WAITLIST_NOTE}</p>}
      {unconfirmed ? null : event.status === "registration_open" &&
      (!existing || existing.status === "cancelled") ? (
        <>
          <p>
            Request a place. You&apos;ll see straight away whether it is confirmed or on the waitlist.
          </p>
          <Button
            loading={phase === "registering"}
            disabled={phase !== "idle"}
            loadingLabel="Joining…"
            onClick={() => request("register")}
          >
            Join this run
          </Button>
        </>
      ) : !existing ? (
        <p>Registration is not open for this event.</p>
      ) : null}
      <div className="uss-registration-actions">
        <LinkButton href="/dashboard/events" variant="text">
          Manage registrations
        </LinkButton>
      </div>
    </section>
  );
}
