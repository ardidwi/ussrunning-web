import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { signIn } from "./session";

/**
 * Owner bug 2026-12-14: browser Back into /admin showed a blank page after the admin session went idle while the
 * super admin was on the member side. Every Back path below must show either the page or a clear sign-in screen.
 * The idle clock is faked by backdating uss.admin_session_activity in the harness database (synthetic personas only).
 */
test.describe.configure({ mode: "serial" });

const HARNESS_SQL = "http://127.0.0.1:3141/sql";
async function sql(request: APIRequestContext, query: string) {
  const response = await request.post(HARNESS_SQL, { data: { query, params: [] } });
  expect(response.ok()).toBeTruthy();
}
const SUPER = "(SELECT id FROM uss.accounts WHERE auth_provider_user_id='e2e-provider-super')";
// A fresh idle clock for the super admin persona, so tests do not depend on each other.
const resetIdle = (request: APIRequestContext) => sql(request, `DELETE FROM uss.admin_session_activity WHERE account_id=${SUPER}`);
const makeIdle = (request: APIRequestContext) =>
  sql(request, `UPDATE uss.admin_session_activity SET last_seen_at=now()-interval '121 minutes' WHERE account_id=${SUPER}`);
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600_000);

const IDLE_TITLE = "You were signed out after 2 hours without activity.";
const adminShown = (page: Page) => expect(page.getByText(/Signed in as .* Super Admin/i).first()).toBeVisible();
// The "Member identity" section exists in Classic and in the USS HER staff preview (headline and breadcrumb differ by theme).
const dashboardShown = (page: Page) => expect(page.getByRole("region", { name: "Member identity" })).toBeVisible();
const signInShown = (page: Page) => expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
async function idleSignInShown(page: Page) {
  await expect(page).toHaveURL(/\/login\?.*reason=idle/);
  await expect(page.getByText(IDLE_TITLE)).toBeVisible();
  await signInShown(page);
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe("/admin");
}
async function signInAgainReturnsToAdmin(page: Page) {
  // Signing in again starts a new provider session (a fresh idle clock); the form returns to returnTo.
  await signIn(page.context(), "super_admin", new Date());
  await page.goto(new URL(page.url()).searchParams.get("returnTo")!);
  await adminShown(page);
}

test("a plain member (no staff preview) still sees the Classic dashboard heading", async ({ context, page }) => {
  // USS HER is OFF by default and only super admins get the staff preview, so members keep the Classic copy.
  await signIn(context, "member");
  await page.goto("/dashboard");
  await expect(page.locator(".uss-member-shell")).toHaveAttribute("data-theme", "classic");
  await expect(page.getByRole("heading", { level: 1, name: /WELCOME BACK,/ })).toBeVisible();
});

for (const [how, leave] of [
  ["a full page load", (page: Page) => page.goto("/dashboard")],
  ["the Back to MY USS link", async (page: Page) => {
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: /Back to MY USS/ }).click();
  }],
] as const) {
  test(`idle super admin on the member dashboard (reached by ${how}), Back into /admin shows the idle sign-in`, async ({ context, page, request }) => {
    await resetIdle(request);
    await signIn(context, "super_admin", hoursAgo(3));
    await page.goto("/admin?module=overview");
    await adminShown(page);
    await leave(page);
    await dashboardShown(page);
    await makeIdle(request);
    await page.goBack();
    await idleSignInShown(page);
    await signInAgainReturnsToAdmin(page);
  });
}

test("an idle session that is still alive at the provider gets the sign-in form, never a redirect loop", async ({ context, page, request }) => {
  await resetIdle(request);
  await signIn(context, "super_admin", hoursAgo(3));
  await page.goto("/admin?module=overview");
  await adminShown(page);
  await makeIdle(request);
  // The idle session is still valid at the provider here (no sign-out has run yet), as when a provider sign-out
  // fails: /login must keep the form instead of bouncing it to /admin, and a reload must not loop.
  await page.goto("/login?reason=idle&returnTo=%2Fadmin");
  await idleSignInShown(page);
  await page.reload();
  await idleSignInShown(page);
  await page.goto("/admin");
  await idleSignInShown(page);
});

test("admin navigation then Back and Forward show the admin pages", async ({ context, page, request }) => {
  await resetIdle(request);
  await signIn(context, "super_admin");
  await page.goto("/admin?module=overview");
  await adminShown(page);
  await page.goto("/admin?module=events");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/module=overview/);
  await adminShown(page);
  await page.goForward();
  await expect(page).toHaveURL(/module=events/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("re-auth sign-in screen, Back to the admin page, Forward, then returning", async ({ context, page, request }) => {
  await resetIdle(request);
  await signIn(context, "super_admin");
  await page.goto("/admin?module=overview");
  await adminShown(page);
  await page.goto("/login?reason=reauth&returnTo=%2Fadmin%3Fmodule%3Doverview");
  await expect(page.getByText("Please confirm it's you.")).toBeVisible();
  await signInShown(page);
  await page.goBack();
  await adminShown(page);
  await page.goForward();
  await signInShown(page);
  await page.goto(new URL(page.url()).searchParams.get("returnTo")!);
  await adminShown(page);
});

test("Back after signing out shows the sign-in screen, not a private page or a blank one", async ({ context, page, request }) => {
  await resetIdle(request);
  await signIn(context, "super_admin");
  await page.goto("/admin?module=overview");
  await adminShown(page);
  await page.goto("/dashboard");
  await dashboardShown(page);
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).not.toHaveURL(/\/dashboard/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await signInShown(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await signInShown(page);
});

test("Back across the signed-in /login -> /admin redirect returns to the page before", async ({ context, page, request }) => {
  await resetIdle(request);
  await signIn(context, "super_admin");
  await page.goto("/dashboard");
  await dashboardShown(page);
  await page.goto("/login?returnTo=%2Fadmin");
  await expect(page).toHaveURL(/\/admin$/);
  await adminShown(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard/);
  await dashboardShown(page);
});
