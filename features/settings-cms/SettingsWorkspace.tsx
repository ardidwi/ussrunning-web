import Link from "next/link";
import { readEmailSettings } from "./email-settings-actions";
import { EmailSettingsEditor } from "./EmailSettingsEditor";

export async function SettingsWorkspace() {
  const result = await readEmailSettings();
  return (
    <section className="uss-cms-workspace">
      <h1>Email settings</h1>
      {result.ok ? (
        <>
          <section aria-label="Templates">
            <EmailSettingsEditor templates={result.templates} />
          </section>
          <section aria-labelledby="settings-footer-title">
            <h2 id="settings-footer-title">Email footer</h2>
            <dl>
              <dt>Contact email</dt><dd>{result.footer.contactEmail ?? "Not published"}</dd>
              <dt>Instagram</dt><dd>{result.footer.instagram ?? "Not published"}</dd>
              <dt>Strava</dt><dd>{result.footer.strava ?? "Not published"}</dd>
            </dl>
            <Link href="/admin?module=content">Edit website contact and social links</Link>
          </section>
        </>
      ) : <p role="alert">Email settings are unavailable. Refresh the workspace or contact the site owner.</p>}
    </section>
  );
}
