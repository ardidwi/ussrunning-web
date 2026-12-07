"use client";
import AuthFlow from "@/components/auth/AuthFlow";
import type { AuthPolicy } from "@/lib/auth/contract";
export default function JoinForm({ policy, returnTo }: { policy: AuthPolicy; returnTo?: string }) {
  return <AuthFlow flow="register" policy={policy} returnTo={returnTo} />;
}
