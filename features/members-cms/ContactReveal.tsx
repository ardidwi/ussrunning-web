"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { revealMemberContact } from "@/lib/admin-users/user-actions";

type Contact = { phone: string | null; emergencyContactName: string | null; emergencyContactPhone: string | null };
type RevealResult = { ok: true; data: Contact } | { ok: false; code: string };
export type ContactRevealAdapter = (input: { id: string }) => Promise<RevealResult>;

const MESSAGES: Record<string, string> = {
  USER_RATE_LIMITED: "Too many contact reveals in a short time. Wait a few minutes and try again.",
  USER_FORBIDDEN: "Only super admins can see member contact details.",
  USER_NOT_FOUND: "This member no longer exists.",
};

/**
 * Phone and emergency contact stay hidden until a super admin asks. Each reveal is a server call that writes an
 * audit row (who, which member, when) before any value is returned. Values live only in this component's state.
 */
export function ContactReveal({ memberId, hasPhone, hasEmergencyContact, reveal = revealMemberContact as ContactRevealAdapter }: {
  memberId: string; hasPhone: boolean; hasEmergencyContact: boolean; reveal?: ContactRevealAdapter;
}) {
  const [state, setState] = useState<{ phase: "hidden" | "loading" } | { phase: "shown"; contact: Contact } | { phase: "error"; message: string }>({ phase: "hidden" });
  if (!hasPhone && !hasEmergencyContact) return <p className="uss-admin-muted">No phone or emergency contact on file.</p>;
  const show = async () => {
    setState({ phase: "loading" });
    try {
      const result = await reveal({ id: memberId });
      setState(result.ok ? { phase: "shown", contact: result.data }
        : { phase: "error", message: MESSAGES[result.code] ?? "Contact details could not be loaded. Nothing was shown." });
    } catch {
      setState({ phase: "error", message: "Contact details could not be loaded. Nothing was shown." });
    }
  };
  return (
    <div className="uss-contact-reveal">
      {state.phase === "shown" ? (
        <>
          <dl className="uss-admin-facts" aria-live="polite">
            <div><dt>Phone</dt><dd>{state.contact.phone ?? "—"}</dd></div>
            <div><dt>Emergency contact</dt><dd>{state.contact.emergencyContactName ?? "—"}</dd></div>
            <div><dt>Emergency phone</dt><dd>{state.contact.emergencyContactPhone ?? "—"}</dd></div>
          </dl>
          <Button type="button" variant="secondary" onClick={() => setState({ phase: "hidden" })}>Hide contact</Button>
        </>
      ) : (
        <>
          <p className="uss-admin-muted">Hidden by default. Showing it is recorded in the audit log with your name and the time.</p>
          <Button type="button" variant="secondary" onClick={show} disabled={state.phase === "loading"} aria-busy={state.phase === "loading"}>
            {state.phase === "loading" ? "Loading…" : "Show contact"}
          </Button>
          {state.phase === "error" && <p role="alert" className="uss-field-error">{state.message}</p>}
        </>
      )}
    </div>
  );
}
