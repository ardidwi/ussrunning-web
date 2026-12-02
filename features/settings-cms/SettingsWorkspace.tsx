import Link from "next/link";
import { LinkButton } from "@/components/ui";
import type { Query } from "@/features/history/query";
import { DEFAULT_EMAIL_COPY } from "@/lib/notifications/notification-branded";
import { readSettings, SettingsError, type SettingsSnapshot } from "@/lib/settings/settings-service";
import { readSystemHealth, SystemHealthError } from "@/lib/system-health/service";
import type { SystemHealthReport } from "@/lib/system-health/types";
import { ContactSettingsEditor } from "./ContactSettingsEditor";
import { EmailSettingsEditor } from "./EmailSettingsEditor";
import { SystemHealthView } from "./SystemHealthView";

type View = "settings" | "health";
export function settingsView(query: Query | undefined): View {
  return query?.view === "health" ? "health" : "settings";
}

/**
 * Admin slot for /admin?module=settings (settings.manage, Super Admin only), with a read-only
 * System Health view at &view=health. Each service re-authorizes on the server; the navigation
 * gate is UX only.
 */
export async function SettingsWorkspace({ query }: { query?: Query } = {}) {
  const view = settingsView(query);
  if (view === "health") {
    let report: SystemHealthReport | null = null;
    let code = "SYSTEM_HEALTH_UNAVAILABLE";
    try {
      report = await readSystemHealth();
    } catch (error) {
      if (error instanceof SystemHealthError) code = error.code;
    }
    return <SettingsShell view={view}><SystemHealthView report={report} code={code} /></SettingsShell>;
  }
  let snapshot: SettingsSnapshot | null = null;
  let code = "SETTINGS_UNAVAILABLE";
  try {
    snapshot = await readSettings();
  } catch (error) {
    if (error instanceof SettingsError) code = error.code;
  }
  return <SettingsShell view={view}><SettingsView snapshot={snapshot} code={code} /></SettingsShell>;
}

function SettingsShell({ view, children }: { view: View; children: React.ReactNode }) {
  return (
    <section className="uss-member-panel uss-settings" aria-labelledby="settings-heading">
      <header className="uss-member-intro">
        <p className="uss-member-kicker">USS CMS / SYSTEM SETTINGS</p>
        <h1 id="settings-heading">{view === "health" ? "SYSTEM HEALTH." : "SYSTEM SETTINGS."}</h1>
        <p>
          {view === "health"
            ? "Separate, honest states for configuration, database, sign-in, email, storage and the scheduler."
            : "Member email copy, contact and social links. Security content, links, tokens and provider credentials stay in code and cannot be changed here. Every change is recorded in the audit log."}
        </p>
      </header>
      <nav aria-label="Settings sections" className="uss-settings-tabs">
        <Link href="/admin?module=settings" aria-current={view === "settings" ? "page" : undefined}>Settings</Link>
        <Link href="/admin?module=settings&view=health" aria-current={view === "health" ? "page" : undefined}>System health</Link>
      </nav>
      {children}
    </section>
  );
}

export function SettingsView({ snapshot, code }: { snapshot: SettingsSnapshot | null; code?: string }) {
  if (!snapshot) {
    return (
      <div role="alert" className="uss-settings-state">
        <h2>{code === "SETTINGS_FORBIDDEN" ? "Settings are restricted." : "Settings are unavailable."}</h2>
        <p>
          {code === "SETTINGS_FORBIDDEN"
            ? "System settings require the Super Admin role. Nothing was changed."
            : "Settings could not be loaded. Nothing was changed. Refresh to try again."}
        </p>
        <LinkButton href="/admin?module=settings" variant="secondary">Refresh</LinkButton>
      </div>
    );
  }
  return (
    <>
      <p className="uss-settings-pending" role="note">All email copy is pending owner approval before go-live.</p>
      <EmailSettingsEditor templates={snapshot.templates} defaults={DEFAULT_EMAIL_COPY} />
      <ContactSettingsEditor initial={snapshot.contact} />
    </>
  );
}
