import { Badge, LinkButton } from "@/components/ui";
import { MemberAvatar } from "@/features/member-card/components/MemberAvatar";
import { PhotoStatus } from "@/features/member-card/components/PhotoStatus";
import { completionGuidance, type DashboardMember } from "../model";
import { DashboardSection, DashboardUnavailable } from "./DashboardSection";
import { DashboardRegistrations } from "@/features/event-registration/components/DashboardRegistrations";
import type { HistoryResult } from "@/features/event-registration/model";
import type { MemberDashboardSummary } from "@/lib/member/dashboard-summary";
import { MemberSummaryPanels } from "./MemberSummaryPanels";
import { HerBloom } from "@/components/dashboard/PageTitle";
import { HerCopy } from "@/components/dashboard/member-theme";
/** First word of the saved name for the HER greeting; "runner" when no name is saved. */
function firstName(displayName: string | null | undefined) {
  return displayName?.trim().split(/\s+/)[0] || "runner";
}

export function DashboardOverview({
  member,
  registrations,
  summary,
}: {
  member: DashboardMember;
  registrations?: HistoryResult;
  summary?: MemberDashboardSummary;
}) {
  return (
    <>
      <header className="uss-member-intro">
        <p className="uss-member-kicker">
          <HerCopy classic="MY USS / YOUR CREW. YOUR NEXT RUN." her="MY USS / OVERVIEW" />
          <span className="uss-her-only uss-her-sticker" aria-hidden="true">HER EDITION ✦</span>
        </p>
        <HerCopy
          classic={<>
            <h1 className="uss-her-headline">
              WELCOME BACK,
              <br />
              <span className="uss-her-headline-accent">{member.displayName}.</span>
            </h1>
            <p>Your Member Card, upcoming runs and attendance, all in one place.</p>
          </>}
          her={<>
            <h1 className="uss-her-headline">YOUR RUNNING <span className="uss-her-headline-accent">HOME.</span></h1>
            <p>Good to have you here.</p>
          </>}
        />
      </header>
      <div className="uss-her-overview">
      <div className="uss-member-grid">
        <section
          className="uss-member-panel uss-member-identity uss-her-hero-card"
          aria-label="Member identity"
        >
          <div className="uss-her-hero-copy">
            <span className="uss-her-only uss-her-hero-art" aria-hidden="true" />
            <HerCopy classic={<p className="uss-member-kicker">MEMBER IDENTITY</p>}
              her={<><p className="uss-member-kicker">YOUR USS</p><p className="uss-her-hero-title uss-her-greeting">Hello, {firstName(member.displayName)}.</p><p>Your membership is active.</p></>} />
          </div>
          <div className="uss-dashboard-person">
            <MemberAvatar
              avatar={member.avatar}
              displayName={member.displayName}
              verified={member.photo.state === "verified"}
            />
            <div>
              <h2>{member.displayName}</h2>
              <Badge tone="success">Active · Email verified</Badge>
              <PhotoStatus verification={member.photo} audience="member" />
            </div>
          </div>
          <dl>
            <div>
              <dt>Member ID</dt>
              <dd>{member.memberId}</dd>
            </div>
          </dl>
          <p className="uss-dashboard-note">
            Show your Member Card at check-in for USS runs.
          </p>
          <LinkButton href="/dashboard/member-card" variant="secondary">
            View Member Card
          </LinkButton>
        </section>
        <section
          className="uss-member-panel uss-member-completion uss-her-card-surface"
          aria-label="Profile completion"
        >
          <div>
            <h2>Profile completion</h2>
            <strong>{member.completion.percentage}%</strong>
          </div>
          <progress
            value={member.completion.percentage}
            max={100}
            aria-label={`Profile ${member.completion.percentage}% complete`}
          />
          <p>{completionGuidance(member.completion)}</p>
          <LinkButton href="/dashboard/profile" variant="secondary">
            {member.completion.missingFields.length
              ? "Complete profile"
              : "Edit profile"}
          </LinkButton>
        </section>
      </div>
      <div className="uss-member-grid">
        <MemberSummaryPanels summary={summary} />
        {registrations ? (
          <DashboardRegistrations initial={registrations} />
        ) : (
          <>
            <DashboardSection title="Upcoming registrations">
              <DashboardUnavailable
                title="Upcoming registrations unavailable."
                description="Refresh the dashboard or open Events to check your registrations."
              />
              <LinkButton href="/dashboard/events" variant="text">
                Events overview
              </LinkButton>
            </DashboardSection>
            <DashboardSection title="Registration history">
              <DashboardUnavailable
                title="Registration history unavailable."
                description="Refresh the dashboard to try again."
              />
            </DashboardSection>
          </>
        )}
      </div>
      </div>
      <section className="uss-member-quick uss-her-tip">
        <HerBloom tone="magenta" className="uss-her-quick-bloom" />
        <h2>Make it yours.</h2>
        <p>Update your details or explore your account preferences.</p>
        <div>
          <LinkButton href="/dashboard/profile">Edit profile</LinkButton>
          <LinkButton href="/dashboard/settings" variant="secondary">
            Account settings
          </LinkButton>
        </div>
      </section>
    </>
  );
}
