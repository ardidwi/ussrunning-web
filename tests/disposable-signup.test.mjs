// Security hardening Phase 1: disposable-domain block on NEW sign-ups only, before any side effect.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./frontend-loader.mjs";

const mocks = { "./server": {}, "./cutover-account": {}, "./verification-actions": {}, "./email-verification": {} };
const { executeAuthFlow } = loader(mocks)("lib/auth/flow-service.ts");
const { isDisposableEmail, emailDomain } = loader({})("lib/auth/disposable-email.ts");
const { authMessages, normalizeAuthCode } = loader({})("lib/auth/auth-errors.ts");

const account = { id: "server-id", email: "member@example.test", status: "active", emailVerifiedAt: "2026-10-14T00:00:00Z" };
function form(values) { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, String(v)); return f; }
const registration = (email) => form({ email, password: "safe-password-123", confirmPassword: "safe-password-123", fullName: "Test Member", consent: true });

/** Every side-effecting dependency counts its calls; the limiter records that it ran first. */
function spyDeps(extra = {}) {
  const calls = { rateLimit: 0, signup: 0, login: 0, account: 0, consent: 0, resend: 0, autoVerify: 0, forgot: 0 };
  const order = [];
  const deps = {
    configured: () => true,
    rateLimit: async (op) => { calls.rateLimit++; order.push("rateLimit:" + op); return { allowed: true }; },
    signup: async () => { calls.signup++; order.push("signup"); return { data: { user: { id: "provider" }, token: "t" } }; },
    login: async () => { calls.login++; order.push("login"); return { data: { user: { id: "provider" } } }; },
    account: async () => { calls.account++; return { ...account, status: "pending_verification", emailVerifiedAt: null }; },
    consent: async () => { calls.consent++; },
    resend: async () => { calls.resend++; return { ok: true, code: "VERIFICATION_ISSUED" }; },
    autoVerify: async () => { calls.autoVerify++; return { ok: true, code: "VERIFICATION_ISSUED" }; },
    verify: async () => ({ ok: true, code: "VERIFICATION_SUCCESS" }),
    forgot: async () => { calls.forgot++; return { data: { status: true } }; },
    reset: async () => ({ data: { status: true } }),
    ...extra,
  };
  return { deps, calls, order };
}

test("domain matching: exact, subdomain, case, trailing dot and punycode; look-alikes that are not subdomains pass", () => {
  for (const blocked of ["a@mailinator.com", "A@MAILINATOR.COM", "a@inbox.mailinator.com", "a@mailinator.com.", " a@yopmail.fr ", "x@euploading.com"])
    assert.equal(isDisposableEmail(blocked), true, blocked);
  for (const allowed of ["a@gmail.com", "a@notmailinator.com", "a@mailinator.com.example.org", "a@mailinator.co", "a@example.test", "not-an-email", "a@@mailinator.com", "@mailinator.com"])
    assert.equal(isDisposableEmail(allowed), false, allowed);
  assert.equal(emailDomain("Runner@Ex.Ample.COM."), "ex.ample.com");
  // A Unicode spelling is compared in its ASCII form; it is not a listed domain, so it is not blocked.
  assert.equal(emailDomain("a@münchen.example"), "xn--mnchen-3ya.example");
  // Custom lists (used by tests and future vetted updates) follow the same subdomain rule.
  assert.equal(isDisposableEmail("a@x.burner.test", new Set(["burner.test"])), true);
});

test("blocked sign-up returns DISPOSABLE_EMAIL after the limiter and before any provider, account, consent or email work", async () => {
  const { deps, calls, order } = spyDeps();
  const result = await executeAuthFlow("register", registration("runner@mailinator.com"), undefined, deps);
  assert.deepEqual(result, { state: "error", code: "DISPOSABLE_EMAIL" });
  assert.deepEqual(order, ["rateLimit:register"], "the existing limiter still runs first");
  for (const side of ["signup", "login", "account", "consent", "resend", "autoVerify"]) assert.equal(calls[side], 0, side + " must not run");
});

