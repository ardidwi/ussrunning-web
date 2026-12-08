// Destination is navigation only; the destination's server still enforces access.
export function safeReturnPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\x00-\x20]/.test(value)
  )
    return "/dashboard";
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return "/dashboard";
  }
  if (decoded.startsWith("//") || /[\\\x00-\x20]/.test(decoded))
    return "/dashboard";
  const url = new URL(value, "https://uss.invalid");
  if (
    url.origin !== "https://uss.invalid" ||
    /^(?:\/(?:login|join|api|design-system))(?:\/|$)/.test(
      decodeURIComponent(url.pathname),
    )
  )
    return "/dashboard";
  return url.pathname + url.search + url.hash;
}

/** Only canonical public event detail routes may survive membership setup or email delivery. */
export function eventReturnPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 126 || value.trim() !== value) return undefined;
  return /^\/runs\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : undefined;
}

export function onboardingHref(value: unknown): string {
  const event = eventReturnPath(value);
  return event ? "/dashboard/onboarding?returnTo=" + encodeURIComponent(event) : "/dashboard/onboarding";
}
