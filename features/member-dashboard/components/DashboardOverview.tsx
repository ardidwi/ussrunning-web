import { Badge, LinkButton } from "@/components/ui";
import { MemberAvatar } from "@/features/member-card/components/MemberAvatar";
import { PhotoStatus } from "@/features/member-card/components/PhotoStatus";
import { completionGuidance, type DashboardMember } from "../model";
import { DashboardSection, DashboardUnavailable } from "./DashboardSection";
import { DashboardRegistrations } from "@/features/event-registration/components/DashboardRegistrations";
import type { HistoryResult } from "@/features/event-registration/model";
import type { MemberDashboardSummary } from "@/lib/member/dashboard-summary";
import { MemberSummaryPanels } from "./MemberSummaryPanels";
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
        <p className="uss-member-kicker">MY USS / YOUR CREW. YOUR NEXT RUN.</p>
        <h1>
          WELCOME BACK,
          <br />
          <span>{member.displayName}.</span>
        </h1>
        <p>
          Your USS home: your Member Card, your next run and the runs you
          actually showed up for.
        </p>
      </header>
      <div className="uss-member-grid">
        <section
          className="uss-member-panel uss-member-identity"
          aria-label="Member identity"
        >
          <p className="uss-member-kicker">MEMBER IDENTITY</p>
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
            Your permanent community identity. Show it at check-in for every
            USS run.
          </p>
          <LinkButton href="/dashboard/member-card" variant="secondary">
            View Member Card
          </LinkButton>
        </section>
        <section
          className="uss-member-panel uss-member-completion"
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
      <section className="uss-member-quick">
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
