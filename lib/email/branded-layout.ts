import "server-only";
import type { EmailContent } from "./types";

/**
 * D2.9 shared branded layout for every member email (T1, T2, T4, T5, T6).
 *
 * Rules (docs/EMAIL-DESIGN-BRIEF.md §3, §4, §6):
 * - Table layout with role="presentation", inline CSS only, max 600px, one column.
 *   Outlook (MSO) gets a fixed 600px ghost table because it ignores max-width.
 * - Every dynamic value is HTML-escaped here; callers pass plain text only.
 * - Links are built by callers from APP_BASE_URL; this module only renders https
 *   (or local http outside production) and never derives links from copy.
 * - The logo is a static public asset on the application origin with explicit
 *   width/height and alt text, so the email stays readable when images are blocked.
 * - Callers never pass a member barcode, pass token, phone number or emergency contact.
 */
type Link = Readonly<{ label: string; href: string }>;
export type EmailFooter = Readonly<{ instagram?: string; strava?: string; contactEmail?: string }>;

export type BrandedEmailLayout = Readonly<{
  /** Application origin (APP_BASE_URL); used only for the logo image. */
  origin: string;
  subject: string;
  /** Hidden inbox preview text, truncated to 90 characters. */
  preheader: string;
  /** Small header label, for example MEMBERSHIP or RUN PASS. */
  category: string;
  /** Small hero label, for example "01 / WELCOME". */
  label?: string;
  headline: string;
  introduction: string;
  story?: string;
  /** Rows of the bordered info card. Plain text. */
  details?: readonly string[];
  primary: Link;
  secondary?: Link;
  note?: string;
  /** Repeat the primary URL as copyable text (verification only). */
  showLink?: boolean;
  footer?: EmailFooter;
}>;

export const EMAIL_RECEIPT_REASON = "You’re receiving this because you have a USS Running account.";
const HEADLINE_FONT = "Impact,'Arial Narrow Bold','Arial Black',Arial,sans-serif";
const BODY_FONT = "Arial,Helvetica,sans-serif";
const EMAIL_ADDRESS = /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/i;

export function escapeHtml(value: string) {
  const replacements: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, character => replacements[character]);
}

function localDevelopment(url: URL) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && process.env.NODE_ENV !== "production";
}

/** Only absolute https links (or local http outside production) without credentials are rendered. */
export function safeEmailHref(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol === "https:" || (url.protocol === "http:" && localDevelopment(url))) return url.href;
  } catch {
    // Invalid URL: rejected below.
  }
  return null;
}

function link(value: Link): Link {
  const href = safeEmailHref(value.href);
  if (!href) throw new Error("EMAIL_UNSAFE_LINK");
  return { label: value.label, href };
}

function footerLinks(footer: EmailFooter | undefined): Link[] {
  const links: Link[] = [];
  for (const [label, value] of [["Instagram", footer?.instagram], ["Strava", footer?.strava]] as const) {
    const href = typeof value === "string" ? safeEmailHref(value) : null;
    if (href?.startsWith("https://")) links.push({ label, href });
  }
  const email = footer?.contactEmail;
  if (typeof email === "string" && EMAIL_ADDRESS.test(email)) links.push({ label: email, href: "mailto:" + email });
  return links;
}

