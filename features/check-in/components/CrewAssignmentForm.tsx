"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { saveEventCrewAssignment } from "@/lib/checkin/event-crew-actions";

const errors: Record<string, string> = {
  CREW_ASSIGNMENT_CONFLICT: "The assignment changed. Refresh it before trying again.",
  CREW_ASSIGNMENT_INVALID: "Enter a valid expiry and a reason of at least five characters.",
  CREW_TARGET_INELIGIBLE: "This account must be active, verified and have the Event Crew role.",
  CREW_RUN_UNAVAILABLE: "This run is unavailable.",
  CREW_ASSIGNMENT_FORBIDDEN: "You cannot change this assignment.",
};

export function CrewAssignmentForm({ accountId, eventId, assignment }: {
  accountId: string; eventId: string;
  assignment: { version: number; expiresAt: string | null; revokedAt: string | null; active: boolean };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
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
          setMessage("Assignment saved. Refreshingâ€¦");
          router.refresh();
        } else {
          setMessage(errors[result.code] ?? "The assignment could not be changed.");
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
        <Field id="crew-expiry" label="Access expires (your local time)">
          <Input id="crew-expiry" name="expiry" type="datetime-local" required />
        </Field>
      )}
      <Field id="crew-reason" label={operation === "grant" ? "Reason for access" : "Reason for revocation"}>
        <Textarea id="crew-reason" name="reason" required minLength={5} maxLength={500} />
      </Field>
      {message && <p role="status">{message}</p>}
      {unconfirmed
        ? <Button type="button" variant="secondary" onClick={() => window.location.reload()}>Refresh assignment</Button>
        : <Button type="submit" loading={busy} loadingLabel="Savingâ€¦" variant={operation === "revoke" ? "danger" : "primary"}>
            {operation === "revoke" ? "Revoke run access" : "Assign to run"}
          </Button>}
    </form>
  );
}
