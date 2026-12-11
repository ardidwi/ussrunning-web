"use client";
import AuthFlow from "@/components/auth/AuthFlow";
import type { AuthPolicy } from "@/lib/auth/contract";
import type { LoginNotice } from "@/lib/auth/login-notice";
export default function LoginForm({
  policy,
  returnTo,
  sessionExpired,
  notice,
}: {
  policy: AuthPolicy;
  returnTo?: string;
  sessionExpired?: boolean;
  notice?: LoginNotice | null;
}) {
  return (
    <AuthFlow
      flow="login"
      policy={policy}
      returnTo={returnTo}
      sessionExpired={sessionExpired}
      notice={notice}
    />
  );
}
