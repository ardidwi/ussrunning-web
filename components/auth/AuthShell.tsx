import Link from "next/link";
import type { ReactNode } from "react";
import { MAIN_CONTENT_ID, SkipToContent } from "@/components/layout/SkipToContent";
import { getPublicSiteContent } from "@/lib/site-content/site-service";
import { SITE_DEFAULTS } from "@/lib/site-content/site-defaults";

/**
 * UI Phase 3 auth layout (owner-approved Login mockup, design canvas artboard "Sign in / Create USS ID"):
 * a dark brand panel on the left and a dark form panel on the right; they stack below 860px.
 * The brand panel carries the page's only eyebrow line. Presentation only: AuthFlow owns all auth logic.
 */
export type AuthTabs = { active: "login" | "register"; loginHref: string; joinHref: string };

export default async function AuthShell({
  children,
  heading,
  description,
  tabs,
  legal = false,
}: {
  children: ReactNode;
  heading: string;
  description: string;
  /** Sign in | Create USS ID switcher; shown on /login and /join only. */
  tabs?: AuthTabs;
  /** "By signing in you agree…" line; sign-in only (sign-up has its own consent checkbox). */
  legal?: boolean;
}) {
  const visual = await getPublicSiteContent("login.visual");
  const brand = visual.payload ?? SITE_DEFAULTS["login.visual"];

  return (
    <div className="uss-auth-page">
      <SkipToContent />
      <section className="uss-auth-brand" aria-label="USS Running">
        <Link href="/" className="uss-auth-logo" aria-label="USS Running home">
          <img src="/uss-logo.png" alt="" width={88} height={32} />
          <span aria-hidden="true">RUNNING</span>
        </Link>
        <div className="uss-auth-brand-copy">
          {brand.kicker ? <p className="uss-auth-eyebrow">{brand.kicker}</p> : null}
          <p className="uss-auth-display pre-line">{brand.headline}</p>
          {brand.description ? <p className="uss-auth-lead">{brand.description}</p> : null}
        </div>
        <p className="uss-auth-brand-note">Your USS ID gives you a permanent Member Card for every run.</p>
      </section>

      <main className="uss-auth-main" id={MAIN_CONTENT_ID} tabIndex={-1}>
        <div className="uss-auth-column">
          {tabs ? (
            <nav className="uss-auth-tabs" aria-label="Account">
              <Link href={tabs.loginHref} aria-current={tabs.active === "login" ? "page" : undefined}>
                Sign in
              </Link>
              <Link href={tabs.joinHref} aria-current={tabs.active === "register" ? "page" : undefined}>
                Create USS ID
              </Link>
            </nav>
          ) : null}

          <div className="uss-auth-head">
            <h1>{heading}</h1>
            <p>{description}</p>
          </div>

          <div className="uss-auth-body">{children}</div>

          {legal ? (
            <p className="uss-auth-legal">
              By signing in you agree to the <Link href="/terms">Terms</Link> and{" "}
              <Link href="/privacy">Privacy notice</Link>.
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
