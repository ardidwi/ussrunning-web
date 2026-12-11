"use client";
import { useEffect, useRef, useState } from "react";
import type { AttendanceStatusResult } from "@/lib/checkin/check-in-types";
import type { AvatarDTO } from "@/lib/member/profile-types";
import { Button, LinkButton } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { ServiceFeedback } from "@/features/shared/ServiceFeedback";
import { EmptyState } from "@/components/ui/EmptyState";
import { eventDate } from "@/features/event-registration/model";
import { readAttendanceStatus, readScannerContext, submitCheckIn, submitWalkIn } from "../api/actions";
import {
  blockedCode,
  checkInHref,
  scanShape,
  retrySeconds,
  scanLatch,
  scanMessages,
  scopedResult,
  uncertainScan,
  type ContextResult,
  type ScannerResult,
  CORRECTED_ATTENDANCE_MESSAGE,
} from "../model";
import CameraScanner from "./CameraScanner";
import { PhotoStatus, PhotoVerifiedMark } from "@/features/member-card/components/PhotoStatus";
export type ScannerAdapter = {
  read: typeof readScannerContext;
  scan: typeof submitCheckIn;
  status?: typeof readAttendanceStatus;
  /** Walk-in (migration 033); optional so reference adapters without it never show the button. */
  walkIn?: typeof submitWalkIn;
};
const production: ScannerAdapter = {
  read: readScannerContext,
  scan: submitCheckIn,
  status: readAttendanceStatus,
  walkIn: submitWalkIn,
};
/** Falls back to the explicit "no photo" mark when the signed URL is rejected or has expired. */
function CheckInPhoto({ photo, verified }: { photo: AvatarDTO | null; verified: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!photo || failed)
    return <span className="uss-card-avatar uss-scanner-no-photo" role="img" aria-label="No photo available">?</span>;
  return (
    <span className="uss-card-avatar uss-scanner-photo">
      <img src={photo.url} alt="Runner photo on file" width={84} height={84}
        referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      {verified && <PhotoVerifiedMark />}
    </span>
  );
}

