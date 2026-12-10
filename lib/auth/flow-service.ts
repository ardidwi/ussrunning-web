import "server-only";
import { getAuth, isAuthConfigured } from "./server";
import { getCutoverAccount, recordSignupPrivacy } from "./cutover-account";
import { requestOwnEmailVerification } from "./verification-actions";
import { issueEmailVerification, verifyEmailProof } from "./email-verification";
import { outboxIsHolding } from "@/lib/email/outbox";
import type { EmailStatus } from "./contract";
import { logEvent } from "@/lib/observability/logger";
import { normalizeAuthCode } from "./auth-errors";
import { emailDomain, isDisposableEmail, registerDomainCheck } from "./disposable-email";
import { getClientAuthPolicy } from "./policy";
import { validateAuth } from "./validation";
import { eventReturnPath, safeReturnPath } from "./return-path";
import type { AuthInput, AuthOperation, AuthResult } from "./contract";
import type { CurrentAccount } from "./types";
import type { VerificationResult } from "@/lib/email/types";
import { currentRequestContext } from "@/lib/observability/request-context";
import { enforceRateLimits, type RateLimitCheck, type RateLimitDecision } from "@/lib/security/rate-limit";
import type { ClientKey } from "@/lib/security/client-key";
import { assessAuthChallenge, type ChallengeOutcome } from "./challenge";
import { recordSecurityDenial } from "@/lib/security/security-audit";
type Reply = { data?: unknown; error?: { code?: string; status?: number } | null };
export type AuthFlowDependencies = {
  configured(): boolean;
  login(email: string, password: string): Promise<Reply>;
  signup(email: string, password: string, name: string): Promise<Reply>;
  account(): Promise<CurrentAccount | null>;
  /** Durable record of a blocked disposable sign-up: domain only. Optional for older test doubles. */
  signupBlocked?(domain: string): Promise<unknown>;
  consent(account: CurrentAccount): Promise<void>;
  resend(returnTo?: string): Promise<VerificationResult>;
  /** Automatic send on sign-in of a pending account: only when no unexpired link exists. Optional for older test doubles. */
  autoVerify?(account: CurrentAccount, returnTo?: string): Promise<VerificationResult>;
  verify(token: string): Promise<VerificationResult>;
  forgot(email: string, redirectTo: string): Promise<Reply>;
  reset(password: string, token: string): Promise<Reply>;
  /** D5.1 durable abuse limits. Optional only for unit-test doubles; production always supplies it. */
  rateLimit?(operation: AuthOperation, email: string | undefined): Promise<RateLimitDecision>;
  /** Outbox is holding verification emails (quota): the neutral signup result matches what a new signup sees. */
  outboxHolding?(): Promise<boolean>;
  /** Turnstile (off unless the owner turns it on). Optional only for unit-test doubles; production always supplies it. */
  challenge?(operation: AuthOperation, email: string | undefined, token: string | null): Promise<ChallengeOutcome>;
};
/** Which durable buckets each public operation consumes (verify is a 256-bit single-use proof: none). */
export function authRateLimitChecks(operation: AuthOperation, client: ClientKey, email?: string): RateLimitCheck[] {
  switch (operation) {
    case "login": return [{ scope: "auth.login.network", client }, ...(email ? [{ scope: "auth.login.account" as const, identity: email }] : [])];
    case "register": {
      const domain = email ? registerDomainCheck(email) : null;
      return [
        { scope: "auth.register.network", client },
        ...(domain ? [domain] : []),
        ...(email ? [{ scope: "auth.register.account" as const, identity: email }] : []),
      ];
    }
    case "forgot": return [{ scope: "auth.forgot.network", client }, ...(email ? [{ scope: "auth.forgot.account" as const, identity: email }] : [])];
    case "reset": return [{ scope: "auth.reset.network", client }];
    case "resend": return [{ scope: "auth.resend.network", client }];
    default: return [];
  }
}
const production: AuthFlowDependencies = {
  configured: isAuthConfigured,
  login: (email, password) => getAuth().signIn.email({ email, password }),
  signup: (email, password, name) => getAuth().signUp.email({ email, password, name }),
  account: getCutoverAccount, consent: recordSignupPrivacy,
  resend: requestOwnEmailVerification, verify: verifyEmailProof,
  autoVerify: (account, returnTo) => issueEmailVerification(account.id, { onlyWithoutLiveLink: true, returnTo }),
  outboxHolding: () => outboxIsHolding(),
  forgot: (email, redirectTo) => getAuth().requestPasswordReset({ email, redirectTo }),
  reset: (newPassword, token) => getAuth().resetPassword({ newPassword, token }),
  async rateLimit(operation, email) {
    const context = await currentRequestContext();
    return enforceRateLimits(authRateLimitChecks(operation, context.clientKey, email), context.requestId);
  },
  async signupBlocked(domain) {
    const context = await currentRequestContext();
    return recordSecurityDenial({ kind: "signup_blocked", status: 403, scope: "auth.register", code: "DISPOSABLE_EMAIL", domain, requestId: context.requestId, networkDigest: context.networkDigest });
  },
  async challenge(operation, email, token) {
    const context = await currentRequestContext();
    const outcome = await assessAuthChallenge(operation, { email, token, client: context.clientKey });
    if (outcome === "failed") await recordSecurityDenial({ kind: "challenge_failed", status: 403, scope: "auth." + operation, code: "CHALLENGE_FAILED", requestId: context.requestId, networkDigest: context.networkDigest });
    return outcome;
  },
};
const keys: Record<AuthOperation, readonly string[]> = { login: ["email","password","challengeToken"], register: ["email","password","confirmPassword","fullName","consent","challengeToken"], verify: ["token"], resend: [], forgot: ["email","challengeToken"], reset: ["password","confirmPassword","token","challengeToken"] };
/**
 * P0a hotfix: where a failure came from, attached to the result (not logged here) so runAuthOperation can put it on
 * the same `auth.failure` line as the requestId. rawCode is kept only when it is identifier-shaped; any other
 * string (which could be a provider message containing personal data) is reduced to its kind and length.
 */
