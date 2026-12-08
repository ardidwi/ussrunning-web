import { createHash, createHmac, hkdfSync } from "node:crypto";
import { isIP } from "node:net";

/**
 * Client network identity for abuse controls (D5.1).
 *
 * Only ONE header is ever trusted, and only on Vercel (VERCEL=1): `x-real-ip`. Vercel's edge sets it
 * (and overwrites `x-forwarded-for` / `x-vercel-forwarded-for`) from the TCP peer, so a client cannot
 * choose it; it is also what `@vercel/functions` ipAddress() reads. Every other header - including
 * `x-forwarded-for`, `forwarded`, `cf-connecting-ip`, `true-client-ip` and `x-client-ip` - is
 * client-controllable on a direct request and is ignored.
 *
 * Off Vercel (local development, CI, a misconfigured or unknown host) there is no trustworthy client
 * address, so every caller shares one coarse bucket with a higher ceiling. That keeps a global brake
 * without letting a spoofed header mint unlimited fresh buckets.
 *
 * The address is never stored or logged: it is reduced (IPv6 to its /64 network, IPv4-mapped IPv6 to
 * IPv4) and keyed-hashed before it reaches the database.
 */
export const TRUSTED_PLATFORM_IP_HEADER = "x-real-ip";

export type ClientKey = Readonly<{
  kind: "network" | "coarse";
  /** Keyed SHA-256 hex digest; safe to persist. */
  hash: string;
}>;

type Env = Readonly<Record<string, string | undefined>>;
type HeaderSource = Pick<Headers, "get"> | null | undefined;

let derived: { secret: string | undefined; key: Buffer } | undefined;

/**
 * Hashing key derived (HKDF) from the existing auth cookie secret with a dedicated label, so no new
 * environment variable is required and the cookie secret itself is never used directly. Rotating that
 * secret only resets rate-limit counters. Without it (local development) a fixed, public key is used;
 * hashes are then merely pseudonymous, which is acceptable because counters expire within two windows.
 */
function hashKey(env: Env): Buffer {
  const secret = env.NEON_AUTH_COOKIE_SECRET?.trim() || undefined;
  if (derived && derived.secret === secret) return derived.key;
  const key = secret
    ? Buffer.from(hkdfSync("sha256", secret, "uss-abuse-controls", "rate-limit-subject-v1", 32))
    : createHash("sha256").update("uss-abuse-controls/unkeyed-development-v1").digest();
  derived = { secret, key };
  return key;
}

/** Keyed digest for one namespaced subject (client network, normalized email, account id). */
export function subjectHash(namespace: string, value: string, env: Env = process.env): string {
  return createHmac("sha256", hashKey(env)).update(namespace).update("\u0000").update(value).digest("hex");
}

function expandIpv6(address: string): number[] | null {
  let value = address.toLowerCase();
  const zone = value.indexOf("%");
  if (zone >= 0) value = value.slice(0, zone);
  let tail: number[] = [];
  const dotted = value.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const octets = dotted[2].split(".").map(Number);
    if (octets.some(octet => octet > 255)) return null;
    tail = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    value = dotted[1].endsWith("::") ? dotted[1] : dotted[1].slice(0, -1);
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parse = (part: string) => (part ? part.split(":").map(group => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN)) : []);
  const head = parse(halves[0]), rest = halves.length === 2 ? parse(halves[1]) : [];
  if (halves.length === 2 && head.length + rest.length + tail.length > 7) return null;
  const groups = halves.length === 2
    ? [...head, ...Array(8 - head.length - rest.length - tail.length).fill(0), ...rest, ...tail]
    : [...head, ...tail];
  return groups.length === 8 && groups.every(group => Number.isInteger(group) && group >= 0 && group <= 0xffff) ? groups : null;
}

/** Canonical network identity, or null when the value is not exactly one IP address. */
export function normalizeClientAddress(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > 64) return null;
  const family = isIP(value);
  if (family === 4) return "v4:" + value.split(".").map(Number).join(".");
  if (family !== 6) return null;
  const groups = expandIpv6(value);
  if (!groups) return null;
  // IPv4-mapped (::ffff:a.b.c.d) is the IPv4 client.
  if (groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff) {
    return "v4:" + [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join(".");
  }
  // One residential/cloud allocation is usually a whole /64: bucket by network, not by address.
  return "v6:" + groups.slice(0, 4).map(group => group.toString(16)).join(":") + "::/64";
}

export function resolveClientKey(headers: HeaderSource, env: Env = process.env): ClientKey {
  if (env.VERCEL === "1" && headers) {
    const network = normalizeClientAddress(headers.get(TRUSTED_PLATFORM_IP_HEADER));
    if (network) return { kind: "network", hash: subjectHash("client-network", network, env) };
  }
  return { kind: "coarse", hash: subjectHash("client-network", "coarse", env) };
}

let auditDerived: { secret: string; key: Buffer } | undefined;
/**
 * Keyed network digest for audit correlation (security hardening Phase 1). Independent of the rate-limit
 * key (its own HKDF label), so audit digests cannot be joined to rate-limit buckets and either key can rotate
 * alone. Returns null unless the request came through Vercel's trusted edge AND the cookie secret is
 * configured: there is no coarse/shared or unkeyed fallback, and the raw address is never returned or stored.
 */
export function auditNetworkDigest(headers: HeaderSource, env: Env = process.env): string | null {
  const secret = env.NEON_AUTH_COOKIE_SECRET?.trim();
  if (!secret || env.VERCEL !== "1" || !headers) return null;
  const network = normalizeClientAddress(headers.get(TRUSTED_PLATFORM_IP_HEADER));
  if (!network) return null;
  if (!auditDerived || auditDerived.secret !== secret) {
    auditDerived = { secret, key: Buffer.from(hkdfSync("sha256", secret, "uss-audit-correlation", "audit-network-digest-v1", 32)) };
  }
  return "n1:" + createHmac("sha256", auditDerived.key).update(network).digest("hex");
}
