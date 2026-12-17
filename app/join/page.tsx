import AuthShell from "@/components/auth/AuthShell";
import { eventReturnPath, safeReturnPath } from "@/lib/auth/return-path";
import JoinForm from "@/components/JoinForm";
import { getAuthFormPolicy } from "@/lib/auth/form-policy";
import type { Metadata } from "next";
import { pageMetadata } from "@/features/seo/metadata";
import { redirect } from "next/navigation";
import { hasActiveSession } from "@/lib/auth/signed-in";

export const metadata: Metadata = pageMetadata({
  path: "/join",
  title: "Join USS",
  noIndex: true,
  description: "Create your free USS ID: one permanent USS Member ID, a personal member barcode and a profile photo for community runs in Jakarta.",
});

export const dynamic = "force-dynamic";

export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // P0b: members who are already signed in have nothing to join; send them to MY USS or where they were headed.
  if (await hasActiveSession()) redirect(safeReturnPath(params.returnTo));
  const returnTo = eventReturnPath(params.returnTo);
  return (
    <AuthShell
      heading="Create your USS ID"
      description="Membership is free. Verify your email, then add a clear profile photo and contact details. Your Member Card has a barcode you show at event check-in."
      tabs={{
        active: "register",
        loginHref: returnTo ? "/login?returnTo=" + encodeURIComponent(returnTo) : "/login",
        joinHref: returnTo ? "/join?returnTo=" + encodeURIComponent(returnTo) : "/join",
      }}
    >
      <JoinForm policy={getAuthFormPolicy()} returnTo={returnTo} />
    </AuthShell>
  );
}
