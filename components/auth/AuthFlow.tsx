"use client";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  LinkButton,
  Button,
  Checkbox,
  Field,
  FormSection,
  Input,
  PasswordInput,
  ToastProvider,
} from "@/components/ui";
import { authAdapter } from "@/lib/auth/client";
import type {
  AuthAdapter,
  AuthField,
  AuthFlow as Flow,
  AuthInput,
  AuthPolicy,
} from "@/lib/auth/contract";
import {
  maskEmail,
  passwordHint,
  validateAuth,
  emailError,
} from "@/lib/auth/validation";
import { eventReturnPath, safeReturnPath } from "@/lib/auth/return-path";
import { authMessages } from "@/lib/auth/auth-errors";
import { AuthStatus } from "./AuthStatus";
import ResendVerification from "./ResendVerification";
import { activationCopy } from "@/lib/auth/activation-copy";
import { useAuthRequest } from "./useAuthRequest";
import { TurnstileWidget } from "./TurnstileWidget";
export type AuthFlowProps = {
  flow: Flow;
  policy: AuthPolicy;
  token?: string;
  returnTo?: string;
  sessionExpired?: boolean;
  verificationMode?: "link" | "code";
  adapter?: AuthAdapter;
  initialEmail?: string;
  onSignedIn?: (path: string) => void;
  /** Verify page only: whether a session exists, so Resend is offered only when it can work. */
  signedIn?: boolean;
};
export default function AuthFlow(props: AuthFlowProps) {
  return (
    <ToastProvider>
      <FlowContent {...props} />
    </ToastProvider>
  );
}
function FlowContent({
  flow,
  policy,
  token,
  returnTo,
  sessionExpired,
  verificationMode = "link",
  adapter = authAdapter,
  initialEmail,
  onSignedIn,
  signedIn = false,
}: AuthFlowProps) {
  const router = useRouter();
  const loginHref = returnTo
    ? "/login?returnTo=" + encodeURIComponent(safeReturnPath(returnTo))
    : "/login";
  const eventPath = eventReturnPath(returnTo);
  const joinHref = eventPath ? "/join?returnTo=" + encodeURIComponent(eventPath) : "/join";
  const request = useAuthRequest(adapter);
  const [proof, setProof] = useState(token);
  const [proofReady, setProofReady] = useState(Boolean(token) || (flow !== "verify" && flow !== "reset"));
  useEffect(() => {
    if (flow !== "verify" && flow !== "reset") return;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const incoming = fragment.get("token") ?? (flow === "reset" ? query.get("token") : null);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the proof token lives in window.location (client-only external state); it is read once after hydration and stripped from the URL.
    if (incoming && incoming.length <= 512) setProof(incoming);
    query.delete("token");
    window.history.replaceState(null, "", window.location.pathname + (query.size ? "?" + query.toString() : ""));
    setProofReady(true);
  }, [flow]);
  const [values, setValues] = useState<AuthInput>({
    email: initialEmail ?? "",
    fullName: "",
    password: "",
    confirmPassword: "",
    consent: false,
    code: "",
  });
  const [errors, setErrors] = useState<Partial<Record<AuthField, string>>>({});
  // Turnstile (only when the server sent a site key): always on sign-up; on sign-in, forgot and reset once the
  // server asks for it. Tokens are single use, so the widget is remounted (new round) after every submit.
  const [challengeToken, setChallengeToken] = useState("");
  const [challengeAsked, setChallengeAsked] = useState(false);
  const [challengeRound, setChallengeRound] = useState(0);
  const [challengeError, setChallengeError] = useState<string | undefined>();
  const challengeAction = flow === "register" || flow === "login" || flow === "forgot" || flow === "reset" ? flow : null;
  const showChallenge = Boolean(policy.challenge && challengeAction && (flow === "register" || challengeAsked));
  const result =
    request.state.phase === "settled" ? request.state.result : undefined;
  const pending = request.state.phase === "submitting";
  const heading = useRef<HTMLHeadingElement>(null);
  // Fields are disabled while a request is pending, so a server-side field error can only move focus once the
  // form is enabled again; the field to focus waits here until then.
  const focusAfterSubmit = useRef<{ form: HTMLFormElement; field: AuthField } | null>(null);
  useEffect(() => {
    if (pending || !focusAfterSubmit.current) return;
    const { form, field } = focusAfterSubmit.current;
    focusAfterSubmit.current = null;
    (form.elements.namedItem(field) as HTMLElement | null)?.focus();
  }, [pending]);
  const verificationRequired =
    result?.state === "verification_required" ||
    (result?.state === "error" && result.code === "EMAIL_NOT_VERIFIED");
  useEffect(() => {
    if (verificationRequired) heading.current?.focus();
    if (result?.state === "signed_in") {
      const path = safeReturnPath(result.returnTo ?? returnTo);
      if (onSignedIn) onSignedIn(path);
      else {
        router.replace(path);
        router.refresh();
      }
    }
  }, [result, verificationRequired, router, returnTo, onSignedIn]);
  const update = (field: AuthField, value: string | boolean) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const validate = () => {
    const next = validateAuth(flow, values, policy);
    if (flow === "verify" && verificationMode === "code") {
      const issue = emailError(values.email);
      if (issue) next.email = issue;
      if (!values.code?.trim())
        next.code = "Enter the verification code from your email.";
    }
    return next;
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (pending || result?.state === "signed_in") return;
    const next = validate();
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      (event.currentTarget.elements.namedItem(first) as HTMLElement)?.focus();
      return;
    }
    if (showChallenge && !challengeToken) {
      setChallengeError("Complete the quick check before you continue.");
      return;
    }
    setChallengeError(undefined);
    const response = await request.submit(flow, {
      ...values,
      email: values.email?.trim(),
      fullName: values.fullName?.trim(),
      token: proof,
      returnTo: safeReturnPath(returnTo),
      challengeToken: showChallenge ? challengeToken : "",
    });
    if (showChallenge) {
      setChallengeToken("");
      setChallengeRound((round) => round + 1);
    }
    if (response?.state === "error" && (response.code === "CHALLENGE_REQUIRED" || response.code === "CHALLENGE_FAILED")) {
      if (!showChallenge) { setChallengeToken(""); setChallengeRound((round) => round + 1); }
      setChallengeAsked(true);
    }
    // P0a hotfix: a provider-rejected password belongs on the password field, which then takes focus.
    if (response?.state === "error" && response.code === "PASSWORD_REJECTED") {
      setErrors((current) => ({ ...current, password: authMessages.PASSWORD_REJECTED }));
      focusAfterSubmit.current = { form, field: "password" };
    }
    // A disposable address belongs on the email field, which then takes focus.
    if (response?.state === "error" && response.code === "DISPOSABLE_EMAIL") {
      setErrors((current) => ({ ...current, email: authMessages.DISPOSABLE_EMAIL }));
      focusAfterSubmit.current = { form, field: "email" };
    }
    if (
      response?.state === "verification_required" ||
      response?.state === "verified" ||
      response?.state === "already_verified" ||
      response?.state === "password_reset"
    ) {
      // Remove consumed bearer material from the address bar; never persist it.
      if (response.state !== "verification_required") {
        const query = new URLSearchParams({ flow, returnTo: safeReturnPath(returnTo) });
        window.history.replaceState(null, "", "/login?" + query.toString());
      }
      if (response.state !== "verification_required") setProof(undefined);
      setValues((current) => ({
        ...current,
        password: "",
        confirmPassword: "",
        code: "",
      }));
    }
  };
  const emailField = (
    <Field
      label="Email address"
      required
      hint={
        flow === "register"
          ? "Use an active email. Account verification will be sent here."
          : flow === "forgot"
            ? "Enter the email you use for your USS account."
            : "Use the email associated with your USS account."
      }
      error={errors.email}
    >
      <Input
        name="email"
        type="email"
        autoComplete={flow === "login" ? "username" : "email"}
        placeholder="you@example.com"
        value={values.email}
        onChange={(event) => update("email", event.target.value)}
        onBlur={() => {
          const e = validate();
          setErrors((current) => ({ ...current, email: e.email }));
        }}
        disabled={pending}
        required
      />
    </Field>
  );
  if (
    result?.state === "verification_required" &&
    result.verificationMode === "code"
  )
    return (
      <AuthFlow
        flow="verify"
        verificationMode="code"
        policy={policy}
        adapter={adapter}
        initialEmail={result.email ?? values.email}
        returnTo={returnTo}
      />
    );
  if (verificationRequired) {
    const pendingEmail =
      result?.state === "verification_required"
        ? (result.email ?? values.email)
        : values.email;
    const needsSignIn =
      result?.state === "verification_required" && result.requiresSignIn;
    const deliveryError =
      result?.state === "verification_required"
        ? result.verificationError
        : undefined;
    const emailStatus =
      result?.state === "verification_required" ? result.emailStatus : undefined;
    // Owner decision 2026-12-07: a new and an already-registered email get the same signup result, so the form never
    // confirms whether an address has an account. A delivery failure is still reported.
    if (flow === "register" && !deliveryError)
      return (
        <div className="uss-auth-flow">
          <div className="uss-auth-status">
            <h3 ref={heading} tabIndex={-1}>
              {emailStatus === "waiting" || emailStatus === "limited"
                ? activationCopy.signupWaitingTitle
                : activationCopy.signupSentTitle}
            </h3>
            <p>
              {emailStatus === "waiting" || emailStatus === "limited"
                ? activationCopy.signupWaitingBody
                : activationCopy.signupSentBody}
            </p>
            <p>
              Already a member? <Link href={loginHref}>Sign in</Link>.
            </p>
          </div>
        </div>
      );
    return (
      <div className="uss-auth-flow">
        <div className="uss-auth-status">
          <h3 ref={heading} tabIndex={-1}>
            VERIFY YOUR EMAIL.
          </h3>
          {deliveryError && <p role="alert">{authMessages[deliveryError]}</p>}
          {needsSignIn ? (
            <p>
              Sign in to send the verification link to{" "}
              {maskEmail(pendingEmail)}.
            </p>
          ) : deliveryError ? (
            <p>Your account stays pending until {maskEmail(pendingEmail)} is verified.</p>
          ) : flow === "login" ? (
            <p>{activationCopy.signInBeforeActivation}</p>
          ) : (
            <p>
              We sent a link to {maskEmail(pendingEmail)}. Open it to activate
              your USS account.
            </p>
          )}
        </div>
        {needsSignIn ? (
          <LinkButton href={loginHref}>Sign in to send the link</LinkButton>
        ) : (
          <>
            <ResendVerification
              email={pendingEmail}
              adapter={adapter}
              policy={policy}
              returnTo={eventPath}
              initialRetryAfterSeconds={
                result && "retryAfterSeconds" in result
                  ? result.retryAfterSeconds
                  : undefined
              }
              initialEmailStatus={emailStatus}
            />
            <Link href={loginHref}>Back to sign in</Link>
          </>
        )}
      </div>
    );
  }
  if (
    result &&
    [
      "verified",
      "already_verified",
      "password_reset",
      "recovery_sent",
    ].includes(result.state)
  )
    return (
      <div className="uss-auth-flow">
        <AuthStatus loginHref={loginHref} result={result} />
        {result.state === "recovery_sent" && (
          <Button variant="text" onClick={request.clear}>
            Try another email
          </Button>
        )}
      </div>
    );
  if ((flow === "reset" || flow === "verify") && !proofReady) return <div className="uss-auth-flow" role="status">Reading secure link…</div>;
  if (flow === "reset" && !proof)
    return (
      <div className="uss-auth-flow">
        <AuthStatus
          loginHref={loginHref}
          result={{ state: "error", code: "RESET_INVALID" }}
        />
        <Link href={"/login?flow=forgot&returnTo=" + encodeURIComponent(safeReturnPath(returnTo))}>Request a password reset link</Link>
      </div>
    );
  if (
    flow === "reset" &&
    result?.state === "error" &&
    ["RESET_INVALID", "RESET_EXPIRED"].includes(result.code)
  )
    return (
      <div className="uss-auth-flow">
        <AuthStatus loginHref={loginHref} result={result} />
        <Link href={"/login?flow=forgot&returnTo=" + encodeURIComponent(safeReturnPath(returnTo))}>Request a new reset link</Link>
        <Link href={loginHref}>Back to sign in</Link>
      </div>
    );
  const labels = {
    login: ["Log in", "Signing in…"],
    register: ["Create account", "Creating account…"],
    forgot: ["Send reset instructions", "Sending reset instructions…"],
    reset: ["Reset password", "Resetting password…"],
    verify: ["Verify email", "Verifying email…"],
  };
  return (
    <div className="uss-auth-flow">
      {sessionExpired && flow === "login" && (
        <div className="uss-auth-session" role="status">
          <strong>Your session has expired.</strong>
          <p>Sign in again to continue.</p>
        </div>
      )}
      {flow === "verify" && initialEmail && (
        <div className="uss-auth-status">
          <h3>VERIFY YOUR EMAIL.</h3>
          <p>Enter the verification code sent to {maskEmail(initialEmail)}.</p>
        </div>
      )}
      <form
        className="uss-auth-form"
        method="post"
        noValidate
        onSubmit={submit}
        aria-busy={pending}
      >
        {flow === "register" && (
          <FormSection
            title="Account information"
            description="Your identity for the USS Running community."
          >
            <Field
              label="Full name"
              hint="Use your real name for your USS Running membership profile."
              required
              error={errors.fullName}
            >
              <Input
                name="fullName"
                autoComplete="name"
                placeholder="Ardi Pratama"
                value={values.fullName}
                onChange={(event) => update("fullName", event.target.value)}
                disabled={pending}
                required
              />
            </Field>
            {emailField}
          </FormSection>
        )}
        {(flow === "login" ||
          flow === "forgot" ||
          (flow === "verify" && verificationMode === "code")) &&
          emailField}
        {flow === "verify" && verificationMode === "code" && (
          <Field
            label="Verification code"
            required
            hint="Enter the one-time code from your verification email."
            error={errors.code}
          >
            <Input
              name="code"
              autoComplete="one-time-code"
              value={values.code}
              placeholder="Your verification code"
              onChange={(event) => update("code", event.target.value)}
              disabled={pending}
              required
            />
          </Field>
        )}
        {flow === "verify" && verificationMode === "link" && (
          <p>
            {proof
              ? "Confirm your email using this verification link. Its validity will be checked securely."
              : "Open the verification link from your email to continue. You can request another email below."}
          </p>
        )}
        {(["login", "register", "reset"] as Flow[]).includes(flow) && (
          <AuthPasswordSection login={flow === "login"}>
            <Field
              label={flow === "reset" ? "New password" : "Password"}
              required
              hint={
                flow === "login"
                  ? "Enter your account password. Use the eye button to check it."
                  : passwordHint(policy)
              }
              error={errors.password}
            >
              <PasswordInput
                name="password"
                autoComplete={
                  flow === "login" ? "current-password" : "new-password"
                }
                placeholder={
                  flow === "reset"
                    ? "Choose a new password"
                    : "Enter your password"
                }
                value={values.password}
                onChange={(event) => {
                  update("password", event.target.value);
                  if (values.confirmPassword)
                    setErrors((current) => ({
                      ...current,
                      confirmPassword:
                        event.target.value === values.confirmPassword
                          ? undefined
                          : "Passwords do not match.",
                    }));
                }}
                onBlur={() => {
                  const e = validate();
                  setErrors((current) => ({
                    ...current,
                    password: e.password,
                  }));
                }}
                disabled={pending}
                required
              />
            </Field>
            {flow !== "login" && (
              <Field
                label={
                  flow === "reset" ? "Confirm new password" : "Confirm password"
                }
                required
                hint="Enter the same password again."
                error={errors.confirmPassword}
                success={
                  values.confirmPassword &&
                  values.confirmPassword === values.password
                    ? "Passwords match."
                    : undefined
                }
              >
                <PasswordInput
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Repeat your password"
                  value={values.confirmPassword}
                  onChange={(event) => {
                    update("confirmPassword", event.target.value);
                    if (
                      event.target.value &&
                      event.target.value !== values.password
                    )
                      setErrors((current) => ({
                        ...current,
                        confirmPassword: "Passwords do not match.",
                      }));
                  }}
                  disabled={pending}
                  required
                />
              </Field>
            )}
          </AuthPasswordSection>
        )}
        {flow === "register" && (
          <FormSection
            title="Consent"
            description="Review the policies before creating your USS account."
          >
            <Checkbox
              name="consent"
              required
              checked={values.consent}
              onChange={(event) => update("consent", event.target.checked)}
              disabled={pending}
              error={errors.consent}
              label={
                <>
                  I accept the{" "}
                  <Link
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Privacy Policy
                  </Link>{" "}
                  and{" "}
                  <Link href="/terms" target="_blank" rel="noopener noreferrer">
                    Terms of Use
                  </Link>
                  .
                </>
              }
              hint="Required to create an account. Opens in a new tab so your form stays here."
            />
          </FormSection>
        )}
        {showChallenge && policy.challenge && challengeAction && (
          <TurnstileWidget
            key={challengeRound}
            siteKey={policy.challenge.siteKey}
            action={challengeAction}
            onToken={(token) => { setChallengeToken(token); if (token) setChallengeError(undefined); }}
            error={challengeError}
          />
        )}
        <div className="uss-auth-feedback" aria-live="polite">
          {pending ? (
            <p>{labels[flow][1]}</p>
          ) : result?.state === "error" && (result.code === "PASSWORD_REJECTED" || result.code === "DISPOSABLE_EMAIL") ? (
            <p role="alert">Please review the highlighted fields.</p>
          ) : result && result.state !== "signed_in" ? (
            <AuthStatus loginHref={loginHref} result={result} />
          ) : Object.values(errors).some(Boolean) ? (
            <p role="alert">Please review the highlighted fields.</p>
          ) : null}
        </div>
        {flow === "login" && (
          <Link
            href={
              "/login?flow=forgot&returnTo=" +
              encodeURIComponent(safeReturnPath(returnTo))
            }
          >
            Forgot your password?
          </Link>
        )}
        <Button
          type="submit"
          loading={pending}
          loadingLabel={labels[flow][1]}
          disabled={
            result?.state === "signed_in" ||
            (flow === "verify" && verificationMode === "link" && !proof)
          }
        >
          {labels[flow][0]}
        </Button>
      </form>
      {flow === "verify" &&
        (signedIn ? (
          <ResendVerification
            email={initialEmail}
            adapter={adapter}
            policy={policy}
            returnTo={eventPath}
          />
        ) : (
          // Resend only works for the signed-in account, so a signed-out visitor gets one action instead.
          <LinkButton href={loginHref} variant="secondary">
            Sign in to send the link
          </LinkButton>
        ))}
      {flow !== "login" && <Link href={loginHref}>Back to sign in</Link>}
      {flow === "login" && (
        <Link href={joinHref}>New to USS? Create an account</Link>
      )}
    </div>
  );
}

function AuthPasswordSection({
  login,
  children,
}: {
  login: boolean;
  children: ReactNode;
}) {
  return login ? (
    <>{children}</>
  ) : (
    <FormSection
      title="Your password"
      description="Keep your USS account secure."
    >
      {children}
    </FormSection>
  );
}