export function brandedEmail(layout: BrandedEmailLayout): EmailContent {
  const { subject, category, label, headline, introduction, story, details, note, showLink } = layout;
  const preheader = layout.preheader.slice(0, 90);
  const primary = link(layout.primary);
  const secondary = layout.secondary ? link(layout.secondary) : undefined;
  const logo = safeEmailHref(new URL("/uss-logo.png", layout.origin).href);
  const social = footerLinks(layout.footer);
  const action = (value: Link) => value.href.startsWith("mailto:") ? "Contact: " + value.href.slice(7) : value.label + ": " + value.href;

  // Plain-text alternative carries the same content and links, in reading order.
  const text = [
    "USS RUNNING · " + category,
    label, headline, introduction, story, details?.join("\n"),
    action(primary), secondary && action(secondary), note,
    social.length ? social.map(action).join("\n") : undefined,
    EMAIL_RECEIPT_REASON,
  ].filter((part): part is string => Boolean(part)).join("\n\n");

  const e = escapeHtml;
  const paragraph = (value: string) =>
    `<p style="margin:0 0 16px;font-family:${BODY_FONT};font-size:16px;line-height:24px;color:#090909">${e(value)}</p>`;
  const anchor = (value: Link, color: string) =>
    `<a href="${e(value.href)}" style="color:${color};text-decoration:underline;word-break:break-word">${e(value.label)}</a>`;
  const card = details?.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;border:2px solid #090909"><tr><td style="padding:12px 16px;font-family:${BODY_FONT};font-size:16px;line-height:24px;color:#090909">` +
      details.map(row => `<div style="margin:2px 0">${e(row)}</div>`).join("") + "</td></tr></table>"
    : "";
  const button =
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="#ff3b21" style="background:#ff3b21">` +
    `<a href="${e(primary.href)}" style="display:block;padding:14px 16px;font-family:${BODY_FONT};font-size:16px;line-height:20px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;text-align:center;text-decoration:none;color:#080808">${e(primary.label)} &#8599;</a>` +
    "</td></tr></table>";
  const brand = logo
    ? `<img src="${e(logo)}" width="120" height="44" alt="USS Running" style="display:block;width:120px;height:44px;border:0;outline:none;color:#ffffff;font-family:${BODY_FONT};font-size:18px;font-weight:700;line-height:44px">`
    : `<strong style="font-family:${BODY_FONT};font-size:18px;color:#ffffff">USS RUNNING</strong>`;

  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">` +
    `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">` +
    `<title>${e(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#efede6;color:#090909;-webkit-text-size-adjust:100%">` +
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${e(preheader)}</div>` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#efede6" style="background:#efede6"><tr><td align="center" style="padding:0">` +
    `<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px">` +
    // Header: logo left, category right.
    `<tr><td bgcolor="#070707" style="background:#070707;padding:20px 24px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>` +
    `<td valign="middle">${brand}</td>` +
    `<td valign="middle" align="right" style="font-family:${BODY_FONT};font-size:14px;line-height:20px;font-weight:700;letter-spacing:0.08em;color:#ffffff;text-transform:uppercase">${e(category)}</td>` +
    `</tr></table></td></tr>` +
    // Hero and body.
    `<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:32px 24px">` +
    (label ? `<p style="margin:0 0 12px;font-family:${BODY_FONT};font-size:14px;line-height:20px;font-weight:700;letter-spacing:0.08em;color:#090909">${e(label)}</p>` : "") +
    `<h1 style="margin:0 0 16px;font-family:${HEADLINE_FONT};font-size:36px;line-height:40px;font-weight:400;text-transform:uppercase;color:#090909">${e(headline)}</h1>` +
    paragraph(introduction) + (story ? paragraph(story) : "") + card + button +
    (showLink ? `<p style="margin:16px 0 0;font-family:${BODY_FONT};font-size:14px;line-height:20px;color:#090909">If the button does not work, copy this link into your browser:<br>${anchor({ label: primary.href, href: primary.href }, "#090909")}</p>` : "") +
    (secondary ? `<p style="margin:16px 0 0;font-family:${BODY_FONT};font-size:16px;line-height:24px">${anchor({ label: secondary.label + " ↗", href: secondary.href }, "#090909")}</p>` : "") +
    (note ? `<p style="margin:16px 0 0;font-family:${BODY_FONT};font-size:14px;line-height:20px;color:#090909">${e(note)}</p>` : "") +
    `</td></tr>` +
    // Footer.
    `<tr><td bgcolor="#070707" style="background:#070707;padding:24px;font-family:${BODY_FONT};font-size:14px;line-height:20px;color:#ffffff">` +
    (social.length ? `<p style="margin:0 0 12px">${social.map(item => anchor(item, "#ffffff")).join(" &middot; ")}</p>` : "") +
    `<p style="margin:0">${e(EMAIL_RECEIPT_REASON)}</p>` +
    `</td></tr></table>` +
    `<!--[if mso]></td></tr></table><![endif]-->` +
    `</td></tr></table></body></html>`;
  return { subject, text, html };
}
