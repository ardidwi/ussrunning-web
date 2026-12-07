import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neondatabase/auth/server";
import LoginForm from "@/components/LoginForm";
import AuthFlow from "@/components/auth/AuthFlow";
import type { AuthFlow as Flow } from "@/lib/auth/contract";
import { getClientAuthPolicy } from "@/lib/auth/policy";
import { safeReturnPath } from "@/lib/auth/return-path";
import { getAuthenticatedUser } from "@/lib/auth/session";
import AuthShell from "@/components/auth/AuthShell";
import type { Metadata } from "next";
import { pageMetadata } from "@/features/seo/metadata";

export const metadata: Metadata = pageMetadata({
  path: "/login",
  title: "Log in",
  description: "Sign in to MY USS to manage your RSVPs, run passes and member card.",
  noIndex: true,
});

export const dynamic = "force-dynamic";

/** Provider-validated session only; no account data reaches the page. */
async function hasSession(): Promise<boolean> {
  try {
    if (!(await cookies()).has(NEON_AUTH_SESSION_COOKIE_NAME)) return false;
    return (await getAuthenticatedUser()) !== null;
  } catch {
    return false;
  }
}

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
  // An ordinary sign-in link must not make an authenticated visitor sign in again.
  // Explicit recovery and expired-session flows remain reachable. Destination guards
  // still decide account status, onboarding and permissions; this grants no access.
  if (flow === "login" && params.reason !== "session-expired" && await hasSession()) {
    redirect(returnTo);
  }
  const copy = {
    login: [
      "WELCOME BACK",
      "LOG IN TO\nMY USS.",
      "Access your runs, passes and USS participation history with one community ID.",
    ],
    forgot: [
      "ACCOUNT RECOVERY",
      "BACK TO\nYOUR CREW.",
      "Request instructions to reset your USS account password.",
    ],
    reset: [
      "ACCOUNT RECOVERY",
      "A FRESH\nSTART.",
      "Choose a new password for your USS Running account.",
    ],
    verify: [
      "EMAIL VERIFICATION",
      "ONE STEP\nTO GO.",
      "Verify your email before your USS account becomes active.",
    ],
  }[flow];

  return (
    <AuthShell eyebrow={copy[0]} heading={copy[1]} description={copy[2]}>
      {flow === "login" ? (
        <LoginForm
          policy={getClientAuthPolicy()}
          returnTo={returnTo}
          sessionExpired={params.reason === "session-expired"}
        />
      ) : (
        <AuthFlow
          key={flow}
          flow={flow}
          policy={getClientAuthPolicy()}
          returnTo={returnTo}
          sessionExpired={params.reason === "session-expired"}
          signedIn={flow === "verify" ? await hasSession() : false}
        />
      )}
    </AuthShell>
  );
}
