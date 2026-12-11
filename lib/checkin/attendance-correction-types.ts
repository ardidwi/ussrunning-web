export type AttendanceState = "attended" | "not_attended" | "corrected";
/** scan: checked in by scanner/crew. recorded: entered by a super admin, time = entry time. reported: time given from a paper list. */
export type AttendanceTimeSource = "scan" | "recorded" | "reported";

export type CorrectionRun = { id: string; title: string; timezone: string; opensAt: string | null; closesAt: string | null };
export type CorrectionParticipant = {
  registrationId: string; name: string; memberId: string;
  registrationStatus: "pending" | "confirmed" | "waitlisted" | "cancelled" | "rejected";
  state: AttendanceState; checkedInAt: string | null; timeSource: AttendanceTimeSource | null;
};
export type CorrectionHistoryEntry = {
  id: string; createdAt: string; operation: "void" | "attend"; reason: string; memberId: string; actorMemberId: string;
  attendedBefore: boolean; attendedAfter: boolean; checkedInAt: string | null; timeSource: AttendanceTimeSource;
};
export type CorrectionResult<T> = { ok: true; data: T } | { ok: false; code: string };
