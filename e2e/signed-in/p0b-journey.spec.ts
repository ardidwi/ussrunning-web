import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { signIn, type Persona } from "./session";

/**
 * P0b: one signed-in member journey across MY USS and the public Runs pages, without re-login, plus the
 * anonymous / expired / restricted personas. Synthetic identities and isolated PGlite only.
 * Harness limit: the fake auth server has no sign-out endpoint, so "sign out" here ends the session by removing
 * the session cookie (the sign-out action itself is covered by unit tests).
 */
test.describe.configure({ mode: "serial" });

const HARNESS_SQL = "http://127.0.0.1:3141/sql";
async function sql(request: APIRequestContext, query: string, params: unknown[] = []) {
  const response = await request.post(HARNESS_SQL, { data: { query, params } });
  expect(response.ok()).toBeTruthy();
  const body = await response.json() as { fields: { name: string }[]; rows: unknown[][] };
  return body.rows.map(row => Object.fromEntries(body.fields.map((field, i) => [field.name, row[i]])) as Record<string, string>);
}

const slug = "e2e-p0b-" + Date.now().toString(36);
const title = "P0b Journey Run";
const runPath = "/runs/" + slug;

test.beforeAll(async ({ request }) => {
  // Starts after the seeded runs (3 and 6 days out) so it never becomes the member persona's "next run".
  await sql(request,
    `INSERT INTO uss.events(slug,title,starts_at,ends_at,status,capacity,venue_name,timezone,checkin_enabled)
     VALUES($1,$2,now()+interval '9 days',now()+interval '9 days 3 hours','registration_open',NULL,'GBK Senayan, Gate 5','Asia/Jakarta',false)`,
    [slug, title]);
});

async function expectSignedInDashboard(page: Page) {
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
}

test("member: MY USS → Your Runs → Find a run → register → back to MY USS, identity stable, then signed out", async ({ context, page, request }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(context, "journey");

  // Login and join pages send a signed-in member onward instead of showing a sign-in form.
  await page.goto("/login");
  await expectSignedInDashboard(page);
  await page.goto("/join?returnTo=%2Fruns");
  await expect(page).toHaveURL(/\/runs$/);

  // MY USS → Your Runs → Find a run → the public event.
  await page.locator("header").getByRole("link", { name: /MY USS/i }).click();
  await expectSignedInDashboard(page);
  await page.getByRole("navigation", { name: "Member navigation" }).getByRole("link", { name: "Events" }).click();
  await expect(page.getByRole("heading", { name: "YOUR RUNS." })).toBeVisible();
  await page.getByRole("link", { name: "Find a run" }).click();
  await expect(page).toHaveURL(/\/runs$/);
  await page.goto(runPath);
  await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();

  // Register without signing in again.
  const panel = page.getByRole("region", { name: "Event registration" });
  await panel.getByRole("button", { name: "Join this run" }).click();
  await expect(panel.getByText("Confirmed").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Join this run" })).toHaveCount(0);
  // Confirmed: check-in is the permanent Member Card, no Event Pass wording.
  await expect(panel.getByRole("link", { name: "Show Member Card" })).toHaveAttribute("href", "/dashboard/member-card");
  await expect(panel.getByRole("button", { name: "Join this run" })).toHaveCount(0);
  await expect(panel.getByText(/Event Pass/)).toHaveCount(0);
  const [row] = await sql(request,
    "SELECT r.status FROM uss.event_registrations r JOIN uss.events e ON e.id=r.event_id JOIN uss.accounts a ON a.id=r.account_id WHERE e.slug=$1 AND a.email='journey@e2e.example.test'",
    [slug]);
  expect(row?.status).toBe("confirmed");

  // Back to MY USS: the registration is listed and survives a refresh.
  await page.locator("header").getByRole("link", { name: /MY USS/i }).click();
  await expectSignedInDashboard(page);
  await page.goto("/dashboard/events");
  await expect(page.locator("li", { hasText: title }).first()).toBeVisible();
  await page.reload();
  await expect(page.locator("li", { hasText: title }).first()).toBeVisible();

  // Back / forward keep the same identity.
  await page.goBack();
  await expectSignedInDashboard(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/dashboard\/events$/);
  await expect(page.locator("li", { hasText: title }).first()).toBeVisible();
  await page.goto("/dashboard/member-card");
  await expect(page.getByText("Raka Rute", { exact: true }).first()).toBeVisible();

  // Signed out: private pages need login again; public pages stay public.
  await context.clearCookies();
  await page.goto("/dashboard/events");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard%2Fevents/);
  await page.goto(runPath);
  await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
});

