"use client";
import { useEffect, useState } from "react";
import { Button, useToast } from "@/components/ui";
import type { AuthAdapter, AuthPolicy, EmailStatus } from "@/lib/auth/contract";
import { authMessages } from "@/lib/auth/auth-errors";
import { activationCopy, formatCountdown } from "@/lib/auth/activation-copy";
import { useAuthRequest } from "./useAuthRequest";
/**
 * One click, then wait. While an activation email is on its way (waiting in the outbox, or sent in the last
 * 10 minutes) the button stays disabled and says so; after three emails in a day it holds off until tomorrow.
 */
export default function ResendVerification({
  adapter,
  initialRetryAfterSeconds,
  initialEmailStatus,
  returnTo,
}: {
  email?: string;
  adapter: AuthAdapter;
  policy: AuthPolicy;
  initialRetryAfterSeconds?: number;
  initialEmailStatus?: EmailStatus;
  returnTo?: string;
}) {
  const [deadline, setDeadline] = useState<number | null>(() =>
    initialRetryAfterSeconds
      ? Date.now() + initialRetryAfterSeconds * 1000
      : null,
  );
  const [remaining, setRemaining] = useState(initialRetryAfterSeconds ?? 0);
  const [status, setStatus] = useState<EmailStatus | undefined>(initialEmailStatus);
  const request = useAuthRequest(adapter);
  const notify = useToast();
  useEffect(() => {
    if (deadline === null) return;
    const tick = () =>
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const result =
    request.state.phase === "settled" ? request.state.result : undefined;
  const pending = request.state.phase === "submitting";
  const waiting = status === "waiting";
  const limited = status === "limited";
  const counting = remaining > 0;
  const holding = waiting || limited || counting;
  return (
    <div className="uss-auth-resend">
      {!holding && (
        <>
          <h3>Didn&apos;t get it?</h3>
          <p>Check your spam folder, or send a fresh link.</p>
        </>
      )}
      <form
        method="post"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending || holding) return;
          const response = await request.submit("resend", returnTo ? { returnTo } : {});
          if (
            response &&
            "retryAfterSeconds" in response &&
            response.retryAfterSeconds !== undefined
          ) {
            setDeadline(Date.now() + response.retryAfterSeconds * 1000);
            setRemaining(response.retryAfterSeconds);
          }
          if (response?.state === "resend_sent") {
            setStatus(response.emailStatus);
            if (response.emailStatus === "sent" || !response.emailStatus)
              notify("New link sent. Check your inbox.", "success");
          }
        }}
      >
        <div className="uss-auth-feedback" aria-live="polite" role="status">
          {limited ? (
            <p>{activationCopy.dailyLimit}</p>
          ) : holding ? (
            <>
              <p>{activationCopy.resendWaiting}</p>
              {counting && !waiting && (
                <p>{activationCopy.resendCountdown(formatCountdown(remaining))}</p>
              )}
            </>
          ) : null}
        </div>
        <Button
          type="submit"
          variant="secondary"
          loading={pending}
          loadingLabel="Sending verification email…"
          disabled={holding}
        >
          Resend link
        </Button>
        {result?.state === "error" && (
          <div className="uss-auth-feedback" role="alert">
            <p>{authMessages[result.code]}</p>
          </div>
        )}
        {result?.state === "already_verified" && (
          <div className="uss-auth-feedback" role="status">
            <p>Your signed-in account email is already verified. Refresh your account to continue.</p>
          </div>
        )}
      </form>
    </div>
  );
}
