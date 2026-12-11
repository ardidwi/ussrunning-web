"use client";
import { redirectForReauth } from "@/lib/auth/reauth-redirect";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { saveEventCrewAssignment } from "@/lib/checkin/event-crew-actions";
import { localInputValue } from "../crew-expiry";

const errors: Record<string, string> = {
  CREW_ASSIGNMENT_CONFLICT: "The assignment changed. Refresh it before trying again.",
  CREW_ASSIGNMENT_INVALID: "Enter a valid expiry and a reason of at least five characters.",
  CREW_TARGET_INELIGIBLE: "This account must be active, verified and have the Event Crew role.",
  CREW_RUN_UNAVAILABLE: "This run is unavailable.",
  CREW_ASSIGNMENT_FORBIDDEN: "You cannot change this assignment.",
};

export function CrewAssignmentForm({ accountId, eventId, assignment, defaultExpiry = null }: {
  accountId: string; eventId: string; defaultExpiry?: string | null;
  assignment: { version: number; expiresAt: string | null; revokedAt: string | null; active: boolean };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const expiryRef = useRef<HTMLInputElement>(null);
  // Pre-fill after mount so the value uses the browser's time zone (avoids a server/client mismatch).
  useEffect(() => {
    if (defaultExpiry && expiryRef.current && !expiryRef.current.value) expiryRef.current.value = localInputValue(defaultExpiry);
  }, [defaultExpiry]);
  const operation = assignment.active ? "revoke" : "grant";

  return (
    <form onSubmit={async event => {
      event.preventDefault();
      if (lock.current || unconfirmed) return;
      const form = new FormData(event.currentTarget);
      const expiration = new Date(String(form.get("expiry") ?? ""));
      const reason = String(form.get("reason") ?? "");
      if (operation === "grant" && (!Number.isFinite(expiration.getTime()) || expiration.getTime() <= Date.now())) {
        setMessage("Choose a future expiry.");
        return;
      }
      lock.current = true;
      setBusy(true);
      setMessage("");
      try {
        const result = await saveEventCrewAssignment({
          accountId, eventId, version: assignment.version, operation, reason,
          expiresAt: operation === "grant" ? expiration.toISOString() : null,
        });
        if (result.ok) {
          setUnconfirmed(true);
          setMessage("Assignment saved. Refreshing…");
          router.refresh();
        } else {
          if (!redirectForReauth(result.code)) setMessage(errors[result.code] ?? "The assignment could not be changed.");
          if (result.code === "CREW_ASSIGNMENT_CONFLICT" || result.code === "SERVER_ERROR") setUnconfirmed(true);
        }
      } catch {
        setUnconfirmed(true);
        setMessage("The result is unconfirmed. Refresh the assignment before trying again.");
      } finally {
        lock.current = false;
        setBusy(false);
      }
    }}>
      <p>{assignment.active && assignment.expiresAt ? `Assigned until ${new Date(assignment.expiresAt).toISOString()}`
        : assignment.revokedAt ? "Assignment revoked." : assignment.version ? "Assignment expired." : "No assignment."}</p>
      {operation === "grant" && (
        <Field id="crew-expiry" label="Access expires (your local time)"
          hint={defaultExpiry ? "Suggested: 3 hours after check-in closes. You can change it." : "Choose when this crew member's access ends."}>
          <Input ref={expiryRef} id="crew-expiry" name="expiry" type="datetime-local" required />
        </Field>
      )}
      <Field id="crew-reason" label={operation === "grant" ? "Reason for access" : "Reason for revocation"}>
        <Textarea id="crew-reason" name="reason" required minLength={5} maxLength={500} />
      </Field>
      {operation === "grant" && (
        <p className="uss-crew-account-note">Assign each crew member on their own personal USS account. Never share a login: every check-in is recorded under the account that made it.</p>
      )}
      {message && <p role="status">{message}</p>}
      {unconfirmed
        ? <Button type="button" variant="secondary" onClick={() => window.location.reload()}>Refresh assignment</Button>
        : <Button type="submit" loading={busy} loadingLabel="Saving…" variant={operation === "revoke" ? "danger" : "primary"}>
            {operation === "revoke" ? "Revoke run access" : "Assign to run"}
          </Button>}
    </form>
  );
}
