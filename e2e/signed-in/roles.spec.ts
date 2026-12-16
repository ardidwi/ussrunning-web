import { expect, test, type Page } from "@playwright/test";
import { signIn, type Persona } from "./session";

// Role QA on real routes with synthetic personas (e2e/harness/seed.mjs).
const SLOTS: Record<string, string> = {
  media: "MEDIA LIBRARY.",
  participants: "Participants",
  notifications: "Notifications",
  "data-rights": "Data requests",
  settings: "Settings & health",
  roles: "Roles & access",
};
const restricted = (page: Page) => page.getByRole("heading", { name: "ACCESS RESTRICTED." });

test.describe("admin slot access: admin vs super_admin", () => {
  for (const persona of ["admin", "super_admin"] as const) {
    for (const [module, heading] of Object.entries(SLOTS)) {
      const allowed = persona === "super_admin" || !["data-rights", "settings", "roles"].includes(module);
      test(`${persona} ${allowed ? "opens" : "is refused"} /admin?module=${module}`, async ({ context, page }) => {
        await signIn(context, persona);
        await page.goto("/admin?module=" + module);
        if (allowed) {
          await expect(page.getByRole("heading", { name: heading })).toBeVisible();
          await expect(restricted(page)).toHaveCount(0);
        } else {
          await expect(restricted(page)).toBeVisible();
          await expect(page.getByRole("heading", { name: heading })).toHaveCount(0);
        }
        const nav = page.getByRole("navigation").first();
        if (persona === "admin") await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(0);
      });
    }
  }
});

test("anonymous visitors are sent to sign-in for member and admin routes", async ({ page }) => {
  for (const path of ["/dashboard", "/admin?module=settings", "/admin?module=settings&view=health"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?returnTo=/);
  }
});

for (const [persona, expectation] of [
  ["unverified", "VERIFY YOUR EMAIL."],
  ["suspended", null],
  ["deactivated", null],
] as [Persona, string | null][]) {
  test(`${persona} account sees no private dashboard or admin data`, async ({ context, page }) => {
    await signIn(context, persona);
    await page.goto("/dashboard");
    if (expectation) await expect(page.getByRole("heading", { name: expectation })).toBeVisible();
    await expect(page.getByText("WELCOME BACK")).toHaveCount(0);
    await expect(page.getByText("Community runs attended")).toHaveCount(0);
    await page.goto("/admin?module=overview");
    await expect(page.getByText("Event operations")).toHaveCount(0);
    await expect(page.getByText("Saturday Long Run")).toHaveCount(0);
  });
}

test("incomplete member is routed to onboarding but keeps data rights access", async ({ context, page }) => {
  await signIn(context, "incomplete");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard\/onboarding/);
  const settings = await page.goto("/dashboard/settings");
  expect(settings?.status()).toBeLessThan(500);
  await expect(page).toHaveURL(/\/dashboard\/settings/);
});

