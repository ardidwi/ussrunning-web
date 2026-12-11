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
  photo: AvatarDTO | null;
};
export type CrewAttendance = Pick<CrewParticipant, "checkedInAt" | "eligible">;

export type CrewResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; retryAfterSeconds?: number };
