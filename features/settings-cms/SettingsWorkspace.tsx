import { LinkButton } from "@/components/ui";
import { DEFAULT_EMAIL_COPY } from "@/lib/notifications/notification-branded";
import { readSettings, SettingsError, type SettingsSnapshot } from "@/lib/settings/settings-service";
import { ContactSettingsEditor } from "./ContactSettingsEditor";
import { EmailSettingsEditor } from "./EmailSettingsEditor";

/**
 * Admin slot for /admin?module=settings (settings.manage, Super Admin only).
 * readSettings re-authorizes on the server; the navigation gate is UX only.
 */
export async function SettingsWorkspace() {
  let snapshot: SettingsSnapshot | null = null;
  let code = "SETTINGS_UNAVAILABLE";
  try {
    snapshot = await readSettings();
  } catch (error) {
    if (error instanceof SettingsError) code = error.code;
  }
  return <SettingsView snapshot={snapshot} code={code} />;
}

export function SettingsView({ snapshot, code }: { snapshot: SettingsSnapshot | null; code?: string }) {
  return (
    <section className="uss-member-panel uss-settings" aria-labelledby="settings-heading">
      <header className="uss-member-intro">
        <p className="uss-member-kicker">USS CMS / SYSTEM SETTINGS</p>
        <h1 id="settings-heading">SYSTEM SETTINGS.</h1>
        <p>
          Member email copy, contact and social links. Security content, links, tokens and provider
          credentials stay in code and cannot be changed here. Every change is recorded in the audit log.
        </p>
        <p className="uss-settings-pending" role="note">
          All email copy is pending owner approval before go-live.
        </p>
      </header>
      {!snapshot ? (
        <div role="alert" className="uss-settings-state">
          <h2>{code === "SETTINGS_FORBIDDEN" ? "Settings are restricted." : "Settings are unavailable."}</h2>
          <p>
            {code === "SETTINGS_FORBIDDEN"
              ? "System settings require the Super Admin role. Nothing was changed."
              : "Settings could not be loaded. Nothing was changed. Refresh to try again."}
          </p>
          <LinkButton href="/admin?module=settings" variant="secondary">Refresh</LinkButton>
        </div>
      ) : (
        <>
          <EmailSettingsEditor templates={snapshot.templates} defaults={DEFAULT_EMAIL_COPY} />
          <ContactSettingsEditor initial={snapshot.contact} />
        </>
      )}
    </section>
  );
}
