"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { confirmAssignedAttendance, lookupAssignedParticipant, readAssignedAttendance } from "@/lib/checkin/event-crew-actions";
import type { CrewParticipant, CrewRun } from "@/lib/checkin/event-crew-types";
import { eventDate } from "@/features/event-registration/model";
import { parseMemberIdInput } from "@/lib/member/member-id-contract";
import { blockedCode, CORRECTED_ATTENDANCE_MESSAGE, memberCardShape, scanMessages } from "../model";
import CameraScanner from "./CameraScanner";

export function CrewScanner({ run }: { run: CrewRun }) {
  const [value, setValue] = useState("");
  const [credential, setCredential] = useState("");
  const [participant, setParticipant] = useState<CrewParticipant | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [accessLost, setAccessLost] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const inFlight = useRef(false);
  const result = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (participant) result.current?.focus();
  }, [participant]);

  function showFailure(code: string) {
    if (blockedCode(code)) {
      setParticipant(null);
      setCredential("");
      setValue("");
      setAccessLost(true);
      setMessage("Your access to this run ended. Return to the assigned runs.");
    } else if (code === "NOT_REGISTERED_FOR_EVENT") {
      setMessage("No participant matches this Member Card or USS ID for this run.");
    } else {
      setMessage(scanMessages[code as keyof typeof scanMessages] ?? "Check-in is unavailable. Contact the event lead.");
    }
  }

  async function lookup(text: string) {
    if (inFlight.current || participant || accessLost) return;
    const raw = text.trim();
    if (!memberCardShape(raw) && !parseMemberIdInput(raw)) {
      setMessage("Scan a USS Member Card or enter the runner's USS ID.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setPhotoFailed(false);
    try {
      const outcome = await lookupAssignedParticipant({ eventId: run.id, value: raw });
      if (outcome.ok) {
        setCredential(raw);
        setParticipant(outcome.data);
      } else showFailure(outcome.code);
    } catch {
      setMessage("The participant lookup is unavailable. Try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function attendance(readOnly: boolean) {
    if (!participant || inFlight.current || readOnly !== uncertain) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    const request = { eventId: run.id, value: credential };
    try {
      const outcome = readOnly
        ? await readAssignedAttendance(request)
        : await confirmAssignedAttendance(request, participant.registrationId);
      if (outcome.ok) {
        setParticipant({ ...participant, ...outcome.data });
        setUncertain(false);
        if (readOnly && !outcome.data.checkedInAt) setMessage(outcome.data.corrected ? CORRECTED_ATTENDANCE_MESSAGE : "No attendance was recorded.");
      } else if (outcome.code === "SERVER_ERROR" || outcome.code === "CONFLICT") {
        setUncertain(true);
        setMessage("We couldn't confirm the result. Check the attendance status before trying again.");
      } else {
        if (!readOnly && !blockedCode(outcome.code) && outcome.code !== "CHECK_IN_RATE_LIMITED") {
          setParticipant({ ...participant, eligible: false });
        }
        showFailure(outcome.code);
      }
    } catch {
      setUncertain(true);
      setMessage("We couldn't confirm the result. Check the attendance status before trying again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="uss-scanner">
      {!participant && !accessLost && (
        <div className="uss-scanner-grid">
          <CameraScanner enabled={!busy} onDecode={text => void lookup(text)} subject="USS Member Card" />
          <section className="uss-member-panel">
            <h2>Find a participant</h2>
            <form onSubmit={event => { event.preventDefault(); void lookup(value); }}>
              <Field id="crew-member-id" label="USS ID">
                <Input ref={input} value={value} onChange={event => setValue(event.target.value)}
                  disabled={busy} autoComplete="off" spellCheck={false} maxLength={80} />
              </Field>
              <Button type="submit" disabled={!value || busy} loading={busy} loadingLabel="Finding participant…">Find participant</Button>
            </form>
          </section>
        </div>
      )}
      {participant && (
        <section className={`uss-member-panel uss-scanner-result${participant.checkedInAt ? " is-success" : ""}`}>
          <div className="uss-card-identity">
            {participant.photo && !photoFailed
              ? <img className="uss-card-avatar" src={participant.photo.url} alt="Runner photo on file" width={84} height={84}
                  referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
              : <span className="uss-card-avatar uss-scanner-no-photo" role="img" aria-label="No photo available">?</span>}
            <div>
              <h2 ref={result} tabIndex={-1}>{participant.name}</h2>
              <p>{participant.memberId}</p>
            </div>
          </div>
          {!participant.checkedInAt && (!participant.photo || photoFailed) && <p>Photo unavailable. Verify the runner another way before checking them in.</p>}
          <p>Registration: {participant.registrationStatus[0].toUpperCase() + participant.registrationStatus.slice(1)}</p>
          {participant.corrected && <p role="status">{CORRECTED_ATTENDANCE_MESSAGE}</p>}
          {!participant.corrected && !participant.eligible && !participant.checkedInAt && <p>Check-in is unavailable for this registration.</p>}
          {participant.checkedInAt && <p role="status">Checked in {eventDate(participant.checkedInAt, run.timezone)}</p>}
          <div className="uss-admin-button-row">
            {uncertain
              ? <Button disabled={busy} onClick={() => void attendance(true)}>Check attendance status</Button>
              : participant.eligible && !participant.checkedInAt &&
                <Button disabled={busy} onClick={() => void attendance(false)}>Confirm check-in</Button>}
            {!uncertain &&
              <Button variant="secondary" disabled={busy} onClick={() => {
                setParticipant(null);
                setCredential("");
                setValue("");
                setMessage("");
                setTimeout(() => input.current?.focus(), 0);
              }}>Scan next</Button>}
          </div>
        </section>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
