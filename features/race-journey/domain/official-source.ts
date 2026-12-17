/**
 * Official race links (D02, spec 3). Pure normalization only: links are never fetched (owner ruling 2026-12-16).
 * The result satisfies the uss.race_sources CHECKs in migration 039:
 * - https only, a plain host (no user info, no port), no whitespace, control characters, < > or ";
 * - Instagram: exactly https://www.instagram.com/<handle>/ or /p|reel/<id>/.
 */

export type OfficialSourceKind = "website" | "instagram";
export type OfficialSource = { kind: OfficialSourceKind; originalUrl: string; normalizedUrl: string };
export type OfficialSourceError = "SOURCE_EMPTY" | "SOURCE_INVALID" | "SOURCE_NOT_HTTPS" | "SOURCE_INSTAGRAM_PATH";

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
const INSTAGRAM_RESERVED = new Set(["explore", "accounts", "stories", "direct", "about", "legal", "developer", "tv"]);
const UNSAFE = /[\s\u0000-\u001f\u007f<>"]/;
const DB_URL = /^https:\/\/[^/@:?#]+(\/[^\s\u0000-\u001f\u007f<>"]*)?$/;
const DB_INSTAGRAM = /^https:\/\/www\.instagram\.com\/([A-Za-z0-9_.]{1,30}|(p|reel)\/[A-Za-z0-9_-]{5,40})\/$/;

export function normalizeOfficialSource(raw: string): { ok: true; source: OfficialSource } | { ok: false; error: OfficialSourceError } {
  const original = typeof raw === "string" ? raw.trim() : "";
  if (!original) return { ok: false, error: "SOURCE_EMPTY" };
  if (original.length < 9 || original.length > 2048 || UNSAFE.test(original)) return { ok: false, error: "SOURCE_INVALID" };
  let url: URL;
  try { url = new URL(original); } catch { return { ok: false, error: "SOURCE_INVALID" }; }
  if (url.protocol !== "https:") return { ok: false, error: "SOURCE_NOT_HTTPS" };
  if (url.username || url.password || url.port || !url.hostname.includes(".")) return { ok: false, error: "SOURCE_INVALID" };
  const host = url.hostname.toLowerCase();

  if (INSTAGRAM_HOSTS.has(host)) {
    const parts = url.pathname.split("/").filter(Boolean);
    let path: string | null = null;
    if (parts.length === 1 && /^[A-Za-z0-9_.]{1,30}$/.test(parts[0]) && !INSTAGRAM_RESERVED.has(parts[0].toLowerCase())) path = parts[0];
    else if (parts.length === 2 && (parts[0] === "p" || parts[0] === "reel") && /^[A-Za-z0-9_-]{5,40}$/.test(parts[1])) path = `${parts[0]}/${parts[1]}`;
    if (!path) return { ok: false, error: "SOURCE_INSTAGRAM_PATH" };
    const normalizedUrl = `https://www.instagram.com/${path}/`;
    if (!DB_INSTAGRAM.test(normalizedUrl)) return { ok: false, error: "SOURCE_INSTAGRAM_PATH" };
    return { ok: true, source: { kind: "instagram", originalUrl: original, normalizedUrl } };
  }

  // Website: lower-case host, drop the fragment and tracking parameters, keep the rest of the path and query.
  for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|igshid$)/i.test(key)) url.searchParams.delete(key);
  const query = url.searchParams.toString();
  const path = url.pathname === "/" && !query ? "" : url.pathname;
  const normalizedUrl = `https://${host}${path}${query ? `?${query}` : ""}`;
  if (normalizedUrl.length > 2048 || !DB_URL.test(normalizedUrl)) return { ok: false, error: "SOURCE_INVALID" };
  return { ok: true, source: { kind: "website", originalUrl: original, normalizedUrl } };
}
