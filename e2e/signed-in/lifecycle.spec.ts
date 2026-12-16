import { createHmac } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { signIn, type Persona } from "./session";
import { EVENT_PASS_TEST_KEY } from "../harness/pass-key.mjs";

/**
 * System audit 2026-12: one community run end to end on real routes, in order.
 * admin creates + publishes an Event (check-in enabled, capacity 2, waitlist) -> a member who signed up outside
 * /join acknowledges privacy in onboarding -> two RSVPs confirmed, a third waitlisted -> Event Pass issued ->
 * staff check-in shows the runner -> a duplicate scan is rejected -> attendance is recorded -> a cancellation
 * frees a seat (no automatic waitlist promotion under the current rules).
 * Harness limits (recorded in docs/SYSTEM-AUDIT-2026-12.md): object storage is not configured, so the photo upload
 * step and the photo at check-in render their "unavailable" states (photo bytes/URLs are covered by PGlite tests);
 * the notification job + email (job-issued pass) runs in tests/notification-job.test.mjs, not here.
 */
test.describe.configure({ mode: "serial" });

const HARNESS_SQL = "http://127.0.0.1:3141/sql";
async function sql(request: APIRequestContext, query: string, params: unknown[] = []) {
  const response = await request.post(HARNESS_SQL, { data: { query, params } });
  expect(response.ok()).toBeTruthy();
  const body = await response.json() as { fields: { name: string }[]; rows: unknown[][] };
  return body.rows.map(row => Object.fromEntries(body.fields.map((field, i) => [field.name, row[i]])) as Record<string, string>);
}
async function as(browser: Browser, persona: Persona): Promise<Page> {
  const context = await browser.newContext();
  await signIn(context, persona);
  return context.newPage();
}
const iso = (offsetMinutes: number) => new Date(Date.now() + offsetMinutes * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
const slug = "e2e-lifecycle-" + Date.now().toString(36);
const title = "Lifecycle Test Run";

async function rsvp(page: Page) {
  await page.goto("/runs/" + slug);
  const panel = page.getByRole("region", { name: "Event registration" });
  await panel.getByRole("button", { name: "Join this run" }).click();
  return panel;
}

test("community run: create, onboard, RSVP + waitlist, pass, check-in, duplicate, attendance, cancellation", async ({ browser, request }, testInfo) => {
  test.setTimeout(300_000);

  // 1. Admin creates the Event in the CMS, enables check-in, then publishes and opens registration.
  const admin = await as(browser, "admin");
  await admin.goto("/admin?module=events&view=create");
  await admin.getByLabel("Event title").fill(title);
  await admin.getByLabel("Public URL slug").fill(slug);
  await admin.getByLabel("Visibility").selectOption("public");
  // Start after the seeded "Saturday Long Run" (3 days out) so this Event never becomes the shared member persona's
  // "next run" if the spec stops early; check-in uses only the explicit window below.
  await admin.getByLabel("Start date and time").fill(iso(4 * 24 * 60));
  await admin.getByLabel("End date and time").fill(iso(4 * 24 * 60 + 180));
  await admin.getByLabel("Capacity").fill("2");
  await admin.getByLabel("Enable waitlist").check();
  await admin.getByLabel("Enable check-in").check();
  await admin.getByLabel("Check-in opens").fill(iso(-60));
  await admin.getByLabel("Check-in closes").fill(iso(5 * 24 * 60));
  await admin.getByRole("button", { name: "Create draft" }).click();
  await expect(admin.getByRole("heading", { name: "Manage event" })).toBeVisible();
  // Each transition re-mounts the editor with the new version (which also closes any open dialog), so reload to a
  // settled render before starting the next transition.
  await expect(admin).toHaveURL(/view=edit/);
  const editorUrl = admin.url();
  for (const [step, status] of [["Publish", "Published"], ["Open registration", "Registration open"]]) {
    await admin.goto(editorUrl);
    await admin.waitForLoadState("networkidle");
    await expect(admin.locator(".uss-event-lifecycle").getByRole("button", { name: step })).toBeEnabled();
    await admin.locator(".uss-event-lifecycle").getByRole("button", { name: step }).click();
    const dialog = admin.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: step }).click();
    await expect(dialog).toHaveCount(0);
    await expect(admin.locator(".uss-event-rail h3").first()).toHaveText(status);
  }
  await admin.goto(editorUrl);
  await expect(admin.locator(".uss-event-rail h3").first()).toHaveText("Registration open");
  const [event] = await sql(request, "SELECT id,checkin_enabled::text enabled,capacity::text capacity FROM uss.events WHERE slug=$1", [slug]);
  expect(event).toMatchObject({ enabled: "true", capacity: "2" });

  // 2. A member without a privacy acknowledgment is held at onboarding and records it there.
  const runner = await as(browser, "consent");
  await runner.goto("/dashboard/member-card");
  await expect(runner).toHaveURL(/\/dashboard\/onboarding/);
  await expect(runner.getByRole("heading", { name: "1 of 3 · Privacy acknowledgment" })).toBeVisible();
  await runner.getByRole("button", { name: "Acknowledge and continue" }).click();
  await expect(runner.getByText("Tick the box to acknowledge the Privacy Policy before continuing.")).toBeVisible();
  await runner.getByLabel(/I acknowledge the/).check();
  await runner.getByRole("button", { name: "Acknowledge and continue" }).click();
  await expect(runner).toHaveURL(/\/dashboard\/member-card/);
  const [consent] = await sql(request, "SELECT (p.privacy_consent_at IS NOT NULL)::text ok,(SELECT count(*) FROM uss.audit_logs l WHERE l.entity_id=a.id AND l.action='member.privacy_consent.accepted')::text audits FROM uss.accounts a JOIN uss.member_profiles p ON p.account_id=a.id WHERE a.email='consent@e2e.example.test'");
  expect(consent).toEqual({ ok: "true", audits: "1" });

  // 3. RSVPs: two confirmed fill capacity 2, the third is waitlisted.
  await expect((await rsvp(runner)).getByText("Confirmed").first()).toBeVisible();
  const member = await as(browser, "member");
  await expect((await rsvp(member)).getByText("Confirmed").first()).toBeVisible();
  const waitlister = await as(browser, "waitlister");
  const waitPanel = await rsvp(waitlister);
  await expect(waitPanel.getByText("Waitlisted").first()).toBeVisible();
  await expect(waitPanel.getByText("You're on the waitlist. A place is not confirmed.")).toBeVisible();
  await expect(waitPanel.getByRole("link", { name: "Show Member Card" })).toHaveCount(0);
  // The waitlist state stays explicit after a reload, with no Join button.
  await waitlister.reload();
  const reloaded = waitlister.getByRole("region", { name: "Event registration" });
  await expect(reloaded.getByText("You're on the waitlist. A place is not confirmed.")).toBeVisible();
  await expect(reloaded.getByRole("button", { name: "Join this run" })).toHaveCount(0);

  // 4. The confirmed runner's registration points to the permanent Member Card; no per-event code is shown.
  const [registration] = await sql(request, "SELECT r.id, a.member_number::text AS n FROM uss.event_registrations r JOIN uss.accounts a ON a.id=r.account_id WHERE r.event_id=$1 AND a.email='consent@e2e.example.test'", [event.id]);
  await runner.goto(`/dashboard/registrations/${registration.id}?eventId=${event.id}`);
  await expect(runner.getByRole("heading", { name: "Show your Member Card at check-in." })).toBeVisible();
  await expect(runner.getByRole("link", { name: "Open Member Card" })).toHaveAttribute("href", "/dashboard/member-card");
  expect(await runner.content()).not.toContain("USS-EVENT:");

  // 5. A failed reply requires a status read before staff can choose to retry.
  await admin.goto(`/admin?module=check-in&event=${event.id}`);
  const manual = admin.getByLabel("Member ID or barcode");
  await manual.fill("USS-" + registration.n.padStart(6, "0"));
  let dropNextAction = true;
  await admin.route(url => url.pathname === "/admin" && url.searchParams.get("module") === "check-in", async route => {
    if (!dropNextAction || route.request().method() !== "POST") return route.continue();
    dropNextAction = false;
    await route.fulfill({ status: 503, contentType: "text/plain", body: "Synthetic response failure before check-in" });
  });
  await admin.getByRole("button", { name: "Check in" }).click();
  const status = admin.getByRole("button", { name: "Check status" });
  await expect(status).toBeVisible();
  await expect(admin.getByRole("button", { name: "Retry check-in" })).toBeHidden();
  await expect(admin.getByRole("button", { name: "Scan next" })).toBeHidden();
  await status.click();
  await expect(admin.getByRole("heading", { name: "Not checked in", exact: true })).toBeVisible();
  const [beforeRetry] = await sql(request, "SELECT count(*)::text n FROM uss.check_ins WHERE event_id=$1", [event.id]);
  expect(beforeRetry.n).toBe("0");
  await admin.screenshot({ path: testInfo.outputPath("reconciled-before-explicit-retry.png") });
  await admin.getByRole("button", { name: "Retry check-in" }).click();
  await expect(admin.getByText("Checked in", { exact: true }).first()).toBeVisible();
  await expect(admin.getByRole("heading", { name: "Citra Consent" })).toBeVisible();
  await expect(admin.getByRole("img", { name: /No photo available|Runner photo on file/ }).first()).toBeVisible();
  await admin.screenshot({ path: testInfo.outputPath("confirmed-after-explicit-retry.png") });
  // 6. The legacy Event Pass of the same registration is a duplicate.
  await admin.getByRole("button", { name: "Scan next" }).click();
  await expect(manual).toBeEnabled();
  const [pass] = await sql(request, "SELECT id FROM uss.event_passes WHERE registration_id=$1 AND revoked_at IS NULL", [registration.id]);
  const passValue = "USS-EVENT:1:" + createHmac("sha256", Buffer.from(EVENT_PASS_TEST_KEY, "hex"))
    .update(`uss:event-pass:v1|${pass.id}|${event.id}|${registration.id}`).digest("base64url");
  await manual.fill(passValue);
  await admin.getByRole("button", { name: "Check in" }).click();
  await expect(admin.getByText("Already checked in").first()).toBeVisible();
  // 7. Attendance: exactly one check-in for the event, visible in the runner's history.
  const [attendance] = await sql(request, "SELECT count(*)::text n FROM uss.check_ins WHERE event_id=$1", [event.id]);
  expect(attendance.n).toBe("1");
  await runner.goto("/dashboard/events#attendance");
  await expect(runner.locator("#attendance").getByText(title)).toBeVisible();

  // 8. A confirmed runner cancels: the seat is freed. The waitlist is not auto-promoted (current rules), so the
  //    waitlisted runner stays waitlisted and the freed seat goes to the next registrant.
  await member.goto("/dashboard/events");
  const row = member.locator("li", { hasText: title }).first();
  await row.getByRole("button", { name: "Request cancellation" }).click();
  await member.getByRole("dialog").getByRole("button", { name: "Request cancellation" }).click();
  await expect(member.getByRole("dialog")).toHaveCount(0);
  const states = async () => Object.fromEntries((await sql(request, "SELECT a.email,r.status FROM uss.event_registrations r JOIN uss.accounts a ON a.id=r.account_id WHERE r.event_id=$1", [event.id])).map(r => [r.email, r.status]));
  await expect.poll(states).toEqual({
    "consent@e2e.example.test": "confirmed", "member@e2e.example.test": "cancelled", "waitlister@e2e.example.test": "waitlisted",
  });
  const late = await as(browser, "super_admin");
  await expect((await rsvp(late)).getByText("Confirmed").first()).toBeVisible();
  for (const page of [admin, runner, member, waitlister, late]) await page.context().close();
});
