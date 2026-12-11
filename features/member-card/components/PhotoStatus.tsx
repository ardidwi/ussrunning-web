import type { PhotoVerification } from "@/lib/member/photo-verification";

/** Small check badge for the bottom corner of a verified photo. Decorative: the visible text carries the meaning. */
export function PhotoVerifiedMark() {
  return (
    <span className="uss-photo-verified-mark" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
        <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/**
 * Text status for the photo. Never colour-only: every state is words. audience "staff" hides rejection and its
 * reason (members and admins only).
 */
export function PhotoStatus({ verification, audience }: { verification: PhotoVerification; audience: "member" | "admin" | "staff" }) {
  const { state, reason } = verification;
  if (state === "verified")
    return <p className="uss-photo-status uss-photo-status-verified"><PhotoVerifiedMark />Photo verified</p>;
  if (state === "review") return <p className="uss-photo-status">Photo under review</p>;
  if (state === "rejected" && audience !== "staff")
    return (
      <p className="uss-photo-status uss-photo-status-rejected">
        <strong>Photo needs update</strong>
        {reason ? <span>{audience === "admin" ? "Reason: " : ""}{reason}</span> : null}
      </p>
    );
  return null;
}
