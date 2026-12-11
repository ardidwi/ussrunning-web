import { Badge, EmptyState } from "@/components/ui";
import type { MemberDossierDTO } from "@/lib/admin-users/member-dossier-service";
import { ContactReveal, type ContactRevealAdapter } from "./ContactReveal";
import { STATUS_LABELS, formatDate, statusTone } from "./model";
import { PhotoStatus, PhotoVerifiedMark } from "@/features/member-card/components/PhotoStatus";

const REGISTRATION_LABELS: Record<string, string> = {
  pending: "Pending", confirmed: "Confirmed", waitlisted: "Waitlisted", cancelled: "Cancelled", rejected: "Rejected",
};

/**
 * Super-admin member dossier (users.manage). Rendered only when the server returned it; restricted admins keep the
 * masked directory view. Read-only: no field here can be edited, and the member card preview omits the barcode.
 */
export function MemberDossier({ dossier, reveal }: { dossier: MemberDossierDTO; reveal?: ContactRevealAdapter }) {
  const name = dossier.fullName || dossier.displayName || "USS member";
  const facts: [string, string][] = [
    ["Full name", dossier.fullName || "—"],
    ["City", dossier.city || "—"],
    ["Jersey size", dossier.jerseySize || "—"],
    ["Instagram", dossier.instagram || "—"],
  ];
  return (
    <div className="uss-member-dossier">
      <section className="uss-member-panel uss-dossier-profile" aria-labelledby="dossier-profile-heading">
        <h2 id="dossier-profile-heading">Profile</h2>
        <div className="uss-dossier-profile-body">
          <figure className="uss-dossier-photo">
            {dossier.photo
              // A 5-minute signed private URL must not be cached or re-served by the image optimizer.
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={dossier.photo.url} alt={`Approved photo of ${name}`} width={dossier.photo.width ?? undefined} height={dossier.photo.height ?? undefined}
                  referrerPolicy="no-referrer" loading="lazy" decoding="async" />
              : <div className="uss-dossier-photo-empty" role="img" aria-label="No approved photo">No approved photo</div>}
            {dossier.photo && dossier.photoVerification.state === "verified" && <PhotoVerifiedMark />}
            <figcaption><PhotoStatus verification={dossier.photoVerification} audience="admin" /></figcaption>
          </figure>
          <dl className="uss-admin-facts">
            {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="uss-member-panel" aria-labelledby="dossier-card-heading">
        <h2 id="dossier-card-heading">Member card preview</h2>
        <div className="uss-dossier-card" aria-label={`Member card preview for ${name}`}>
          <span className="uss-dossier-card-brand">USS RUNNING · MEMBER</span>
          <strong className="uss-dossier-card-name">{name}</strong>
          <span className="uss-dossier-card-id">{dossier.memberId}</span>
          <span><Badge tone={statusTone(dossier.status)}>{STATUS_LABELS[dossier.status]}</Badge></span>
          <span className="uss-dossier-card-note">Barcode not shown in admin preview.</span>
        </div>
      </section>

      <section className="uss-member-panel" aria-labelledby="dossier-contact-heading">
        <h2 id="dossier-contact-heading">Contact</h2>
        <ContactReveal memberId={dossier.id} hasPhone={dossier.contact.hasPhone} hasEmergencyContact={dossier.contact.hasEmergencyContact} reveal={reveal} />
      </section>

      <section className="uss-member-panel" aria-labelledby="dossier-events-heading">
        <h2 id="dossier-events-heading">Event registrations and check-ins</h2>
        {dossier.events.length === 0 ? (
          <EmptyState title="No registrations yet" description="This member has not registered for any event." />
        ) : (
          <ul className="uss-dossier-events">
            {dossier.events.map(e => (
              <li key={e.eventSlug + e.registeredAt}>
                <strong>{e.eventTitle}</strong>
                <span>{formatDate(e.startsAt)}</span>
                <span>{REGISTRATION_LABELS[e.status] ?? e.status}</span>
                <span>{e.checkedInAt ? `Checked in ${formatDate(e.checkedInAt)}` : "Not checked in"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
