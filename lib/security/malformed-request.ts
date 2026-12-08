/** Dependency-free: imported by proxy.ts. */
/** Percent-encoded "/", "\" or control characters: never part of a real USS path. */
const ENCODED_SEPARATOR = /%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i;
/** Percent-encoded unreserved characters (letters, digits, "-", ".", "_", "~"): non-canonical spellings of real paths. */
const ENCODED_UNRESERVED = /%(?:2d|2e|3[0-9]|4[1-9a-f]|5[0-9a]|5f|6[1-9a-f]|7[0-9a]|7e)/i;
const ACTION_ID = /^[0-9a-f]{40,128}$/i;
const ACTION_CONTENT_TYPES = ["multipart/form-data", "application/x-www-form-urlencoded", "text/plain"];

/**
 * Security hardening Phase 1: requests that Next.js would otherwise turn into a 500 (MODULE_NOT_FOUND for
 * encoded paths, an unparseable router-state header, a malformed or cross-origin server-action POST) get a
 * clean 4xx before any rendering. Returns the status to send, or null for a normal request.
 */
export function malformedRequest(request: Readonly<{ url: string; method: string; headers: Pick<Headers, "get"> }>): 400 | 403 | 404 | null {
  const rawPath = new URL(request.url).pathname;
  if (ENCODED_SEPARATOR.test(rawPath)) return 400;
  if (ENCODED_UNRESERVED.test(rawPath)) return 404;
  const tree = request.headers.get("next-router-state-tree");
  if (tree !== null) {
    try {
      if (tree.length > 16384 || !Array.isArray(JSON.parse(decodeURIComponent(tree)))) return 400;
    } catch {
      return 400;
    }
  }
  const action = request.headers.get("next-action");
  if (action !== null) {
    if (request.method !== "POST" || !ACTION_ID.test(action)) return 400;
    const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!ACTION_CONTENT_TYPES.includes(type)) return 400;
    const origin = request.headers.get("origin");
    if (origin !== null) {
      let originHost: string | null = null;
      try { originHost = new URL(origin).host; } catch { originHost = null; }
      const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
      const host = forwarded || request.headers.get("host") || new URL(request.url).host;
      if (!originHost || originHost !== host) return 403;
    }
  }
  return null;
}
