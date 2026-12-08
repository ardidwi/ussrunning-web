import { domainToASCII } from "node:url";

/**
 * Registration-only disposable email policy (security hardening Phase 1).
 *
 * Applied server-side to NEW sign-ups only, after the durable rate limiter and before any provider call,
 * so a blocked address never gets a provider identity, member number, consent record or email. Sign-in,
 * password recovery, verification and data-subject rights stay available to every existing account.
 *
 * Matching is case-insensitive on the exact domain or any subdomain of a listed domain. There is no
 * network lookup. The seed list is deliberately small and NOT exhaustive: changes go through code review,
 * and a member who is wrongly blocked can register with another address or contact support.
 */
export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "10minutemail.com", "10minutemail.net", "1secmail.com", "1secmail.net", "1secmail.org",
  "burnermail.io", "discard.email", "dispostable.com", "dropmail.me", "emailfake.com", "emailondeck.com",
  "euploading.com", "fakeinbox.com", "getnada.com", "grr.la", "guerrillamail.biz", "guerrillamail.com",
  "guerrillamail.de", "guerrillamail.info", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com",
  "inboxkitten.com", "mail.tm", "mailcatch.com", "maildrop.cc", "mailinator.com", "mailnesia.com",
  "mailpoof.com", "minuteinbox.com", "mintemail.com", "moakt.com", "mohmal.com", "mytemp.email", "nada.email",
  "pokemail.net", "sharklasers.com", "spam4.me", "spamgourmet.com", "temp-mail.io", "temp-mail.org",
  "tempinbox.com", "tempmail.dev", "tempr.email", "throwawaymail.com", "tmpmail.net", "tmpmail.org",
  "trashmail.com", "trashmail.de", "trashmail.net", "yopmail.com", "yopmail.fr", "yopmail.net",
]);

/** The address's domain, lowercased, without a trailing dot; null when the value is not a single-@ address. */
export function emailDomain(email: string): string | null {
  const value = email.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at <= 0 || at !== value.indexOf("@")) return null;
  // Unicode domains are compared in their ASCII (punycode) form, so look-alike spellings cannot slip past.
  const domain = domainToASCII(value.slice(at + 1).replace(/\.+$/, ""));
  return domain && /^[a-z0-9.-]+$/.test(domain) && !domain.includes("..") ? domain : null;
}

/** True when the address uses a listed disposable domain or one of its subdomains. */
export function isDisposableEmail(email: string, domains: ReadonlySet<string> = DISPOSABLE_EMAIL_DOMAINS): boolean {
  const domain = emailDomain(email);
  if (!domain) return false;
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) if (domains.has(labels.slice(i).join("."))) return true;
  return false;
}

/**
 * Large shared mailbox providers: many unrelated people sign up from them, so their per-domain sign-up bucket is
 * wider. Every other domain gets the tight bucket, which is what stops a burst from one throwaway domain.
 */
export const COMMON_MAILBOX_PROVIDERS: ReadonlySet<string> = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.id", "ymail.com", "outlook.com", "hotmail.com",
  "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "aol.com", "gmx.com",
]);

/** The per-domain sign-up rate-limit check for an address, or null when it has no usable domain. */
export function registerDomainCheck(email: string): { scope: "auth.register.domain" | "auth.register.domain.common"; identity: string } | null {
  const domain = emailDomain(email);
  if (!domain) return null;
  return { scope: COMMON_MAILBOX_PROVIDERS.has(domain) ? "auth.register.domain.common" : "auth.register.domain", identity: domain };
}
