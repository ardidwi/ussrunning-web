import "server-only";
import type { EmailContent } from "./types";

type Link = { label: string; href: string };
export type EmailFooter = Readonly<{ instagram?: string; strava?: string; contactEmail?: string }>;

type Layout = {
  subject: string;
  preheader: string;
  category: string;
  headline: string;
  introduction: string;
  story?: string;
  details?: string[];
  primary: Link;
  secondary?: Link;
  note?: string;
  showLink?: boolean;
  footer?: EmailFooter;
};

function escape(value: string) {
  const replacements: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, character => replacements[character]);
}

function socialLink(value: string | undefined, label: string): Link | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return { label, href: url.href };
  } catch {
    return;
  }
}

export function brandedEmail(layout: Layout): EmailContent {
  const { subject, preheader, category, headline, introduction, story, details, primary, secondary, note, showLink, footer } = layout;
  const reason = "You’re receiving this because you have a USS Running account.";
  const social = [socialLink(footer?.instagram, "Instagram"), socialLink(footer?.strava, "Strava")];
  const email = footer?.contactEmail;
  if (email && /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(email)) {
    social.push({ label: email, href: "mailto:" + email });
  }
  const footerLinks = social.filter((link): link is Link => Boolean(link));
  const action = (link: Link) => [link.label, link.href].join(": ");
  const text = [
    "USS Running", preheader, headline, introduction, story, details?.join("\n"),
    action(primary), secondary && action(secondary), note, ...footerLinks.map(action), reason,
  ].filter(Boolean).join("\n\n");

  const row = (value: string) => "<p style=\"margin:0 0 16px\">" + escape(value) + "</p>";
  const anchor = (link: Link, color: string) => '<a style="color:' + color + ';text-decoration:underline" href="' +
    escape(link.href) + '">' + escape(link.label) + "</a>";
  const cells = details?.map(detail => '<div style="margin:4px 0">' + escape(detail) + "</div>").join("");
  const detailsHtml = cells ? '<div style="border:1px solid #090909;padding:12px;margin:0 0 24px">' + cells + "</div>" : "";
  const cta = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td bgcolor="#ff3b21">' +
    '<a href="' + escape(primary.href) + '" style="display:block;padding:14px 16px;color:#080808;font-size:16px;' +
    'line-height:20px;text-align:center;text-decoration:none;text-transform:uppercase;font-weight:700">' +
    escape(primary.label) + "</a></td></tr></table>";
  const body = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escape(subject) +
    '</title></head><body style="margin:0;background:#efede6;color:#090909;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">' +
    '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">' + escape(preheader.slice(0, 90)) + "</div>" +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;text-align:left">' +
    '<tr><td bgcolor="#070707" style="color:#fff;padding:20px 24px;font-size:14px"><strong>USS RUNNING</strong>' +
    '<span style="padding-left:16px">' + escape(category) + "</span></td></tr>" +
    '<tr><td bgcolor="#ffffff" style="padding:28px 24px">' +
    '<h1 style="margin:0 0 16px;font:normal 36px/1.05 Impact,Arial Narrow Bold,Arial Black,sans-serif;text-transform:uppercase">' +
    escape(headline) + "</h1>" + row(introduction) + (story ? row(story) : "") + detailsHtml + cta +
    (showLink ? '<p style="margin:16px 0;overflow-wrap:anywhere;word-break:break-word">' + anchor({ ...primary, label: primary.href }, "#090909") + "</p>" : "") +
    (secondary ? '<p style="margin:16px 0">' + anchor(secondary, "#090909") + "</p>" : "") +
    (note ? '<p style="margin:16px 0 0;font-size:14px">' + escape(note) + "</p>" : "") + "</td></tr>" +
    '<tr><td bgcolor="#070707" style="color:#fff;padding:20px 24px;font-size:14px">' +
    (footerLinks.length ? '<p style="margin:0 0 16px">' + footerLinks.map(link => anchor(link, "#ffffff")).join(" · ") + "</p>" : "") +
    escape(reason) + "</td></tr></table></td></tr></table></body></html>";
  return { subject, text, html: body };
}
