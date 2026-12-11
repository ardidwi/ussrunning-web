/**
 * Owner decision 2026-12-11: a photo shows "Photo verified" ONLY after an admin approved it in review
 * (avatar_status='approved' AND avatar_reviewed_at set). An automatically approved upload that nobody has reviewed
 * yet is "Photo under review". Rejected shows "Photo needs update" with the reason, to the member and admins only.
 * Derived from the existing moderation columns; no new data.
 */
export type PhotoVerificationState = "verified" | "review" | "rejected" | "none";
export interface PhotoVerification { state: PhotoVerificationState; reason: string | null }

export function photoVerification(status: unknown, reviewedAt: unknown, reason: unknown): PhotoVerification {
  const reviewed = (typeof reviewedAt === "string" && reviewedAt.trim() !== "") || reviewedAt instanceof Date;
  if (status === "approved") return { state: reviewed ? "verified" : "review", reason: null };
  if (status === "pending") return { state: "review", reason: null };
  if (status === "rejected")
    return { state: "rejected", reason: typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 240) : null };
  return { state: "none", reason: null };
}

/** Staff (scanner) never see a rejection or its reason: only verified vs not yet reviewed, for a photo they can see. */
export function staffPhotoState(verification: PhotoVerification): "verified" | "review" | "none" {
  return verification.state === "verified" || verification.state === "review" ? verification.state : "none";
}
