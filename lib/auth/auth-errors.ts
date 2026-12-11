export const authMessages = {
  UNAUTHENTICATED: "Your session has expired. Sign in again to continue.",
  REAUTH_REQUIRED: "Please sign in again to confirm it's you, then repeat this action.",
  INVALID_CREDENTIALS:
    "We couldn't sign you in. Check your email and password and try again.",
  ACCOUNT_NOT_PROVISIONED:
    "This email is linked to an earlier USS account that hasn't been moved yet. Contact USS to restore it.",
  MEMBERSHIP_SETUP_PENDING: "We're setting up your membership. USS will email you.",
  EMAIL_NOT_VERIFIED: "Verify your email before signing in to USS Running.",
  VERIFICATION_EXPIRED:
    "This verification link or code has expired. Request a new email to continue.",
  VERIFICATION_INVALID:
    "This verification link or code isn't valid. Check it or request a new email.",
  VERIFICATION_RESEND_COOLDOWN:
    "Please wait before requesting another verification email.",
  ACCOUNT_SUSPENDED:
    "Your USS Running account is currently suspended. Please contact USS Running support if you believe this is an error.",
  ACCOUNT_DEACTIVATED:
    "This USS Running account is no longer active. Contact support if you need help.",
  ACCOUNT_CONFLICT:
    "We couldn't link this sign-in to your USS account. Contact USS and we'll restore your access.",
  VALIDATION_ERROR: "Please review the highlighted fields and try again.",
  RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  PASSWORD_REJECTED: "Choose a stronger password. This one is too common or has appeared in a data breach.",
  DISPOSABLE_EMAIL: "Use a permanent email address. Temporary or disposable inboxes can't be used for a USS Running account.",
  CHALLENGE_REQUIRED: "Complete the quick check below to continue.",
  CHALLENGE_FAILED: "We couldn't confirm you're human. Please try the check again in a moment.",
  NETWORK_ERROR: "We couldn't connect. Check your connection and try again.",
  UNKNOWN_ERROR: "We couldn't complete your request. Please try again.",
  AUTH_UNAVAILABLE:
    "This account service is temporarily unavailable. Please try again later or contact USS Running support.",
  RESET_EXPIRED: "This password reset link has expired. Request a new link.",
  RESET_INVALID: "This password reset link isn't valid. Request a new link.",
  VERIFICATION_ALREADY_USED: "This verification link has already been used. Sign in or request a new email.",
  EMAIL_NOT_CONFIGURED: "Your account is pending verification, but verification email is not available yet. Contact USS support.",
  EMAIL_DELIVERY_FAILED: "We couldn't send the verification email. Your account remains pending. Try resend later.",
  EMAIL_DELIVERY_UNCERTAIN: "We couldn't confirm email delivery. Your account remains pending. Check your inbox before requesting another email.",
} as const;
export type AuthErrorCode = keyof typeof authMessages;
const aliases: Record<string, AuthErrorCode> = {
  INVALID_EMAIL_OR_PASSWORD: "INVALID_CREDENTIALS",
  INVALID_PASSWORD: "INVALID_CREDENTIALS",
  EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
  USER_ALREADY_EXISTS: "ACCOUNT_CONFLICT",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "ACCOUNT_CONFLICT",
  SESSION_EXPIRED: "UNAUTHENTICATED",
  INVALID_TOKEN: "VERIFICATION_INVALID",
  TOKEN_EXPIRED: "VERIFICATION_EXPIRED",
  TOO_MANY_REQUESTS: "RATE_LIMITED",
  AUTH_NOT_CONFIGURED: "AUTH_UNAVAILABLE",
  PROVISIONING_FAILED: "ACCOUNT_NOT_PROVISIONED",
  VERIFICATION_RATE_LIMITED: "RATE_LIMITED",
  VERIFICATION_UNAVAILABLE: "AUTH_UNAVAILABLE",
  PASSWORD_COMPROMISED: "PASSWORD_REJECTED",
  PASSWORD_TOO_SHORT: "PASSWORD_REJECTED",
  PASSWORD_TOO_LONG: "PASSWORD_REJECTED",
  INVALID_EMAIL: "VALIDATION_ERROR",
  // P0a hotfix: @neondatabase/auth normalises Better Auth errors into these lowercase codes before the app sees them.
  invalid_credentials: "INVALID_CREDENTIALS",
  identity_not_found: "INVALID_CREDENTIALS",
  user_not_found: "INVALID_CREDENTIALS",
  email_not_confirmed: "EMAIL_NOT_VERIFIED",
  user_already_exists: "ACCOUNT_CONFLICT",
  email_exists: "ACCOUNT_CONFLICT",
  weak_password: "PASSWORD_REJECTED",
  validation_failed: "VALIDATION_ERROR",
  email_address_invalid: "VALIDATION_ERROR",
  over_request_rate_limit: "RATE_LIMITED",
  over_email_send_rate_limit: "RATE_LIMITED",
  session_expired: "UNAUTHENTICATED",
  session_not_found: "UNAUTHENTICATED",
  bad_jwt: "UNAUTHENTICATED",
  invalid_grant: "AUTH_UNAVAILABLE",
  bad_json: "AUTH_UNAVAILABLE",
  internal_error: "AUTH_UNAVAILABLE",
  unexpected_failure: "AUTH_UNAVAILABLE",
  unknown_error: "AUTH_UNAVAILABLE",
  feature_not_supported: "AUTH_UNAVAILABLE",
  not_implemented: "AUTH_UNAVAILABLE",
};
/** "Too many attempts. Wait N minutes" when the server says how long; otherwise undefined (use RATE_LIMITED's message). */
export function rateLimitMessage(retryAfterSeconds: number | undefined): string | undefined {
  if (!retryAfterSeconds || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0) return undefined;
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Too many attempts. Wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`;
}
/** Reset links: the SDK reports a bad or expired reset token with its session/JWT codes. */
const resetAliases: Record<string, AuthErrorCode> = { bad_jwt: "RESET_INVALID", invalid_grant: "RESET_INVALID", session_not_found: "RESET_INVALID", session_expired: "RESET_EXPIRED" };
export function normalizeAuthCode(
  value: unknown,
  reset = false,
): AuthErrorCode {
  if (typeof value !== "string") return "UNKNOWN_ERROR";
  if (reset && Object.hasOwn(resetAliases, value)) return resetAliases[value];
  const code = Object.hasOwn(authMessages, value)
    ? (value as AuthErrorCode)
    : (aliases[value] ?? "UNKNOWN_ERROR");
  if (reset && code === "VERIFICATION_EXPIRED") return "RESET_EXPIRED";
  if (reset && code === "VERIFICATION_INVALID") return "RESET_INVALID";
  return code;
}
