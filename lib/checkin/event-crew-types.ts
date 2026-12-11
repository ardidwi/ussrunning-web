import type { AvatarDTO } from "@/lib/member/profile-types";

export type CrewRun = {
  id: string;
  title: string;
  startsAt: string;
  timezone: string;
  opensAt: string;
  closesAt: string | null;
  checkInOpen: boolean;
};
export type CrewParticipant = {
  registrationId: string;
  name: string;
  memberId: string;
  registrationStatus: "pending" | "confirmed" | "waitlisted" | "cancelled" | "rejected";
  checkedInAt: string | null;
  eligible: boolean;
  /** A super admin voided this attendance (036). Never re-admit; ask a super admin. */
  corrected: boolean;
  photo: AvatarDTO | null;
};
export type CrewAttendance = Pick<CrewParticipant, "checkedInAt" | "eligible" | "corrected">;

export type CrewResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; retryAfterSeconds?: number };