test("a rate-limited disposable sign-up still gets the generic limiter result (no policy oracle)", async () => {
  const { deps, calls } = spyDeps({ rateLimit: async () => ({ allowed: false, reason: "limited", retryAfterSeconds: 120 }) });
  const result = await executeAuthFlow("register", registration("runner@mailinator.com"), undefined, deps);
  assert.equal(result.code, "RATE_LIMITED");
  assert.equal(calls.signup, 0);
});

test("permanent addresses still register normally", async () => {
  const { deps, calls } = spyDeps();
  const result = await executeAuthFlow("register", registration(account.email), undefined, deps);
  assert.equal(result.state, "verification_required");
  assert.equal(calls.signup, 1);
});

test("existing accounts on a listed domain can still sign in and recover their password", async () => {
  const { deps, calls } = spyDeps({ account: async () => ({ ...account, email: "old@mailinator.com" }) });
  const login = await executeAuthFlow("login", form({ email: "old@mailinator.com", password: "safe-password-123" }), undefined, deps);
  assert.equal(login.state, "signed_in");
  assert.equal(calls.login, 1);
  const previous = process.env.APP_BASE_URL;
  process.env.APP_BASE_URL = "https://uss.example.test";
  try {
    const forgot = await executeAuthFlow("forgot", form({ email: "old@mailinator.com" }), undefined, deps);
    assert.equal(forgot.state, "recovery_sent");
    assert.equal(calls.forgot, 1);
  } finally { process.env.APP_BASE_URL = previous; }
});

test("DISPOSABLE_EMAIL is a first-class code with a clear message, and the form puts it on the email field", () => {
  assert.equal(normalizeAuthCode("DISPOSABLE_EMAIL"), "DISPOSABLE_EMAIL");
  assert.match(authMessages.DISPOSABLE_EMAIL, /permanent email address/);
  assert.doesNotMatch(authMessages.DISPOSABLE_EMAIL, /registered|exists|already/i, "must not reveal account existence");
  const ui = readFileSync("components/auth/AuthFlow.tsx", "utf8");
  assert.match(ui, /response\.code === "DISPOSABLE_EMAIL"[\s\S]{0,200}email: authMessages\.DISPOSABLE_EMAIL[\s\S]{0,120}focusAfterSubmit\.current = \{ form, field: "email" \}/);
  // Fields are disabled while pending; focus moves only once the form is enabled again (browser-checked in e2e).
  assert.match(ui, /if \(pending \|\| !focusAfterSubmit\.current\) return;[\s\S]{0,200}\.focus\(\);[\s\S]{0,10}\}, \[pending\]\)/);
});

test("incident 2026-12-11: a blocked /join sign-up is reported to the durable audit with the domain only", async () => {
  const reported = [];
  const { deps, calls, order } = spyDeps({ signupBlocked: async (domain) => { reported.push(domain); order.push("audit"); } });
  const result = await executeAuthFlow("register", registration("Runner@Inbox.Mailinator.com"), undefined, deps);
  assert.deepEqual(result, { state: "error", code: "DISPOSABLE_EMAIL" });
  assert.deepEqual(reported, ["inbox.mailinator.com"]);
  assert.deepEqual(order, ["rateLimit:register", "audit"]);
  for (const side of ["signup", "login", "account", "consent", "resend"]) assert.equal(calls[side], 0, side);
  // A failing audit never changes the answer.
  const failing = spyDeps({ signupBlocked: async () => { throw new Error("down"); } });
  assert.deepEqual(await executeAuthFlow("register", registration("a@yopmail.com"), undefined, failing.deps), { state: "error", code: "DISPOSABLE_EMAIL" });
  // Allowed domains are never reported.
  const ok = spyDeps({ signupBlocked: async () => { throw new Error("must not be called"); } });
  assert.notEqual((await executeAuthFlow("register", registration("a@gmail.com"), undefined, ok.deps)).code, "DISPOSABLE_EMAIL");
});
