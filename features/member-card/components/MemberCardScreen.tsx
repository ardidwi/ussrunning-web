"use client";
import { useEffect, useRef, useState } from "react";
import { getOwnMemberCardPresentation } from "@/lib/member/member-card-actions";
import type { MemberCardResult } from "@/lib/member/member-card-types";
import {
  PageLoading,
  Skeleton,
  LinkButton,
  EmptyState,
  Badge,
} from "@/components/ui";
import { ServiceFeedback } from "@/features/shared/ServiceFeedback";
import { cardPresentation } from "../utils/presentation";
import { MemberCard, MemberCardDownload } from "./MemberCard";
import { HerCopy } from "@/components/dashboard/member-theme";
export type MemberCardAdapter = () => Promise<MemberCardResult>;
export function MemberCardSkeleton() {
  return (
    <PageLoading label="Loading your Member Card…">
      <div className="uss-member-card">
        <Skeleton height="4rem" />
        <Skeleton height="6rem" />
        <Skeleton height="20rem" />
      </div>
    </PageLoading>
  );
}
export function MemberCardScreen({
  initial,
  adapter = getOwnMemberCardPresentation,
}: {
  initial: MemberCardResult;
  adapter?: MemberCardAdapter;
}) {
  const [state, setState] = useState<
    | { phase: "settled"; result: MemberCardResult }
    | { phase: "loading" }
    | { phase: "network_error" }
  >({ phase: "settled", result: cardPresentation(initial) });
  const busy = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const retry = async () => {
    if (busy.current) return;
    busy.current = true;
    setState({ phase: "loading" });
    try {
      const result = cardPresentation(await adapter());
      if (mounted.current) setState({ phase: "settled", result });
    } catch {
      if (mounted.current) setState({ phase: "network_error" });
    } finally {
      busy.current = false;
    }
  };
  if (state.phase === "loading") return <MemberCardSkeleton />;
  if (state.phase === "network_error")
    return (
      <ServiceFeedback
        code="NETWORK_ERROR"
        retry={retry}
        returnTo="/dashboard/member-card"
      />
    );
  if (!state.result.ok) {
    if (state.result.code === "PROFILE_NOT_FOUND")
      return (
        <EmptyState
          title="Your Member Card isn't available yet."
          description="Your member profile could not be found. Please contact USS Running support."
          action={
            <LinkButton href="mailto:hello@ussrunning.com" variant="secondary">
              Contact USS support ↗
            </LinkButton>
          }
        />
      );
    return (
      <ServiceFeedback
        code={state.result.code}
        retry={retry}
        returnTo="/dashboard/member-card"
      />
    );
  }
  return (
    <>
      <header className="uss-member-intro">
        <p className="uss-member-kicker">
          MY USS / MEMBER CARD
          <span className="uss-her-only uss-her-sticker" aria-hidden="true">HER EDITION ✦</span>
        </p>
        <HerCopy
          classic={<>
            <h1 className="uss-her-headline">
              ONE CREW.
              <br />
              <span className="uss-her-headline-accent">YOUR IDENTITY.</span>
            </h1>
            <p>Your permanent USS identity, wherever the next run takes you.</p>
          </>}
          her={<>
            <h1 className="uss-her-headline">YOUR USS <span className="uss-her-headline-accent">MEMBER CARD.</span></h1>
            <p>One card for every USS run.</p>
          </>}
        />
      </header>
      {/* Classic: both wrappers are display:contents, so the page renders exactly as before. USS HER (>= 1024px): card on
          the left, lavender info panel on the right with the PNG download; the card box, QR and export are unchanged. */}
      <div className="uss-her-card-layout">
        <div className="uss-her-frame">
          <MemberCard key={state.result.data.memberId} card={state.result.data} />
        </div>
        <section className="uss-her-only uss-her-card-info uss-her-card-soft" aria-labelledby="card-info-title">
          <span className="uss-her-bloom uss-her-bloom-magenta uss-her-card-info-bloom" aria-hidden="true" />
          <span className="uss-her-bloom uss-her-bloom-lemon uss-her-card-info-bloom-small" aria-hidden="true" />
          <h2 id="card-info-title">At check-in</h2>
          <ol>
            <li>Open this page, or your downloaded card, before you reach the check-in desk.</li>
            <li>Show the QR code to the USS crew. They scan it from your screen.</li>
            <li>Your attendance is recorded when the crew checks you in. No separate pass is needed.</li>
          </ol>
          <p className="uss-her-card-info-status"><span>Membership</span> <Badge tone="success">Active · Email verified</Badge></p>
          <MemberCardDownload card={state.result.data} />
          <p className="uss-her-card-info-help">Your Member Card stays the same for every run. Staff see your current status when they scan it.</p>
        </section>
      </div>
    </>
  );
}
