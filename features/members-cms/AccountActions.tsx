"use client";
import { redirectForReauth } from "@/lib/auth/reauth-redirect";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, LinkButton, Modal, Textarea } from "@/components/ui";
import { activateUser, deactivateUser, signOutUserEverywhere, suspendUser } from "@/lib/admin-users/user-actions";
import { grantManagedRole, revokeManagedRole } from "@/lib/admin-roles/role-actions";
import { MANAGED_ELEVATED_ROLES, type ManagedElevatedRole } from "@/lib/admin-roles/role-types";
import type { AccountStatus } from "@/lib/db/types";
import type { SystemRole } from "@/lib/authz/permissions";
import {
  LIFECYCLE_COPY, ROLE_LABELS, ROLE_MESSAGES, USER_MESSAGES, isConflict, lifecycleOperations, messageFor, reasonError,
  type LifecycleOperation,
} from "./model";

type ActionResult = { ok: true } | { ok: false; code: string };
type Mutation = (input: { id: string; expectedVersion: number; reason: string; role?: ManagedElevatedRole }) => Promise<ActionResult>;
export type AccountActionAdapters = {
  lifecycle: Record<LifecycleOperation, Mutation>;
  grantRole: Mutation;
  revokeRole: Mutation;
  signOutEverywhere: (input: { id: string; reason: string }) => Promise<ActionResult>;
};
const serverAdapters: AccountActionAdapters = {
  lifecycle: { activate: activateUser, suspend: suspendUser, deactivate: deactivateUser },
  grantRole: grantManagedRole as Mutation,
  revokeRole: revokeManagedRole as Mutation,
  signOutEverywhere: signOutUserEverywhere,
};

type Pending =
  | { kind: "lifecycle"; operation: LifecycleOperation }
  | { kind: "sessions" }
  | { kind: "role"; operation: "grant" | "revoke"; role: ManagedElevatedRole };

function pendingCopy(pending: Pending) {
  if (pending.kind === "lifecycle") return LIFECYCLE_COPY[pending.operation];
  if (pending.kind === "sessions") return { label: "Sign out all devices", title: "Sign this member out on all devices?", tone: "danger" as const,
    description: "Every phone and computer signed in to this account must sign in again. The account itself is not changed." };
  const label = ROLE_LABELS[pending.role];
  return pending.operation === "grant"
    ? { label: `Grant ${label}`, title: `Grant ${label} role?`, tone: "primary" as const,
        description: pending.role === "super_admin"
          ? "Super admins can manage every account, role and setting. Grant only to trusted owners."
          : pending.role === "event_crew"
            ? "Event Crew can check in participants once you assign them to a run."
            : "Admins can run content, events, check-in, member lookup and photo review. They see a restricted member directory." }
    : { label: `Revoke ${label}`, title: `Revoke ${label} role?`, tone: "danger" as const,
        description: "The account keeps its member access. Elevated access ends on the next request." };
}

/**
 * Lifecycle and role controls for one account. Every change requires a reason, carries the version
 * the page was rendered with, and reloads server data afterwards; the server is the only authority.
 */
