import "server-only";
import { brandedEmail } from "./branded-layout";
import type { EmailContent } from "./types";

/**
 * T1. Security-sensitive template: code-owned and never editable through CMS (D2.9).
 * The one-time link is the only call to action and is repeated as copyable text.
 */
/** 30 -> "30 minutes", 60 -> "1 hour", 1440 -> "24 hours" (EMAIL_VERIFICATION_TTL_MINUTES is whole minutes). */
export function linkLifetime(ttlMinutes: number): string {
  const minutes = Math.max(1, Math.round(ttlMinutes));
  if (minutes % 60 === 0) { const hours = minutes / 60; return `${hours} hour${hours === 1 ? "" : "s"}`; }
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
export function verificationEmail(url: string, ttlMinutes: number): EmailContent {
  return brandedEmail({
    origin: new URL(url).origin,
    subject: "Verify your USS Running account",
    preheader: "Confirm your email to activate your USS account.",
    category: "MEMBERSHIP",
    label: "00 / VERIFY",
    headline: "VERIFY YOUR EMAIL.",
    introduction: "Activate your USS account and keep moving with the crew.",
    details: ["This link expires in " + linkLifetime(ttlMinutes) + " and can be used once."],
    primary: { label: "Verify email", href: url },
    showLink: true,
    note: "If you did not request this account, ignore this email. Never share your verification link.",
  });
}
