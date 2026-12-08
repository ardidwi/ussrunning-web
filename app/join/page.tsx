import Link from "next/link";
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
  description: "Create your free USS ID: one permanent USS Member ID, a personal member barcode and a profile photo for community runs in Jakarta.",
});

export const dynamic = "force-dynamic";

export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // P0b: members who are already signed in have nothing to join; send them to MY USS or where they were headed.
  if (await hasActiveSession()) redirect(safeReturnPath(params.returnTo));
  const returnTo = eventReturnPath(params.returnTo);
  return (
    <main className="join-shell join-shell-v4">
      <section className="join-intro join-intro-v4">
        <Link
          href="/"
          className="join-brand join-brand-v4"
          aria-label="Back to USS Running"
        >
          <img src="/uss-logo.png" alt="USS" />
        </Link>

        <div className="join-intro-copy">
          <span className="kicker">USS MEMBERSHIP / JAKARTA</span>
          <h1>
            JOIN THE
            <br />
            CREW.
          </h1>
          <p>
            Verify your email, then add a clear profile photo and contact details. Your free membership includes a permanent USS Member ID and a Member Card with a barcode for staff identity checks.
          </p>
        </div>

        <div className="join-intro-meta">
          <div>
            <span>01</span>
            <strong>RUN</strong>
          </div>
          <div>
            <span>02</span>
            <strong>CONNECT</strong>
          </div>
          <div>
            <span>03</span>
            <strong>SHOW UP</strong>
          </div>
        </div>
      </section>

      <section className="join-form-panel join-form-panel-v4">
        <div className="join-form-stage">
          <div className="join-form-head join-form-head-v4">
            <div>
              <span className="kicker">CREATE YOUR USS ID</span>
              <p>One account for the USS community.</p>
            </div>
            <span>MEMBERSHIP / ACCOUNT</span>
          </div>

          <JoinForm policy={getAuthFormPolicy()} returnTo={returnTo} />
        </div>
      </section>
    </main>
  );
}