export function AccountActions({
  member, isSelf, canManageUsers, canManageRoles, adapters = serverAdapters,
}: {
  member: { id: string; status: AccountStatus; emailVerified: boolean; roles: readonly SystemRole[]; version: number; label: string };
  isSelf: boolean;
  canManageUsers: boolean;
  canManageRoles: boolean;
  adapters?: AccountActionAdapters;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const operations = canManageUsers && !isSelf ? lifecycleOperations(member) : [];
  const validation = reasonError(reason);

  function open(next: Pending) {
    setPending(next); setReason(""); setTouched(false); setError(null); setNotice("");
  }
  async function confirm() {
    setTouched(true);
    if (!pending || validation || lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      const input = { id: member.id, expectedVersion: member.version, reason: reason.trim() };
      const result = pending.kind === "lifecycle"
        ? await adapters.lifecycle[pending.operation](input)
        : pending.kind === "sessions"
          ? await adapters.signOutEverywhere({ id: member.id, reason: input.reason })
          : await (pending.operation === "grant" ? adapters.grantRole : adapters.revokeRole)({ ...input, role: pending.role });
      if (result.ok) {
        setNotice(`${pendingCopy(pending).label} saved. The audit history records your reason.`);
        setPending(null);
        router.refresh();
      } else if (!redirectForReauth(result.code)) {
        setError({ code: result.code, message: messageFor(pending.kind === "role" ? ROLE_MESSAGES : USER_MESSAGES, result.code) });
      }
    } catch {
      setError({ code: "NETWORK_ERROR", message: "We couldn't reach the server. Nothing was changed; try again." });
    } finally {
      lock.current = false; setBusy(false);
    }
  }

  const copy = pending ? pendingCopy(pending) : null;
  return (
    <div className="uss-admin-actions">
      {notice && <p className="uss-admin-notice" role="status">{notice}</p>}
      {canManageUsers && (
        <section aria-labelledby="account-status-actions">
          <h2 id="account-status-actions">Account status.</h2>
          {isSelf ? <p className="uss-admin-muted">You can&apos;t change the status of your own account.</p>
            : member.roles.includes("super_admin") ? <p className="uss-admin-muted">Super admin accounts are protected. Revoke the super admin role before changing status.</p>
              : !operations.length ? <p className="uss-admin-muted">No status change applies to this account.</p>
                : <div className="uss-admin-button-row">{operations.map(operation => (
                  <Button key={operation} variant={LIFECYCLE_COPY[operation].tone} onClick={() => open({ kind: "lifecycle", operation })}>
                    {LIFECYCLE_COPY[operation].label}
                  </Button>))}</div>}
          {!isSelf && member.status === "active" && (
            <div className="uss-admin-button-row">
              <Button variant="secondary" onClick={() => open({ kind: "sessions" })}>Sign out all devices</Button>
            </div>
          )}
        </section>
      )}
      {canManageRoles && (
        <section aria-labelledby="account-role-actions">
          <h2 id="account-role-actions">Roles.</h2>
          <p className="uss-admin-muted">Every account keeps the member role. Assign runs separately after granting Event Crew.</p>
          {isSelf ? <p className="uss-admin-muted">You can&apos;t change your own roles. Ask another super admin.</p> : (
            <div className="uss-admin-button-row">
              {MANAGED_ELEVATED_ROLES.map(role => member.roles.includes(role)
                ? <Button key={role} variant="danger" onClick={() => open({ kind: "role", operation: "revoke", role })}>Revoke {ROLE_LABELS[role]}</Button>
                : <Button key={role} variant="secondary" disabled={member.status !== "active" || !member.emailVerified}
                  onClick={() => open({ kind: "role", operation: "grant", role })}>Grant {ROLE_LABELS[role]}</Button>)}
            </div>
          )}
          {!isSelf && member.roles.includes("event_crew") && (
            <LinkButton href={`/admin?module=roles&crew=${encodeURIComponent(member.id)}`} variant="secondary">Manage assigned runs</LinkButton>
          )}
          {!isSelf && (member.status !== "active" || !member.emailVerified) && (
            <p className="uss-admin-muted">Elevated roles can only be granted to active accounts with a verified email.</p>
          )}
        </section>
      )}
      <Modal
        open={pending !== null}
        onClose={() => { if (!busy) setPending(null); }}
        title={copy?.title ?? "Confirm change"}
        description={copy ? `${member.label}. ${copy.description}` : undefined}
        actions={<>
          <Button variant="secondary" disabled={busy} onClick={() => setPending(null)}>Cancel</Button>
          <Button variant={copy?.tone === "danger" ? "danger" : "primary"} loading={busy} loadingLabel="Saving…" onClick={() => void confirm()}>
            {copy?.label ?? "Confirm"}
          </Button>
        </>}
      >
        <Field id="account-change-reason" label="Reason (required)" required
          hint="Plain text, 5–500 characters. Stored in the audit history."
          error={touched ? validation ?? undefined : undefined}>
          <Textarea id="account-change-reason" value={reason} maxLength={500} rows={3} disabled={busy}
            onChange={event => setReason(event.target.value)} onBlur={() => setTouched(true)} />
        </Field>
        {error && (
          <div role="alert" className="uss-admin-error">
            <p>{error.message}</p>
            {isConflict(error.code) && <Button variant="secondary" onClick={() => { setPending(null); router.refresh(); }}>Reload latest</Button>}
          </div>
        )}
      </Modal>
    </div>
  );
}