export type FailureDiagnostic = { path: string; rawCodeType: string; rawCode?: string; status?: number };
const failureDiagnostics = new WeakMap<object, FailureDiagnostic>();
export function failureDiagnostic(result: AuthResult): FailureDiagnostic | undefined { return failureDiagnostics.get(result); }
function describeRawCode(code: unknown): Pick<FailureDiagnostic, "rawCodeType" | "rawCode"> {
  if (typeof code === "string") return /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(code) || /^[0-9A-Z]{5}$/.test(code) ? { rawCodeType: "string", rawCode: code } : { rawCodeType: "string", rawCode: `non-identifier(len=${code.length})` };
  if (typeof code === "number" && Number.isFinite(code)) return { rawCodeType: "number", rawCode: String(code) };
  return { rawCodeType: code === null ? "null" : typeof code };
}
function fail(code: unknown, reset = false, path = "internal", status?: unknown): AuthResult {
  const normalized = normalizeAuthCode(code, reset);
  // An unmapped provider code would otherwise surface only as UNKNOWN_ERROR. Log the code name itself (never a
  // message, email or token) when it is a plain constant, so the mapping can be fixed from production logs.
  if (normalized === "UNKNOWN_ERROR" && typeof code === "string" && /^[A-Za-z][A-Za-z0-9_]{1,63}$/.test(code)) logEvent("warn", "auth.unmapped_code", { providerCode: code });
  const result: AuthResult = { state: "error", code: normalized };
  if (normalized === "UNKNOWN_ERROR" || path !== "internal")
    failureDiagnostics.set(result, { path, ...describeRawCode(code), ...(typeof status === "number" && Number.isInteger(status) ? { status } : {}) });
  return result;
}
type ProviderError = { code?: unknown; status?: unknown; message?: unknown };
const EXISTING_IDENTITY_CODES = new Set(["USER_ALREADY_EXISTS", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", "user_already_exists", "email_exists"]);
/**
 * P0a hotfix: the SDK collapses some Better Auth errors into `validation_failed` (an existing email is a 422
 * USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL; a breached password is a 400 PASSWORD_COMPROMISED). The provider's own
 * message disambiguates; it is only matched here, never logged or shown.
 */
export function classifyProviderError(error: ProviderError): "existing_identity" | "password_rejected" | undefined {
  const code = typeof error.code === "string" ? error.code : "";
  if (EXISTING_IDENTITY_CODES.has(code)) return "existing_identity";
  if (code !== "validation_failed" && code !== "") return undefined;
  const message = typeof error.message === "string" ? error.message.toLowerCase() : "";
  if (/already (exists|registered)|use another email/.test(message)) return "existing_identity";
  if (/compromis|breach|pwned|too common|data leak/.test(message)) return "password_rejected";
  return undefined;
}
/** Provider error: classified before normalising; the diagnostic always records the provider's raw code and status. */
function providerFail(path: string, error: ProviderError, reset = false): AuthResult {
  const effective = error.status === 429 ? "RATE_LIMITED" : classifyProviderError(error) === "password_rejected" ? "PASSWORD_REJECTED" : error.code || "AUTH_UNAVAILABLE";
  const result = fail(effective, reset, path);
  failureDiagnostics.set(result, { path, ...describeRawCode(error.code), ...(typeof error.status === "number" && Number.isInteger(error.status) ? { status: error.status } : {}) });
  return result;
}
/** Where an auth flow was when it stopped; logged so production failures can be located without PII. */
export type AuthFlowStep = "rate_limit" | "challenge" | "provider_signup" | "provider_login" | "account" | "consent" | "verification_send" | "provider_other";
/**
 * P0a: a thrown error used to become UNKNOWN_ERROR with nothing logged (a SQLSTATE such as 42501 is not a
 * provider constant). Log the step, the error class and a code-shaped code only (the redaction layer drops
 * messages, stacks, emails and tokens), then keep the existing public result.
 */
function flowException(operation: AuthOperation, step: AuthFlowStep, error: unknown): AuthResult {
  const hasCode = Boolean(error && typeof error === "object" && "code" in error);
  const raw = hasCode ? (error as { code?: unknown }).code : undefined;
  logEvent("error", "auth.flow_exception", { operation, step, codeType: hasCode ? typeof raw : "none", cause: error instanceof Error ? error : { error: "NonError" } });
  // Public result unchanged from before P0a: an error's own code when it has one, otherwise AUTH_UNAVAILABLE.
  return fail(hasCode ? raw : "AUTH_UNAVAILABLE", false, `exception:${step}`);
}
/** P0a: the neutral "sign in to continue" register result is deliberately indistinguishable to the visitor; log why. */
type RegisterOutcome = "existing_identity" | "post_signup_signin_failed" | "no_session_account";
async function neutralRegister(deps: AuthFlowDependencies, email: string | undefined, reason: RegisterOutcome, providerCode?: unknown): Promise<AuthResult> {
  const code = typeof providerCode === "string" && /^[A-Za-z0-9_]{2,64}$/.test(providerCode) ? providerCode : undefined;
  logEvent(reason === "existing_identity" ? "info" : "warn", "auth.register_outcome", { reason, ...(code ? { providerCode: code } : {}) });
  let holding = false;
  try { holding = deps.outboxHolding ? await deps.outboxHolding() : false; } catch { holding = false; }
  return { state: "verification_required", email, requiresSignIn: true, emailStatus: holding ? "waiting" : "sent" };
}
/** Delivery outcomes the member sees as a state of their email, never as an error. */
function emailStatusOf(result: VerificationResult | undefined): EmailStatus | undefined {
  if (!result) return undefined;
  if (result.code === "VERIFICATION_QUEUED") return "waiting";
  if (result.code === "VERIFICATION_ISSUED" || result.code === "VERIFICATION_RESEND_COOLDOWN") return "sent";
  if (result.code === "VERIFICATION_RATE_LIMITED") return "limited";
  return undefined;
}
/** Signup returned a session token (provider auto sign-in). Without one, the new identity has no session yet. */
function hasSessionToken(data: unknown): boolean {
  return Boolean(data && typeof data === "object" && "token" in data && typeof data.token === "string" && data.token.length > 0);
}
function verification(result: VerificationResult, resend: boolean): AuthResult {
  if (result.code === "ACCOUNT_ALREADY_ACTIVE") return { state: "already_verified" };
  const status = resend ? emailStatusOf(result) : undefined;
  if (status) return { state: "resend_sent", emailStatus: status, retryAfterSeconds: result.retryAfterSeconds };
  if (result.ok && result.code === (resend ? "VERIFICATION_ISSUED" : "VERIFICATION_SUCCESS")) return { state: resend ? "resend_sent" : "verified", retryAfterSeconds: result.retryAfterSeconds };
  if (result.ok) return { state: "error", code: "AUTH_UNAVAILABLE" };
  const failed: AuthResult = { state: "error", code: normalizeAuthCode(result.code), retryAfterSeconds: result.retryAfterSeconds };
  if (failed.code === "UNKNOWN_ERROR") failureDiagnostics.set(failed, { path: resend ? "verification_resend" : "verification_verify", ...describeRawCode(result.code) });
  return failed;
}
export async function executeAuthFlow(operation: AuthOperation, form: FormData, returnTo?: string, deps = production): Promise<AuthResult> {
  if (!Object.hasOwn(keys, operation) || !(form instanceof FormData)) return fail("VALIDATION_ERROR");
  for (const [key, value] of form.entries()) if (!keys[operation].includes(key) || typeof value !== "string" || value.length > 2048 || form.getAll(key).length !== 1) return fail("VALIDATION_ERROR");
  const input: AuthInput = { email: String(form.get("email") ?? "").trim().toLowerCase(), password: String(form.get("password") ?? ""), confirmPassword: String(form.get("confirmPassword") ?? ""), fullName: String(form.get("fullName") ?? "").trim(), consent: form.get("consent") === "true" };
  if (!["resend","verify"].includes(operation) && Object.keys(validateAuth(operation, input, getClientAuthPolicy())).length) return fail("VALIDATION_ERROR");
  if (operation === "register" && /[<>\x00-\x1f]/.test(input.fullName!)) return fail("VALIDATION_ERROR");
  const token = String(form.get("token") ?? "");
  let step: AuthFlowStep = "provider_other";
  try {
    if (operation === "verify") {
      const outcome = verification(await deps.verify(token), false);
      if (outcome.state !== "verified" && outcome.state !== "already_verified") return outcome;
      try { const account = await deps.account(); return { ...outcome, accountStatus: account?.status ?? "unknown" }; }
      catch { return { ...outcome, accountStatus: "unknown" }; }
    }
    if (!deps.configured()) return fail("AUTH_UNAVAILABLE");
    if (deps.rateLimit) {
      step = "rate_limit";
      // Same generic outcome for known and unknown emails; never says which bucket fired.
      const decision = await deps.rateLimit(operation, input.email || undefined);
      if (!decision.allowed) return decision.reason === "limited" ? { state: "error", code: "RATE_LIMITED", retryAfterSeconds: decision.retryAfterSeconds } : fail("AUTH_UNAVAILABLE");
    }
    // Turnstile, before any other check that could tell an automated client something (disposable list, provider).
    if (deps.challenge && operation !== "resend") {
      step = "challenge";
      const raw = form.get("challengeToken");
      const outcome = await deps.challenge(operation, input.email || undefined, typeof raw === "string" && raw.length ? raw : null);
      if (outcome === "required") return fail("CHALLENGE_REQUIRED");
      if (outcome === "failed") return fail("CHALLENGE_FAILED");
    }
    // Phase 1 hardening: new sign-ups with a disposable address stop here, before any provider identity,
    // member number, consent record or email exists. Existing accounts are unaffected (register only).
    if (operation === "register" && isDisposableEmail(input.email!)) {
      logEvent("warn", "security.disposable_signup_blocked", {});
      try { await deps.signupBlocked?.(emailDomain(input.email!) ?? "unknown"); } catch { /* the audit never changes the answer */ }
      return fail("DISPOSABLE_EMAIL");
    }
    if (operation === "resend") {
      step = "account";
      const account = await deps.account(); if (!account) return fail("UNAUTHENTICATED");
      if (account.status === "suspended") return fail("ACCOUNT_SUSPENDED");
      if (account.status === "deactivated") return fail("ACCOUNT_DEACTIVATED");
      step = "verification_send";
      return verification(await deps.resend(eventReturnPath(returnTo)), true);
    }
    step = "provider_other";
    if (operation === "forgot") {
      const origin = process.env.APP_BASE_URL; if (!origin) return fail("AUTH_UNAVAILABLE");
      const url = new URL(origin);
      if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return fail("AUTH_UNAVAILABLE");
      const response = await deps.forgot(input.email!, `${url.origin}/login?flow=reset`);
      // Anti-enumeration: an unknown email gets the same "check your email" result.
      if (response.error && !["USER_NOT_FOUND", "user_not_found"].includes(String(response.error.code))) return providerFail("provider_forgot", response.error);
      if (!response.error && (!response.data || typeof response.data !== "object" || !("status" in response.data) || response.data.status !== true)) return fail("AUTH_UNAVAILABLE");
      return { state: "recovery_sent" };
    }
    if (operation === "reset") {
      if (!token || token.length > 512) return fail("RESET_INVALID");
      const response = await deps.reset(input.password!, token);
      if (response.error) return providerFail("provider_reset", response.error, true);
      return response.data && typeof response.data === "object" && "status" in response.data && response.data.status === true ? { state: "password_reset" } : fail("AUTH_UNAVAILABLE");
    }
    step = operation === "register" ? "provider_signup" : "provider_login";
    const response = operation === "register" ? await deps.signup(input.email!, input.password!, input.fullName!) : await deps.login(input.email!, input.password!);
    // D5.1: signup must not confirm that an email is registered. An existing identity gets the same
    // public result as a new signup that has no session yet: "sign in to continue verification".
    if (operation === "register" && response.error && classifyProviderError(response.error) === "existing_identity")
      return await neutralRegister(deps, input.email, "existing_identity", response.error.code);
    if (response.error) return providerFail(operation === "register" ? "provider_signup" : "provider_login", response.error);
    if (!response.data || typeof response.data !== "object" || !("user" in response.data) || !response.data.user) return fail("AUTH_UNAVAILABLE");
    // P0: when the provider does not sign the new identity in, sign in with the credentials just created so the
    // same request can provision, record consent and send the link. The signup response itself is never trusted as
    // an identity. A failed sign-in keeps the existing-email-indistinguishable "sign in to continue" result.
    if (operation === "register" && !hasSessionToken(response.data)) {
      step = "provider_login";
      const signedIn = await deps.login(input.email!, input.password!);
      if (signedIn.error || !signedIn.data || typeof signedIn.data !== "object" || !("user" in signedIn.data) || !signedIn.data.user)
        return await neutralRegister(deps, input.email, "post_signup_signin_failed", signedIn.error?.code);
    }
    step = "account";
    const account = await deps.account();
    if (!account) return operation === "register" ? await neutralRegister(deps, input.email, "no_session_account") : fail("UNAUTHENTICATED");
    if (account.email.toLowerCase() !== input.email) return fail("ACCOUNT_CONFLICT");
    if (account.status === "suspended") return fail("ACCOUNT_SUSPENDED");
    if (account.status === "deactivated") return fail("ACCOUNT_DEACTIVATED");
    if (operation === "register" && account.status !== "pending_verification") return fail("ACCOUNT_CONFLICT");
    step = "consent";
    if (operation === "register") await deps.consent(account);
    if (operation === "register" || account.status === "pending_verification" || !account.emailVerifiedAt) {
      // Register sends now (normal resend cooldown). Sign-in of a pending account sends automatically only when no
      // unexpired link exists; "a live link already exists" is not an error for the member.
      step = "verification_send";
      const delivery = operation === "register" ? await deps.resend(eventReturnPath(returnTo)) : deps.autoVerify ? await autoVerifySafely(deps.autoVerify, account, eventReturnPath(returnTo)) : undefined;
      if (delivery?.code === "ACCOUNT_ALREADY_ACTIVE") { const latest = await deps.account(); return { state: "already_verified", accountStatus: latest?.status ?? "unknown" }; }
      const liveLinkExists = operation === "login" && delivery?.code === "VERIFICATION_RESEND_COOLDOWN";
      const emailStatus = emailStatusOf(delivery);
      return {
        state: "verification_required", email: account.email, verificationMode: "link",
        retryAfterSeconds: liveLinkExists ? undefined : delivery?.retryAfterSeconds,
        verificationError: delivery && !delivery.ok && !emailStatus ? normalizeAuthCode(delivery.code) : undefined,
        ...(emailStatus ? { emailStatus } : {}),
      };
    }
    return { state: "signed_in", returnTo: safeReturnPath(returnTo) };
  } catch (error) { return flowException(operation, step, error); }
}
/**
 * P0a: a failed automatic send on sign-in must not turn a successful sign-in into UNKNOWN_ERROR. Like the register
 * send (requestOwnEmailVerification), a thrown error becomes VERIFICATION_UNAVAILABLE and the member stays pending.
 */
async function autoVerifySafely(send: NonNullable<AuthFlowDependencies["autoVerify"]>, account: CurrentAccount, returnTo?: string): Promise<VerificationResult> {
  try { return await send(account, returnTo); }
  catch (error) {
    logEvent("error", "auth.flow_exception", { operation: "login", step: "verification_send", codeType: "caught", cause: error instanceof Error ? error : { error: "NonError" } });
    return { ok: false, code: "VERIFICATION_UNAVAILABLE" };
  }
}
