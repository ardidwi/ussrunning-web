"use client";
import { redirectForReauth } from "@/lib/auth/reauth-redirect";
import { useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";
import { signOutEverywhere } from "@/lib/auth/flow-actions";

const MESSAGES: Record<string, string> = {
  SESSION_ACCOUNT_UNAVAILABLE: "Your account can't do this right now. Refresh the page and try again.",
  UNAUTHENTICATED: "Your session has already ended. Sign in again.",
};

/** 037: member "Sign out all devices". The server redirects to the sign-in page when it succeeds. */
export function SignOutEverywhere({ action = signOutEverywhere }: { action?: () => Promise<{ ok: false; code: string }> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function confirm() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const result = await action();
      if (result && !result.ok && !redirectForReauth(result.code)) setError(MESSAGES[result.code] ?? "We couldn't sign you out everywhere. Nothing was changed; try again.");
    } catch (thrown) {
      // A successful sign-out ends in a server redirect, which Next delivers by throwing; let it through.
      if (thrown && typeof thrown === "object" && "digest" in thrown) throw thrown;
      setError("We couldn't reach the server. Nothing was changed; try again.");
    } finally {
      lock.current = false; setBusy(false);
    }
  }
  return (
    <section className="uss-member-panel" aria-labelledby="devices-heading">
      <h2 id="devices-heading">Signed-in devices.</h2>
      <p>Lost a phone, or signed in on a shared computer? Sign out everywhere at once. Every device, including this one, will need to sign in again.</p>
      <Button variant="secondary" onClick={() => { setError(""); setOpen(true); }}>Sign out all devices</Button>
      <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} title="Sign out all devices?"
        description="You'll be signed out here and on every other phone or computer. Your account and data stay as they are."
        actions={<>
          <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="danger" loading={busy} loadingLabel="Signing out…" onClick={() => void confirm()}>Sign out everywhere</Button>
        </>}>
        {error && <p role="alert">{error}</p>}
      </Modal>
    </section>
  );
}
