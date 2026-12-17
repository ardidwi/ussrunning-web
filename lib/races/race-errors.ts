// Stable race error codes (spec section 9). Never echo SQL, stack traces or other members' data.
export type RaceCode =
  | "RACE_OFF"
  | "RACE_NOT_FOUND"
  | "RACE_INVALID"
  | "RACE_DUPLICATE_ENTRY"
  | "RACE_CONFLICT"
  | "RACE_FORBIDDEN"
  | "RACE_PROFILE_REQUIRED"
  | "RACE_LIMIT"
  | "RACE_UNAVAILABLE";

export class RaceError extends Error {
  constructor(
    public readonly code: RaceCode,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
  }
}

export const RACE_MESSAGES: Record<string, string> = {
  RACE_OFF: "This page isn't available yet.",
  RACE_NOT_FOUND: "We couldn't find that race.",
  RACE_INVALID: "Please check the highlighted fields.",
  RACE_DUPLICATE_ENTRY: "You already have an active entry for this race. Edit that entry instead.",
  RACE_CONFLICT: "This changed since you opened it. Reload and try again.",
  RACE_FORBIDDEN: "You don't have access to this.",
  RACE_PROFILE_REQUIRED: "Add your Instagram handle, or tell us you don't have one, before adding a race.",
  RACE_LIMIT: "You've reached the limit for now. Try again later.",
  RACE_UNAVAILABLE: "Races are temporarily unavailable. Please try again.",
  UNAUTHENTICATED: "Please sign in again.",
  SESSION_IDLE: "Your admin session was idle. Please sign in again.",
  INSUFFICIENT_PERMISSION: "You don't have access to this.",
};

export function raceMessage(code: string | undefined): string | null {
  if (!code) return null;
  return RACE_MESSAGES[code] ?? RACE_MESSAGES.RACE_UNAVAILABLE;
}
