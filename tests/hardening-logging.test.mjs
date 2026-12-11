// D5.3 structured logging: the redaction layer provably drops secrets and unnecessary PII, request
// correlation ids are format-checked, and the instrumented flows emit code-only lines.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { loader } from "./frontend-loader.mjs";

const load = loader();
const { redactLogValue, redactString } = load("lib/observability/redact.ts");
const logger = load("lib/observability/logger.ts");
const context = load("lib/observability/request-context.ts");
const captured = [];
logger.setLogSink((line, level) => captured.push({ line, level }));

const SECRETS = {
  password: "Hunter2-Password!",
  resendKey: "re_AbCdEf123456_SECRETKEY",
  token: "Zx9_Qw8-Er7Ty6Ui5Op4As3Df2Gh1Jk0Lz9Xc8Vb7Nm6",
  cookie: "__Secure-neon-auth.session_token=abc.def.ghi",
  bearer: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl",
  connection: "postgresql://owner:s3cr3t@ep-cool-host.eu-central-1.aws.neon.tech/uss?sslmode=require",
  signedUrl: "https://bucket.s3.example.test/member-avatars/abc.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAEXAMPLE%2F2026&X-Amz-Signature=deadbeef",
  email: "runner.one+tag@example.com",
  awsKey: "AKIAIOSFODNN7EXAMPLE",
};

test("key-based rules drop secret and PII fields whatever their content", () => {
  const out = redactLogValue({
    password: SECRETS.password, confirmPassword: "x", newPassword: "y", token: "short", resetToken: "abc",
    authorization: "anything", Cookie: "a=b", "set-cookie": "c=d", apiKey: "k", RESEND_API_KEY: "k2",
    secret: "s", cookieSecret: "s2", connectionString: "c", DATABASE_URL: "d", signature: "sig", credentials: { a: 1 },
    email: "a@b.co", recipient: "r@b.co", fullName: "Ada Lovelace", phone: "+15550100", ip: "203.0.113.9", barcode: "B",
    code: "EMAIL_DELIVERY_FAILED", scope: "auth.login.network", deliveryId: "0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21", count: 3,
  });
  for (const key of ["password", "confirmPassword", "newPassword", "token", "resetToken", "authorization", "Cookie", "set-cookie", "apiKey", "RESEND_API_KEY", "secret", "cookieSecret", "connectionString", "DATABASE_URL", "signature", "credentials"])
    assert.equal(out[key], "[redacted]", key);
  for (const key of ["email", "recipient", "fullName", "phone", "ip", "barcode"]) assert.equal(out[key], "[redacted:pii]", key);
  assert.equal(out.code, "EMAIL_DELIVERY_FAILED");
  assert.equal(out.scope, "auth.login.network");
  assert.equal(out.deliveryId, "0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21", "UUID correlation ids survive");
  assert.equal(out.count, 3);
});

test("value-pattern rules catch secrets embedded in free text under innocent keys", () => {
  // A bare password in prose has no detectable shape: passwords are only ever dropped by key (test 1).
  for (const [name, secret] of Object.entries(SECRETS).filter(([name]) => name !== "password")) {
    const text = redactString(`note: failed with ${secret} while processing`);
    assert.ok(!text.includes(secret), name + " leaked: " + text);
  }
  const { password: _password, ...shaped } = SECRETS;
  const all = JSON.stringify(redactLogValue({ detail: Object.values(shaped).join(" | "), nested: { deeper: [SECRETS.connection, { why: SECRETS.signedUrl }] } }));
  for (const [name, secret] of Object.entries(shaped)) assert.ok(!all.includes(secret), name);
  for (const fragment of ["s3cr3t", "ep-cool-host", "X-Amz-Signature", "SECRETKEY", "runner.one"]) assert.ok(!all.includes(fragment), fragment);
});

test("errors keep only a code-shaped code and class name; output is bounded and single-line", () => {
  const error = Object.assign(new Error(`insert failed for ${SECRETS.email} at ${SECRETS.connection}`), { code: "23505" });
  const typed = Object.assign(new TypeError("fetch failed"), { code: "ECONNREFUSED" });
  assert.deepEqual(redactLogValue({ cause: error }), { cause: { error: "Error", code: "23505" } }, "SQLSTATE survives; the message never does");
  assert.deepEqual(redactLogValue({ cause: Object.assign(new Error("x"), { code: "has spaces " + SECRETS.email }) }), { cause: { error: "Error" } });
  assert.deepEqual(redactLogValue({ cause: typed }), { cause: { error: "TypeError", code: "ECONNREFUSED" } });
  const huge = redactString("a b ".repeat(5000));
  assert.ok(huge.length <= 303);
  assert.ok(!redactString("line1\r\nline2\u2028line3").match(/[\r\n\u2028]/));
  let deep = { v: 1 };
  for (let i = 0; i < 10; i++) deep = { next: deep };
  assert.match(JSON.stringify(redactLogValue(deep)), /\[truncated\]/);
  assert.equal(redactLogValue(Array.from({ length: 100 }, (_, i) => i)).length, 20);
  assert.equal(redactLogValue({ headers: new Headers({ authorization: "Bearer x" }) }).headers, "[redacted:collection]");
});