test("anonymous visitor: Register leads to sign-in and back to the same run", async ({ context, page }) => {
  await page.goto("/runs");
  await expect(page).toHaveURL(/\/runs$/);
  await page.goto(runPath);
  await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
  const join = page.getByRole("region", { name: "Join this run" });
  const signInLink = join.getByRole("link", { name: "Sign in to join" });
  await expect(signInLink).toBeVisible();
  await expect(signInLink).toHaveAttribute("href", `/login?returnTo=${encodeURIComponent(runPath)}`);
  await expect(join.getByRole("link", { name: "Create a USS ID" })).toHaveAttribute("href", `/join?returnTo=${encodeURIComponent(runPath)}`);
  await expect(page.getByText("Your session has expired")).toHaveCount(0);
  await signInLink.click();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();

  // Signing in (harness: session cookie) on that same URL returns to the run, ready to register.
  await signIn(context, "waitlister");
  await page.reload();
  await expect(page).toHaveURL(new RegExp(runPath.replace(/[/-]/g, "\\$&") + "$"));
  await expect(page.getByRole("region", { name: "Event registration" }).getByRole("button", { name: "Join this run" })).toBeVisible();
});

test("unsafe returnTo values fall back to MY USS", async ({ context, page }) => {
  await signIn(context, "member");
  for (const target of ["https%3A%2F%2Fevil.example", "%2F%2Fevil.example", "%2Fapi%2Fauth%2Fsign-out", "%2Flogin"]) {
    await page.goto(`/login?returnTo=${target}`);
    await expectSignedInDashboard(page);
  }
});

