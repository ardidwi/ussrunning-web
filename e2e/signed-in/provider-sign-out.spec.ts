import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { signIn } from "./session";

/**
 * Audit 2026-12-16: Neon Auth refused the idle sign-out with 403 (empty Origin on a GET navigation), so the
 * provider session survived. The harness now checks Origin like Neon Auth and revokes a signed-out session, so
 * each case proves the provider session is really ended: the same cookie no longer opens a private page.
 * Synthetic personas only.
 */
test.describe.configure({ mode: "serial" });

const HARNESS_SQL = "http://127.0.0.1:3141/sql";
async function sql(request: APIRequestContext, query: string) {
  const response = await request.post(HARNESS_SQL, { data: { query, params: [] } });
  expect(response.ok()).toBeTruthy();
}
const SUPER = "(SELECT id FROM uss.accounts WHERE auth_provider_user_id='e2e-provider-super')";
const signInShown = (page: Page) => expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
async function sessionIsRevoked(page: Page, persona: "super_admin" | "member", startedAt: Date) {
  await signIn(page.context(), persona, startedAt);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?/);
  await signInShown(page);
}

test("idle sign-out reached without Origin or Referer revokes the provider session", async ({ context, page, request }) => {
  await sql(request, `DELETE FROM uss.admin_session_activity WHERE account_id=${SUPER}`);
  const started = new Date(Date.now() - 3 * 3600_000);
  await signIn(context, "super_admin", started);
  await page.goto("/admin?module=overview");
  await expect(page.getByText(/Signed in as .* Super Admin/i).first()).toBeVisible();
  await sql(request, `UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '121 minutes' WHERE account_id=${SUPER}`);
  // A direct navigation, as from history or a typed URL: the browser sends neither Origin nor Referer.
  // The redirect chain can supersede this navigation (ERR_ABORTED); the page it settles on is what counts.
  await page.goto("/admin/idle").catch(() => undefined);
  await expect(page).toHaveURL(/\/login\?.*reason=idle/);
  await signInShown(page);
  await sessionIsRevoked(page, "super_admin", started);
});

test("Sign out revokes the provider session", async ({ context, page }) => {
  // Now, not earlier: an earlier "sign out all devices" (cutoff = its time) must not end this new session.
  const started = new Date();
  await signIn(context, "member", started);
  await page.goto("/dashboard");
  await expect(page.getByText("WELCOME BACK").first()).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).not.toHaveURL(/\/dashboard/);
  await sessionIsRevoked(page, "member", started);
});

test("Sign out all devices revokes the provider session", async ({ context, page }) => {
  // Now, not earlier: an earlier "sign out all devices" (cutoff = its time) must not end this new session.
  const started = new Date();
  await signIn(context, "member", started);
  await page.goto("/dashboard/settings");
  await page.getByRole("button", { name: "Sign out all devices" }).click();
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL(/\/login\?.*reason=signed_out_all/);
  await sessionIsRevoked(page, "member", started);
});
