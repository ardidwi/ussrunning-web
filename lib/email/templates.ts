import "server-only";
import { brandedEmail } from "./branded-layout";
import type { EmailContent } from "./types";

/** Security-sensitive template is code-owned and never editable through CMS. */
export function verificationEmail(url: string, ttlMinutes: number): EmailContent {
  return brandedEmail({
    subject: "Verify your USS Running account",
    preheader: "Confirm your email to activate your USS account.",
    category: "MEMBERSHIP",
    headline: "VERIFY YOUR EMAIL.",
    introduction: "Activate your USS account and keep moving with the crew.",
    primary: { label: "Verify email", href: url },
    details: ["This link expires in " + ttlMinutes + " minutes and can be used once."],
    showLink: true,
    note: "If you did not request this account, ignore this email. Never share your verification link.",
  });
}
