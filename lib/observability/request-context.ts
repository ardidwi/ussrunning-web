import { randomUUID } from "node:crypto";
import { headers as nextHeaders } from "next/headers";
import { auditNetworkDigest, resolveClientKey, type ClientKey } from "@/lib/security/client-key";

/**
 * Request correlation (D5.3). proxy.ts stamps every request it matches with a fresh UUID in
 * REQUEST_ID_HEADER (overwriting any client-sent value) and echoes it to the client as
 * RESPONSE_REQUEST_ID_HEADER, so a support report can be joined to server logs. Requests the proxy
 * does not match (public pages and their server actions) fall back to Vercel's platform request id,
 * and finally to a generated id. Values are format-checked, so a forged header cannot inject text
 * into log lines; at worst it mislabels its own request.
 */
export const REQUEST_ID_HEADER = "x-uss-request-id";
export const RESPONSE_REQUEST_ID_HEADER = "x-request-id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERCEL_ID = /^[A-Za-z0-9:_-]{8,120}$/;

type HeaderSource = Pick<Headers, "get"> | null | undefined;

export function requestIdFrom(source: HeaderSource): string {
  const own = source?.get(REQUEST_ID_HEADER)?.trim().toLowerCase();
  if (own && UUID.test(own)) return own;
  const platform = source?.get("x-vercel-id")?.trim();
  if (platform && VERCEL_ID.test(platform)) return "vercel:" + platform;
  return "gen:" + randomUUID();
}

/** networkDigest: keyed, namespaced audit digest of the trusted client address (n1:<hex>), or null; never a raw IP. */
export type RequestContext = Readonly<{ requestId: string; clientKey: ClientKey; networkDigest: string | null; headers: HeaderSource }>;

export function contextFromHeaders(source: HeaderSource, env: Readonly<Record<string, string | undefined>> = process.env): RequestContext {
  return { requestId: requestIdFrom(source), clientKey: resolveClientKey(source, env), networkDigest: auditNetworkDigest(source, env), headers: source };
}

/**
 * For server actions and route handlers only (they are always dynamic). Outside a request scope
 * (tests, scripts) the context degrades to a generated id and the coarse client bucket.
 */
export async function currentRequestContext(): Promise<RequestContext> {
  let source: HeaderSource = null;
  try { source = await nextHeaders(); } catch { source = null; }
  return contextFromHeaders(source);
}