export default function ScannerScreen({
  eventId,
  initial,
  adapter = production,
}: {
  eventId: string;
  initial: ContextResult;
  adapter?: ScannerAdapter;
}) {
  const [context, setContext] = useState(initial),
    [phase, setPhase] = useState<
      "idle" | "submitting" | "reconciling" | "result" | "refreshing"
    >("idle"),
    [result, setResult] = useState<ScannerResult | null>(null),
    [status, setStatus] = useState<AttendanceStatusResult | null>(null),
    [lastAction, setLastAction] = useState<"scan" | "walk-in">("scan"),
    [value, setValue] = useState(""),
    [wait, setWait] = useState(0),
    // The last scanned Member Card / USS ID, kept only until "Scan next" (walk-in confirm and Check status).
    [lastScan, setLastScan] = useState("");
  const lock = useRef(scanLatch()),
    pending = useRef(false),
    mounted = useRef(true),
    resultRef = useRef<HTMLDivElement>(null),
    inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  useEffect(() => {
    if (phase === "result") resultRef.current?.focus();
  }, [phase]);
  async function scan(payload: string) {
    if (!context.ok || phase !== "idle" || !lock.current.take()) return;
    setValue("");
    setLastScan(payload.trim());
    setLastAction("scan");
    await submit(() => scanShape(payload) ? adapter.scan(eventId, payload.trim()) : null);
  }
  /** Staff confirmed the walk-in; the server re-checks the setting, capacity and window before adding anyone. */
  async function addWalkIn() {
    const walkIn = adapter.walkIn;
    if (!walkIn || !lastScan || phase !== "result" || pending.current) return;
    setLastAction("walk-in");
    await submit(() => walkIn(eventId, lastScan));
  }
  async function checkStatus() {
    const read = adapter.status;
    if (!read || !lastScan || phase !== "result" || wait || pending.current) return;
    pending.current = true;
    setPhase("reconciling");
    let outcome: AttendanceStatusResult;
    try {
      const response = await read(eventId, lastScan);
      outcome = response.ok && response.eventId !== eventId
        ? { ok: false, code: "SERVER_ERROR" }
        : response;
    } catch {
      outcome = { ok: false, code: "SERVER_ERROR" };
    } finally {
      pending.current = false;
    }
    if (!mounted.current) return;
    setStatus(outcome);
    setWait(outcome.ok ? 0 : retrySeconds(outcome));
    setPhase("result");
  }
  async function submit(run: () => Promise<ScannerResult> | null) {
    if (pending.current) return;
    pending.current = true;
    setPhase("submitting");
    setResult(null);
    setStatus(null);
    let outcome: ScannerResult;
    try {
      const request = run();
      outcome = request ? scopedResult(await request, eventId) : { ok: false, code: "MEMBER_BARCODE_INVALID" };
    } catch {
      outcome = { ok: false, code: "NETWORK_ERROR" };
    } finally {
      pending.current = false;
    }
    if (!mounted.current) return;
    setResult(outcome);
    setWait(retrySeconds(outcome));
    setPhase("result");
  }
  async function refresh() {
    if (!lock.current.take()) return;
    setPhase("refreshing");
    setResult(null);
    setContext({ ok: false, code: "LOADING" });
    try {
      const next = await adapter.read(eventId);
      if (mounted.current) setContext(next);
    } catch {
      if (mounted.current) setContext({ ok: false, code: "NETWORK_ERROR" });
    } finally {
      if (mounted.current) {
        setPhase("idle");
        lock.current.release();
      }
    }
  }
  if (phase === "refreshing")
    return <p role="status">Checking crew access and event…</p>;
  if (
    !context.ok &&
    ["EVENT_NOT_FOUND", "EVENT_VALIDATION_ERROR"].includes(context.code)
  )
    return (
      <EmptyState
        title="Event unavailable."
        description="Choose an available event before scanning."
        action={
          <LinkButton href={checkInHref()}>Choose event</LinkButton>
        }
      />
    );
  if (!context.ok)
    return (
      <ServiceFeedback
        code={context.code}
        retry={() => void refresh()}
        returnTo={checkInHref(eventId)}
      />
    );
  const event = context.data;
  const attendance = status?.ok ? status.attendance : null;
  const confirmed = attendance?.state === "checked_in";
  const walkInSaved = result && !result.ok && "walkInSaved" in result && result.walkInSaved;
  const uncertain = result && !result.ok && (walkInSaved || uncertainScan(result.code));
  const restricted = status && !status.ok && blockedCode(status.code) ? status.code
    : result && !result.ok && blockedCode(result.code) ? result.code : null;
  const retryScan = attendance?.state === "not_checked_in" && attendance.retryAllowed;
  const offerWalkIn = attendance?.state === "not_registered" && attendance.walkInOffered;
  const statusTitle = attendance?.state === "checked_in" ? "Checked in"
    : attendance?.state === "corrected" ? "Attendance corrected"
    : attendance?.state === "not_checked_in" ? "Not checked in"
    : attendance?.state === "not_registered" ? "Not registered for this run" : null;
  return (
    <div className="uss-scanner">
      <header className="uss-member-panel">
        <p className="uss-member-kicker">CREW / EVENT CHECK-IN</p>
        <h1>{event.title}</h1>
        <p>{eventDate(event.startsAt, event.timezone)}</p>
        <p>
          Event status: {event.status.replaceAll("_", " ")}. Check-in
          availability is confirmed by the server when you scan.
        </p>
        <LinkButton variant="text" href={checkInHref()}>
          Change event
        </LinkButton>
      </header>
      {phase === "reconciling" && <p role="status">Checking attendance status…</p>}
      {phase === "result" && result ? (
        <div
          ref={resultRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className={`uss-member-panel uss-scanner-result ${result.ok || confirmed ? "is-success" : "is-error"}`}
        >
          <p className="uss-member-kicker">
            {confirmed ? "EXISTING ATTENDANCE" : result.ok
              ? result.code === "ALREADY_CHECKED_IN"
                ? "EXISTING ATTENDANCE"
                : "ATTENDANCE CONFIRMED"
              : walkInSaved ? "WALK-IN REGISTRATION SAVED" : "CHECK-IN NOT CONFIRMED"}
          </p>
          <h2>
            {statusTitle ?? scanMessages[result.code] ??
              "Check-in is unavailable. Contact the event lead."}
          </h2>
          {walkInSaved && !confirmed && (
            <p>The registration is saved and holds a place. Check attendance status before retrying check-in.</p>
          )}
          {result.ok && (
            <>
              {/* D4.2: identity photo is a short-lived (<=300s) signed private URL issued only for an
                  authorized scan; it leaves the DOM on "Scan next". Check-in for the selected run only: the
                  Member Card identifies the runner, the server confirms the registration. */}
              <div className="uss-card-identity">
                <CheckInPhoto key={result.data.checkIn.id} photo={result.data.member.photo ?? null}
                  verified={result.data.member.photoVerified === true} />
                <div>
                  <h3>{result.data.member.displayName}</h3>
                  {result.data.member.photo && <PhotoStatus audience="staff"
                    verification={{ state: result.data.member.photoVerified ? "verified" : "review", reason: null }} />}
                  <p>Member ID: {result.data.member.memberId}</p>
                </div>
              </div>
              {!result.data.member.photo && (
                <p className="uss-scanner-photo-note" role="note">
                  <strong>Photo unavailable — verify the runner another way.</strong> Ask for a photo ID or
                  confirm details only the runner would know.
                </p>
              )}
              <p>{result.data.event.title} · Confirmed registration</p>
              <p>
                {eventDate(
                  result.data.checkIn.checkedInAt,
                  result.data.event.timezone,
                )}
              </p>
            </>
          )}
          {!result.ok && result.code === "NOT_REGISTERED_FOR_EVENT" && result.walkInOffered && adapter.walkIn && (
            <>
              <p>Walk-ins are on for this run and a place is free. Add this member as a walk-in and check them in.</p>
              <Button onClick={() => void addWalkIn()}>Add as walk-in</Button>
            </>
          )}
          {attendance?.state === "checked_in" && (
            <p>Recorded {eventDate(attendance.checkedInAt, event.timezone)}.</p>
          )}
          {attendance?.state === "corrected" && <p>{CORRECTED_ATTENDANCE_MESSAGE}</p>}
          {status && !status.ok && !restricted && (
            <p>{status.code === "CHECK_IN_RATE_LIMITED"
              ? scanMessages.CHECK_IN_RATE_LIMITED
              : "Attendance status is unavailable. The check-in is still unconfirmed."}</p>
          )}
          {uncertain && !attendance && !restricted && lastScan && adapter.status && (
            <Button disabled={wait > 0} onClick={() => void checkStatus()}>Check status</Button>
          )}
          {retryScan && (
            <Button onClick={() => {
              setLastAction("scan");
              void submit(() => adapter.scan(eventId, lastScan));
            }}>Retry check-in</Button>
          )}
          {attendance?.state === "not_checked_in" && !retryScan && (
            <p>Check-in is unavailable for this registration. Contact the event lead.</p>
          )}
          {offerWalkIn && adapter.walkIn && (
            <Button onClick={() => void addWalkIn()}>
              {lastAction === "walk-in" ? "Retry adding walk-in" : "Add as walk-in"}
            </Button>
          )}
          {wait > 0 && <p>You can try again in {wait} seconds.</p>}
          {restricted && (
            <ServiceFeedback
              code={restricted === "FORBIDDEN" ? "INSUFFICIENT_PERMISSION" : restricted}
              returnTo={checkInHref(eventId)}
            />
          )}
          {!restricted && (!uncertain || attendance) && (
            <Button
              disabled={wait > 0}
              onClick={() => {
                setLastScan("");
                setResult(null);
                setStatus(null);
                setPhase("idle");
                lock.current.release();
                setTimeout(() => inputRef.current?.focus(), 0);
              }}
            >
              Scan next
            </Button>
          )}
        </div>
      ) : null}
      <div className="uss-scanner-grid" hidden={phase === "result" || phase === "reconciling"}>
        <CameraScanner
          enabled={phase === "idle"}
          onDecode={(payload) => void scan(payload)}
          subject="USS Member Card"
        />
        <section className="uss-member-panel">
          <h2>Scan USS Member Card</h2>
          <p>
            Runners show their Member Card. Only runners with a confirmed
            registration for this run are checked in.
          </p>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void scan(value);
            }}
          >
            <Field
              id="manual-pass"
              label="Member ID or barcode"
              hint="Enter the runner's USS ID (e.g. USS-000123) or scan the Member Card. Existing Event Pass QR codes are also accepted."
            >
              <Input
                ref={inputRef}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                disabled={phase !== "idle"}
                autoComplete="off"
                spellCheck={false}
                maxLength={256}
              />
            </Field>
            <Button
              type="submit"
              disabled={!value || phase !== "idle"}
              loading={phase === "submitting"}
              loadingLabel="Checking pass…"
            >
              Check in
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
