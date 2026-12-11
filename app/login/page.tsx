import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import AuthFlow from "@/components/auth/AuthFlow";
import type { AuthFlow as Flow } from "@/lib/auth/contract";
import { getAuthFormPolicy } from "@/lib/auth/form-policy";
import { eventReturnPath, safeReturnPath } from "@/lib/auth/return-path";
import { hasActiveSession } from "@/lib/auth/signed-in";
import { keepsSignInForm, loginNotice } from "@/lib/auth/login-notice";
import AuthShell from "@/components/auth/AuthShell";
import type { Metadata } from "next";
import { pageMetadata } from "@/features/seo/metadata";

export const metadata: Metadata = pageMetadata({
  path: "/login",
  title: "Log in",
  description: "Sign in to MY USS to see your Member Card, your RSVPs and your runs.",
  noIndex: true,
});

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requested = typeof params.flow === "string" ? params.flow : "login";
  const flow: Flow =
    requested === "forgot" || requested === "reset" || requested === "verify"
      ? requested
      : "login";
  const returnTo = safeReturnPath(params.returnTo);
  // P0b: an ordinary sign-in link must not make a signed-in member sign in again; they go where they were headed.
  // Explicit recovery, expired-session and re-auth (037) flows stay reachable. Destination guards still decide account status,
  // onboarding and permissions; this grants no access.
  if (flow === "login" && !keepsSignInForm(params.reason) && await hasActiveSession()) {
    redirect(returnTo);
  }
  const [heading, description] = {
    login: ["Welcome back", "Sign in to see your Member Card and your runs."],
    forgot: ["Reset your password", "Request instructions to reset your USS account password."],
    reset: ["Choose a new password", "Choose a new password for your USS Running account."],
    verify: ["Verify your email", "Verify your email before your USS account becomes active."],
  }[flow];
  const eventPath = eventReturnPath(params.returnTo);
  const tabs = flow === "login"
    ? {
        active: "login" as const,
        loginHref: params.returnTo ? "/login?returnTo=" + encodeURIComponent(returnTo) : "/login",
        joinHref: eventPath ? "/join?returnTo=" + encodeURIComponent(eventPath) : "/join",
      }
    : undefined;

  return (
    <AuthShell heading={heading} description={description} tabs={tabs} legal={flow === "login"}>
      {flow === "login" ? (
        <LoginForm
          policy={getAuthFormPolicy()}
          returnTo={returnTo}
          sessionExpired={params.reason === "session-expired"}
          notice={loginNotice(params.reason)}
        />
      ) : (
        <AuthFlow
          key={flow}
          flow={flow}
          policy={getAuthFormPolicy()}
          returnTo={returnTo}
          sessionExpired={params.reason === "session-expired"}
          signedIn={flow === "verify" ? await hasActiveSession() : false}
        />
      )}
    </AuthShell>
  );
}