test("logger writes one JSON line with fixed fields that context cannot override, and never throws", () => {
  captured.length = 0;
  logger.logEvent("warn", "auth.failure", { operation: "login", code: "INVALID_CREDENTIALS", event: "spoofed", level: "info", email: SECRETS.email, password: SECRETS.password }, "0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21");
  assert.equal(captured.length, 1);
  const entry = JSON.parse(captured[0].line);
  assert.equal(entry.event, "auth.failure");
  assert.equal(entry.level, "warn");
  assert.equal(entry.requestId, "0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21");
  assert.ok(!captured[0].line.includes(SECRETS.email) && !captured[0].line.includes(SECRETS.password));
  assert.ok(!captured[0].line.includes("\n"));
  logger.logEvent("info", "auth.failure", {}, "forged\nrequest id");
  assert.equal(JSON.parse(captured[1].line).requestId, undefined, "malformed ids are dropped");
  const circular = {}; circular.self = circular;
  assert.doesNotThrow(() => logger.logEvent("error", "db.connectivity_failure", circular));
  const restore = logger.setLogSink(() => { throw new Error("sink down"); });
  assert.doesNotThrow(() => logger.logEvent("error", "db.connectivity_failure", {}));
  restore();
});

test("request correlation: proxy id preferred, platform id next, forged values rejected", () => {
  const h = values => new Headers(values);
  const id = "6f1c2a8e-1b2c-4d3e-8f90-0a1b2c3d4e5f";
  assert.equal(context.requestIdFrom(h({ "x-uss-request-id": id, "x-vercel-id": "iad1::abcde-1700000000000-0123456789ab" })), id);
  assert.equal(context.requestIdFrom(h({ "x-vercel-id": "iad1::abcde-1700000000000-0123456789ab" })), "vercel:iad1::abcde-1700000000000-0123456789ab");
  for (const forged of ["not-a-uuid", id + "\nINJECT", "<script>"]) assert.match(context.requestIdFrom({ get: name => (name === "x-uss-request-id" ? forged : null) }), /^gen:[0-9a-f-]{36}$/);
  assert.match(context.requestIdFrom(h({ "x-vercel-id": "bad id with spaces" })), /^gen:/);
  assert.match(context.requestIdFrom(null), /^gen:/);
});

test("database connectivity classification separates outages from ordinary SQL outcomes", () => {
  const { isConnectivityFailure } = loader({ "@neondatabase/serverless": { neon: () => ({}) } })("lib/db/client.ts");
  assert.equal(isConnectivityFailure(Object.assign(new Error("fetch failed"), {})), true);
  assert.equal(isConnectivityFailure({ code: "08006" }), true);
  assert.equal(isConnectivityFailure({ code: "57P01" }), true);
  assert.equal(isConnectivityFailure({ code: "53300" }), true);
  for (const code of ["23505", "23514", "42501", "22023", "40001"]) assert.equal(isConnectivityFailure({ code }), false, code);
});

test("instrumented flows log code-only events and no source logs raw values with console", () => {
  const files = [];
  const walk = dir => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else if (/\.(ts|tsx)$/.test(name)) files.push(path); } };
  for (const root of ["app", "lib", "features"]) walk(root);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (file.replaceAll("\\", "/").endsWith("lib/observability/logger.ts")) continue;
    assert.doesNotMatch(text, /console\.(log|info|warn|error|debug)\(/, file + " must use lib/observability/logger");
  }
  const expectations = {
    "lib/auth/flow-actions.ts": /"auth\.failure"/,
    "lib/auth/email-verification.ts": /"email\.verification"/,
    "lib/email/service.ts": /"email\.provider_accepted"[\s\S]*"email\.provider_timeout"[\s\S]*"email\.delivery_state_uncertain"/,
    "lib/notifications/notification-job.ts": /'notification\.delivery_step_failed'/,
    "app/api/jobs/notifications/route.ts": /"notification\.job_completed"[\s\S]*"notification\.job_failed"/,
    "app/api/jobs/event-crew-retention/route.ts": /"retention\.job_completed"[\s\S]*"retention\.job_failed"/,
    "lib/media/media-service.ts": /'storage\.failure'/,
    "lib/checkin/check-in-service.ts": /'scanner\.failure'/,
    "lib/db/client.ts": /"db\.connectivity_failure"/,
  };
  for (const [file, pattern] of Object.entries(expectations)) assert.match(readFileSync(file, "utf8"), pattern, file);
});

test("email outcome logging distinguishes provider acceptance from failure and never logs the recipient", async () => {
  captured.length = 0;
  const rows = [];
  const service = loader({ "@/lib/observability/logger": logger, "@/lib/db": { query: async (text) => { rows.push(text); return text.includes("RETURNING idempotency_key") ? [{ idempotency_key: "verification/abc" }] : []; } } })("lib/email/service.ts");
  const content = { subject: "s", html: "<p>h</p>", text: "t" };
  const recipient = "private.person@example.com";
  await service.sendTransactionalEmail("0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21", recipient, content, "from@example.com", { name: "resend", send: async () => ({ ok: true, messageId: "msg_123" }) });
  await service.sendTransactionalEmail("0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21", recipient, content, "from@example.com", { name: "resend", send: async () => ({ ok: false, code: "EMAIL_PROVIDER_TIMEOUT", retryable: true }) });
  await service.sendTransactionalEmail("0b4e7e2a-6f0f-4c8f-9a43-3c7b5b0f8f21", recipient, content, "from@example.com", { name: "resend", send: async () => ({ ok: false, code: "EMAIL_DELIVERY_FAILED" }) });
  const events = captured.map(c => JSON.parse(c.line).event);
  assert.deepEqual(events, ["email.provider_accepted", "email.provider_timeout", "email.provider_rejected"]);
  assert.ok(!captured.some(c => c.line.includes("private.person") || c.line.includes("msg_123")));
});
