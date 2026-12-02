/**
 * Log redaction layer (D5.3). Every structured log line passes through redactLogValue before it is
 * written, so callers cannot accidentally emit:
 * - passwords, raw verification/reset tokens, session cookies, Authorization headers, API keys
 *   (key-name rules: the value is dropped whatever it looks like);
 * - Resend keys, bearer tokens, JWTs, long opaque tokens, connection strings, credential-bearing URLs
 *   and signed object-storage URLs (value-pattern rules, applied to every string, any key);
 * - unnecessary PII: email addresses (pattern and key), names, phone numbers, IP addresses, barcodes;
 * - raw Error messages/stacks (provider and SQL messages can embed parameters or hostnames): only a
 *   code-shaped `code`/SQLSTATE and the error class name survive.
 * Output is bounded in depth, breadth and string length.
 */
export const REDACTED = "[redacted]";

const SECRET_KEY = /pass(word|wd|phrase)?$|secret|token|cookie|authori[sz]ation|api[-_]?key|credential|signature|private[-_]?key|connection|dsn|database[-_]?url|^otp$|^proof$|session(id)?$|^jwt$|^sig$|^bearer$|^set[-_]?cookie$/i;
const PII_KEY = /e[-_]?mail|recipient|^to$|phone|mobile|full[-_]?name|display[-_]?name|first[-_]?name|last[-_]?name|^name$|address|^ip$|ip[-_]?address|client[-_]?ip|forwarded|barcode|member[-_]?number|birth|emergency/i;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATTERNS: readonly [RegExp, string][] = [
  // Any URL with userinfo, or any database/cache connection string.
  [/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqps?):\/\/\S+/gi, "[redacted:connection-string]"],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]*@\S+/gi, "[redacted:credential-url]"],
  // Pre-signed object storage / CDN URLs: the query string IS the credential.
  [/\bhttps?:\/\/\S*[?&](?:x-amz-[a-z-]+|signature|sig|se|sp|sv|token|expires|key-pair-id|policy)=\S*/gi, "[redacted:signed-url]"],
  [/\bBearer\s+[^\s,;]+/gi, "Bearer " + REDACTED],
  [/\bBasic\s+[A-Za-z0-9+/=]{8,}/g, "Basic " + REDACTED],
  [/\bre_[A-Za-z0-9_-]{6,}/g, "[redacted:api-key]"],
  [/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g, "[redacted:api-key]"],
  [/\bAKIA[0-9A-Z]{12,}/g, "[redacted:access-key]"],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, "[redacted:jwt]"],
  [/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[A-Za-z]{2,}/g, "[redacted:email]"],
  // Cookie-style pairs for well-known auth cookies.
  [/\b[\w.-]*(?:session|auth)[\w.-]*=[^\s;,]+/gi, "[redacted:cookie]"],
];
// Long opaque runs (verification tokens are 43 base64url chars; hashes 64 hex). UUIDs are allowed.
const OPAQUE = /[A-Za-z0-9_-]{32,}/g;

const MAX_DEPTH = 4, MAX_KEYS = 30, MAX_ITEMS = 20, MAX_STRING = 300;

export function redactString(input: string): string {
  let value = input.length > 4 * MAX_STRING ? input.slice(0, 4 * MAX_STRING) : input;
  for (const [pattern, replacement] of PATTERNS) value = value.replace(pattern, replacement);
  value = value.replace(OPAQUE, match => (UUID.test(match) ? match : "[redacted:opaque]"));
  // Control characters (including CR/LF) cannot forge extra log lines.
  value = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ");
  return value.length > MAX_STRING ? value.slice(0, MAX_STRING) + "..." : value;
}

function redactError(error: Error): Record<string, unknown> {
  const raw = (error as { code?: unknown }).code;
  const code = typeof raw === "string" && /^[A-Z0-9_]{2,64}$/.test(raw) ? raw : undefined;
  return { error: /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : "Error", ...(code ? { code } : {}) };
}

export function redactLogValue(value: unknown, key = "", depth = 0): unknown {
  if (key && SECRET_KEY.test(key)) return value === undefined || value === null ? value : REDACTED;
  if (key && PII_KEY.test(key)) return value === undefined || value === null ? value : "[redacted:pii]";
  if (value === null || value === undefined || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return redactString(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Error) return redactError(value);
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map(item => redactLogValue(item, "", depth + 1));
  if (value instanceof Headers || value instanceof URLSearchParams || value instanceof Map) return "[redacted:collection]";
  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>).slice(0, MAX_KEYS)) {
      const safeKey = /^[A-Za-z0-9_.-]{1,64}$/.test(entryKey) ? entryKey : "_key";
      const redacted = redactLogValue(entryValue, entryKey, depth + 1);
      if (redacted !== undefined) output[safeKey] = redacted;
    }
    return output;
  }
  return undefined;
}
