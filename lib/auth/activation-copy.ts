/**
 * Owner copy 2026-12-08 for the activation email, verbatim. Warm and human: never "queue", "quota", "deferred",
 * "error" or "code". Listed in docs/COPY-INVENTORY-2026-12-07.md.
 */
export const activationCopy = {
  signupWaitingTitle: "You're in! Check your inbox soon",
  signupWaitingBody:
    "Thanks for joining USS Running. Your activation email is on its way. When lots of runners sign up at once it can take a bit longer, but it will reach you within 24 hours. No need to sign up again or press resend, we've got you. Keep an eye on your inbox, and peek at the spam folder just in case.",
  signupSentTitle: "Check your inbox",
  signupSentBody:
    "We've sent your activation email. Open it and tap the link to activate your account. Can't find it? Check your spam folder.",
  resendWaiting: "Your email is already on its way. It will arrive within 24 hours.",
  resendCountdown: (mmss: string) => `You can ask for a new one in ${mmss}.`,
  dailyLimit:
    "You've asked a few times today, so we're holding off for now. Your latest email is still on its way and will arrive within 24 hours.",
  signInBeforeActivation:
    "Almost there! Your account isn't activated yet. We've sent your activation email, and it will arrive within 24 hours. Tap the link inside, then come back to sign in.",
} as const;

/** 600 -> "10:00", 65 -> "01:05". */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
