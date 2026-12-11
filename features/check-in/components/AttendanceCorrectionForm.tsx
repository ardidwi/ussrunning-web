"use client";
import { redirectForReauth } from "@/lib/auth/reauth-redirect";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { saveAttendanceCorrection } from "@/lib/checkin/attendance-correction-actions";
import type { AttendanceState } from "@/lib/checkin/attendance-correction-types";
import { localInputValue } from "../crew-expiry";

const errors: Record<string, string> = {
  CORRECTION_INVALID: "Enter a reason of 5 to 500 characters (no < or >).",
  CORRECTION_FORBIDDEN: "Only active super admins can correct attendance.",
  CORRECTION_NOT_OPEN: "Check-in for this run has not opened yet.",
  CORRECTION_TIME_OUTSIDE_WINDOW: "The attended time must be inside the run's check-in window and not in the future.",
  CORRECTION_TIME_NOT_APPLICABLE: "A time can only be given when recording a missing attendance.",
  CORRECTION_NOT_ATTENDED: "This participant is not marked as attended. Refresh and try again.",
  CORRECTION_ALREADY_ATTENDED: "This participant is already marked as attended. Refresh and try again.",
  CORRECTION_REGISTRATION_INELIGIBLE: "Only confirmed registrations can be marked as attended.",
  CORRECTION_REGISTRATION_UNAVAILABLE: "This registration is unavailable.",
  CORRECTION_RUN_UNAVAILABLE: "This run is unavailable.",
};

export function AttendanceCorrectionForm({ eventId, registrationId, state, canRecordNew, window: checkInWindow }: {
  eventId: string; registrationId: string; state: AttendanceState; canRecordNew: boolean;
  window: { opensAt: string | null; closesAt: string | null };
}) {
  const router = useRouter();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const operation = state === "attended" ? "void" : "attend";
  if (operation === "attend" && state === "not_attended" && !canRecordNew)
    return <p>Only confirmed registrations can be marked as attended.</p>;
  const label = state === "attended" ? "Mark as not attended" : state === "corrected" ? "Restore attendance" : "Mark as attended";
  const latest = [checkInWindow.closesAt, new Date().toISOString()].filter(Boolean).sort()[0]!;

  return (
    <form onSubmit={async event => {
      event.preventDefault();
      if (lock.current || done) return;
      const form = new FormData(event.currentTarget);
      const local = String(form.get("attendedAt") ?? "");
      lock.current = true; setBusy(true); setMessage("");
      try {
        const result = await saveAttendanceCorrection({
          eventId, registrationId, operation, reason: String(form.get("reason") ?? ""),
          attendedAt: local ? new Date(local).toISOString() : null,
        });
        if (result.ok) { setDone(true); setMessage("Correction saved and audited. Refreshing…"); router.refresh(); }
        else if (!redirectForReauth(result.code)) setMessage(errors[result.code] ?? "The correction could not be saved. Refresh before trying again.");
      } catch {
        setDone(true);
        setMessage("The result is unconfirmed. Refresh to see the current attendance before trying again.");
      } finally { lock.current = false; setBusy(false); }
    }}>
      {state === "attended" && <p>Use this for a wrong member scanned or someone who did not run. The original check-in is kept and marked corrected.</p>}
      {state === "corrected" && <p>Restores the original check-in with its original time.</p>}
      {state === "not_attended" && (
        <Field id="correction-attended-at" label="Attended at (optional, your local time)"
          hint="From a paper list, if known. Must be inside the check-in window. Leave empty to use the time you save this; it will show as “recorded at”.">
          <Input id="correction-attended-at" name="attendedAt" type="datetime-local"
            min={checkInWindow.opensAt ? localInputValue(checkInWindow.opensAt) : undefined} max={localInputValue(latest)} />
        </Field>
      )}
      <Field id="correction-reason" label="Reason">
        <Textarea id="correction-reason" name="reason" required minLength={5} maxLength={500}
          placeholder={state === "not_attended" ? "e.g. offline - recorded manually by crew" : undefined} />
      </Field>
      {message && <p role="status">{message}</p>}
      {done
        ? <Button type="button" variant="secondary" onClick={() => window.location.reload()}>Refresh</Button>
        : <Button type="submit" loading={busy} loadingLabel="Saving…" variant={operation === "void" ? "danger" : "primary"}>{label}</Button>}
    </form>
  );
}