test("expired session: private pages ask for login, public pages stay public", async ({ context, page }) => {
  await context.addCookies([{ name: "__Secure-neon-auth.session_token", value: "e2e-expired-" + randomUUID(), domain: "localhost", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard&reason=session-expired$/);
  await expect(page.getByText("Your session has expired.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
  await page.goto(runPath);
  await expect(page.getByRole("region", { name: "Join this run" }).getByRole("link", { name: "Sign in to join" })).toBeVisible();
});

test("incomplete profile: MY USS goes to onboarding, the run page stays public", async ({ context, page }) => {
  await signIn(context, "incomplete");
  await page.goto("/login");
  await expect(page).toHaveURL(/\/dashboard\/onboarding/);
  await page.goto(runPath);
  await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
});

for (const persona of ["unverified", "suspended", "deactivated"] as Persona[]) {
  test(`${persona}: login page does not loop and shows no private data; registration is refused server-side`, async ({ context, page, request }) => {
    await signIn(context, persona);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Community runs attended")).toHaveCount(0);
    await page.goto(runPath);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    const register = page.getByRole("region", { name: "Event registration" }).getByRole("button", { name: "Join this run" });
    if (await register.isVisible().catch(() => false)) {
      await register.click();
      await page.waitForLoadState("networkidle");
    }
    const [row] = await sql(request,
      "SELECT count(*)::text n FROM uss.event_registrations r JOIN uss.events e ON e.id=r.event_id JOIN uss.accounts a ON a.id=r.account_id WHERE e.slug=$1 AND a.email=$2",
      [slug, `${persona}@e2e.example.test`]);
    expect(row.n).toBe("0");
  });
}

test("new member: run → sign up → verify → onboarding → back to the same run, no place reserved", async ({ context, page, request }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(runPath);
  await page.getByRole("region", { name: "Join this run" }).getByRole("link", { name: "Create a USS ID" }).click();
  await expect(page).toHaveURL(new RegExp("/join\\?returnTo=" + encodeURIComponent(runPath).replace(/[%-]/g, "\\$&") + "$"));

  // Sign-up outcome (harness: the provider account already exists as pending_verification). The app records the
  // selected run for this account and issues a single-use link; the link the email carries holds only the run path.
  const [joiner] = await sql(request, "SELECT id FROM uss.accounts WHERE email='joiner@e2e.example.test'");
  await sql(request,
    `INSERT INTO uss.audit_logs(actor_account_id,action,entity_type,entity_id,change_summary)
     SELECT $1::uuid,'account.verification_intent','account',$1::uuid,jsonb_build_object('eventId',e.id) FROM uss.events e WHERE e.slug=$2`,
    [joiner.id, slug]);
  const token = randomBytes(32).toString("base64url");
  const [issued] = await sql(request, "SELECT code FROM uss.issue_email_verification($1::uuid,$2,86400,600,86400,3)",
    [joiner.id, createHash("sha256").update(token, "utf8").digest("hex")]);
  expect(issued.code).toBe("VERIFICATION_ISSUED");
  await signIn(context, "joiner");

  // Verify: the link page forwards the run to the verify screen; after verification, Sign in leads to the run.
  await page.goto("/api/account/verify-email#" + new URLSearchParams({ token, returnTo: runPath }).toString());
  await expect(page).toHaveURL(new RegExp("/login\\?flow=verify&returnTo=" + encodeURIComponent(runPath).replace(/[%-]/g, "\\$&")));
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByText("EMAIL VERIFIED.")).toBeVisible();
  const [account] = await sql(request, "SELECT status FROM uss.accounts WHERE id=$1", [joiner.id]);
  expect(account.status).toBe("active");
  await page.getByRole("link", { name: "Sign in", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(runPath.replace(/[/-]/g, "\\$&") + "$"));

  // Register asks for the missing setup step; onboarding returns to the same run and reserves nothing.
  const panel = page.getByRole("region", { name: "Event registration" });
  await panel.getByRole("button", { name: "Join this run" }).click();
  await page.getByRole("link", { name: "Continue setup" }).click();
  await expect(page).toHaveURL(/\/dashboard\/onboarding\?returnTo=/);
  await expect(page.getByText("Your place is not reserved yet.")).toBeVisible();
  const countRegistrations = async () => (await sql(request,
    "SELECT count(*)::text n FROM uss.event_registrations r JOIN uss.events e ON e.id=r.event_id WHERE e.slug=$1 AND r.account_id=$2",
    [slug, joiner.id]))[0].n;
  expect(await countRegistrations()).toBe("0");
  await page.getByRole("checkbox", { name: /I acknowledge the Privacy Policy/ }).check();
  await page.getByRole("button", { name: "Acknowledge and continue" }).click();
  await expect(page).toHaveURL(new RegExp(runPath.replace(/[/-]/g, "\\$&") + "$"));
  await expect(panel.getByRole("button", { name: "Join this run" })).toBeVisible();
  expect(await countRegistrations()).toBe("0");
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`signed in at ${viewport.width}px: public page → MY USS → dashboard`, async ({ context, page }) => {
    await page.setViewportSize(viewport);
    await signIn(context, "member");
    await page.goto(runPath);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    const header = page.locator("header");
    const direct = header.getByRole("link", { name: /MY USS/i });
    if (!(await direct.first().isVisible())) await header.getByRole("button", { name: /menu/i }).first().click();
    await page.getByRole("link", { name: /MY USS/i }).filter({ visible: true }).first().click();
    await expectSignedInDashboard(page);
  });
}