test("active member overview: Member Card, next run checks in with the Member Card, real attendance, own activity", async ({ context, page }) => {
  await signIn(context, "member");
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
  const next = page.locator("section", { has: page.getByRole("heading", { name: "Next run" }) });
  await expect(next.getByText("Saturday Long Run: Senayan Loop")).toBeVisible();
  await expect(next.getByText("Check in with your Member Card")).toBeVisible();
  await expect(next.getByRole("link", { name: "Show Member Card" })).toHaveAttribute("href", "/dashboard/member-card");
  await expect(next.getByText(/Event Pass/)).toHaveCount(0);
  const attendance = page.locator("section", { has: page.getByRole("heading", { name: "Attendance", exact: true }) });
  await expect(attendance.getByText("Community runs attended")).toBeVisible();
  await expect(attendance.locator("dd").first()).toHaveText("3");
  await expect(attendance.getByText("3 weeks")).toBeVisible();
  await expect(page.getByText("Notifications are not available yet.")).toHaveCount(0);
  const activity = page.locator("section", { has: page.getByRole("heading", { name: "Recent activity" }) });
  await expect(activity.getByText(/Checked in at/).first()).toBeVisible();
  await page.goto("/dashboard/events#attendance");
  await expect(page.getByRole("heading", { name: "Attendance history" })).toBeVisible();
  await expect(page.locator("#attendance").getByText("Car Free Day 10K")).toBeVisible();
  await page.goto("/dashboard/member-card");
  await expect(page).toHaveURL(/\/dashboard\/member-card/);
  await expect(page.getByText("Rani Lari", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Budi Baru", { exact: true })).toHaveCount(0);
  await page.goto("/dashboard/profile");
  await expect(page.getByLabel("Full name")).toHaveValue("Rani Lari");
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("heading", { name: "SETTINGS.", exact: true })).toBeVisible();
  // A member is never shown admin modules.
  await page.goto("/admin?module=overview");
  await expect(page.getByRole("heading", { name: "Needs attention" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "CMS navigation" })).toHaveCount(0);
});

test("admin overview shows upcoming events with real counts but no Super Admin entry points", async ({ context, page }) => {
  await signIn(context, "admin");
  await page.goto("/admin?module=overview");
  const events = page.locator("section", { has: page.getByRole("heading", { name: "Upcoming events", exact: true }) });
  const saturday = events.locator("li", { hasText: "Saturday Long Run: Senayan Loop" });
  await expect(saturday).toBeVisible();
  await expect(saturday.getByText("10 / 40")).toBeVisible();
  await expect(saturday.getByRole("link", { name: /Event check-in/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Scan member card" })).toHaveAttribute("href", "/admin?module=member-scanner");
  const nav = page.getByRole("navigation", { name: "CMS navigation" });
  await expect(nav.getByRole("link", { name: /Roles & access|Data requests|Settings & health/ })).toHaveCount(0);
});

test("super admin navigation adds roles, audit, data requests and settings & health", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.goto("/admin?module=overview");
  const nav = page.getByRole("navigation", { name: "CMS navigation" });
  for (const [name, href] of [
    ["Members", "/admin?module=members"],
    ["Roles & access", "/admin?module=roles"],
    ["Audit history", "/admin?module=activity"],
    ["Data requests", "/admin?module=data-rights"],
    ["Settings & health", "/admin?module=settings"],
  ]) {
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveAttribute("href", href);
  }
  await expect(page.getByRole("heading", { name: /Governance/ })).toHaveCount(0);
});

test("system health is read-only, honest and discloses no configuration values", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.goto("/admin?module=settings&view=health");
  await expect(page.getByRole("heading", { level: 1, name: "System health" })).toBeVisible();
  const item = (label: string) => page.locator("li.uss-health-item", { has: page.getByRole("heading", { name: label }) });
  // The harness uses http:// for its fake auth origin, which production rules reject: reported honestly.
  await expect(item("Authentication provider")).toContainText("Failing");
  await expect(item("Authentication provider")).toContainText("NEON_AUTH_BASE_URL must be an HTTPS URL");
  await expect(item("Database connectivity")).toContainText("OK");
  await expect(item("Migration status")).toContainText("OK");
  await expect(item("Migration ledger")).toContainText("OK");
  await expect(item("Runtime database privileges")).toContainText("Failing"); // Test harness uses an owner connection.
  await expect(item("Resend configuration")).toContainText("Not configured");
  await expect(item("Public object storage")).toContainText("Not configured");
  await expect(item("Private object storage")).toContainText("Not configured");
  await expect(item("Authenticated operational acceptance")).toContainText("Not yet tested");
  await expect(item("Actual email delivery")).toContainText("Not yet tested");
  await expect(item("Resend provider acceptance")).toContainText("Not configured");
  await expect(item("Notification scheduler")).toContainText("Not configured");
  const html = await page.content();
  for (const secret of ["e2e-harness-cookie-secret", "uss-e2e-harness.invalid", "127.0.0.1:3141", "postgresql://"]) expect(html).not.toContain(secret);
  await signIn(context, "admin");
  await page.goto("/admin?module=settings&view=health");
  await expect(restricted(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "System health" })).toHaveCount(0);
});

test("super admin edits email copy: inline validation, preview, publish, conflict-safe", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.goto("/admin?module=settings");
  await expect(page.getByLabel("Email template")).toHaveValue("member_welcome");
  const story = page.getByLabel("Crew story");
  await story.fill("Visit www.evil.example for more");
  await expect(page.getByText(/Links, web addresses and email addresses are not allowed/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish copy" })).toBeDisabled();
  await story.fill("");
  await page.getByLabel("Headline").fill("Welcome, {firstName}.");
  await page.getByRole("button", { name: "Preview email" }).click();
  const frame = page.frameLocator("iframe[title='Rendered email preview']");
  await expect(frame.getByRole("heading", { name: /Welcome, Preview\./i })).toBeVisible();
  await page.getByRole("button", { name: "Publish copy" }).click();
  await expect(page.getByText(/Published version 1\./).first()).toBeVisible();
  await page.getByLabel("Email template").selectOption("verification");
  await expect(page.getByText(/one-time link are managed by USS/)).toBeVisible();
  await expect(page.getByLabel("Headline")).toHaveCount(0);
});
