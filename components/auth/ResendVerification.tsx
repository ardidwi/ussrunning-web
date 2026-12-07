"use client";
import { useEffect, useState } from "react";
import { Button, useToast } from "@/components/ui";
import type { AuthAdapter, AuthPolicy } from "@/lib/auth/contract";
import { authMessages } from "@/lib/auth/auth-errors";
import { useAuthRequest } from "./useAuthRequest";
export default function ResendVerification({
  adapter,
  initialRetryAfterSeconds,
  returnTo,
}: {
  email?: string;
  adapter: AuthAdapter;
  policy: AuthPolicy;
  initialRetryAfterSeconds?: number;
  returnTo?: string;
}) {
  const [deadline, setDeadline] = useState<number | null>(() =>
    initialRetryAfterSeconds
      ? Date.now() + initialRetryAfterSeconds * 1000
      : null,
  );
  const [remaining, setRemaining] = useState(initialRetryAfterSeconds ?? 0);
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
  return (
    <div className="uss-auth-resend">
      <h3>Didn&apos;t get it?</h3>
      <p>Check your spam folder, or send a fresh link.</p>
      <form
        method="post"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending || remaining > 0) return;
          const response = await request.submit("resend", returnTo ? { returnTo } : {});
          if (
            response &&
            "retryAfterSeconds" in response &&
            response.retryAfterSeconds !== undefined
          ) {
            setDeadline(Date.now() + response.retryAfterSeconds * 1000);
            setRemaining(response.retryAfterSeconds);
          }
          if (response?.state === "resend_sent")
            notify(
              "New link sent. Check your inbox.",
              "success",
            );
        }}
      >
        <Button
          type="submit"
          variant="secondary"
          loading={pending}
          loadingLabel="Sending verification email…"
          disabled={remaining > 0}
        >
          {remaining > 0 ? `Resend in ${remaining}s` : "Resend link"}
        </Button>
        <div
          className="uss-auth-feedback"
          aria-live="polite"
          role={result?.state === "error" ? "alert" : "status"}
        >
          {result?.state === "error" && <p>{authMessages[result.code]}</p>}
          {result?.state === "already_verified" && <p>Your signed-in account email is already verified. Refresh your account to continue.</p>}
          {result?.state === "resend_sent" && (
            <p>New link sent. Check your inbox.</p>
          )}
        </div>
      </form>
    </div>
  );
}
