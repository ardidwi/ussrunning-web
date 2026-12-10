import ScannerReference from "@/features/check-in/components/ScannerReference";
import StoryReference from "@/features/stories-cms/StoryReference";
import MediaReference from "@/features/media/MediaReference";
import GalleryReference from "@/features/gallery-cms/GalleryReference";
import EventReference from "@/features/events-cms/EventReference";
import EventOpsReference from "@/features/events-cms/EventOpsReference";
import PartnerReference from "@/features/partners-cms/PartnerReference";
import DashboardReference from "@/features/member-dashboard/components/DashboardReference";
import RegistrationReference from "@/features/event-registration/components/RegistrationReference";
import PassReference from "@/features/event-pass/components/PassReference";
import MemberCardReference from "@/features/member-card/components/MemberCardReference";
import CmsReference from "@/features/cms/CmsReference";
import { cmsModule } from "@/features/cms/navigation";
import MemberReference from "@/components/dashboard/MemberReference";
import AuthReference from "@/components/auth/AuthReference";
import AuthShell from "@/components/auth/AuthShell";
import { getClientAuthPolicy } from "@/lib/auth/policy";
import type { AuthFlow } from "@/lib/auth/contract";
import { notFound } from "next/navigation";
import FormReference from "@/components/ui/FormReference";
export default async function DesignSystemPage({
  searchParams,
}: {
  searchParams: Promise<{
    surface?: string;
    flow?: string;
    scenario?: string;
    role?: string;
    module?: string;
  }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const {
    surface,
    flow: requested,
    scenario = "success",
    role,
    module,
  } = await searchParams;
  if (surface === "dashboard")
    return (
      <DashboardReference
        scenario={scenario}
        role={role === "admin" || role === "super_admin" ? role : "member"}
      />
    );
  if (surface === "registration")
    return <RegistrationReference scenario={scenario} view={requested} />;
  if (surface === "scanner") return <ScannerReference scenario={scenario} />;
  if (surface === "stories") return <StoryReference scenario={scenario} view={requested} />;
  if (surface === "media") return <MediaReference scenario={scenario} />;
  if (surface === "gallery") return <GalleryReference scenario={scenario} view={requested} />;
  if (surface === "event-ops") return <EventOpsReference scenario={scenario} view={requested} />;
  if (surface === "events") return <EventReference scenario={scenario} view={requested} />;
  if (surface === "partners") return <PartnerReference scenario={scenario} view={requested} role={role === "member" || role === "super_admin" ? role : "admin"} />;
  if (surface === "pass") return <PassReference scenario={scenario} />;
  if (surface === "card") return <MemberCardReference scenario={scenario} />;
  if (surface === "cms")
    return (
      <CmsReference
        role={
          role === "super_admin"
            ? "super_admin"
            : role === "member"
              ? "member"
              : "admin"
        }
        module={cmsModule(module)}
        scenario={scenario}
      />
    );
  if (surface === "auth") {
    const flow: AuthFlow =
      requested === "register" ||
      requested === "verify" ||
      requested === "forgot" ||
      requested === "reset"
        ? requested
        : "login";
    return (
      <AuthShell
        heading="Auth flow reference"
        description="Development-only interaction review."
        tabs={flow === "login" || flow === "register" ? { active: flow, loginHref: "/design-system?surface=auth&flow=login", joinHref: "/design-system?surface=auth&flow=register" } : undefined}
        legal={flow === "login"}
      >
        <AuthReference
          flow={flow}
          scenario={scenario}
          policy={getClientAuthPolicy()}
        />
      </AuthShell>
    );
  }
  if (surface === "member")
    return <MemberReference view={requested} scenario={scenario} />;
  return <FormReference />;
}
