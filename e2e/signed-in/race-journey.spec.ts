// Race Journey (R1A) and Race Hub (R1B) on the signed-in harness. Synthetic personas and fictional races only
// (example.test links). The suite starts with both switches OFF (production default), turns them ON inside the
// throwaway PGlite database through the audited super-admin function, and switches them OFF again at the end.
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { signIn, type Persona } from "./session";
import { seedRaces } from "../harness/race-seed.mjs";

const SQL = "http://127.0.0.1:3141/sql";
type Row = Record<string, unknown>;

async function sql(request: APIRequestContext, query: string, params: unknown[] = []): Promise<Row[]> {
  const r = await request.post(SQL, { data: { query, params } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const body = (await r.json()) as { fields: { name: string; dataTypeID: number }[]; rows: unknown[][] };
  // json (114) and jsonb (3802) arrive as text over the harness protocol.
  const cell = (v: unknown, type: number) => ((type === 114 || type === 3802) && typeof v === "string" ? JSON.parse(v) : v);
  return body.rows.map((row) => Object.fromEntries(body.fields.map((f, i) => [f.name, cell(row[i], f.dataTypeID)])));
}
const idOf = async (request: APIRequestContext, provider: string) =>
  String((await sql(request, "SELECT id FROM uss.accounts WHERE auth_provider_user_id=$1", [provider]))[0].id);
const json = <T,>(v: unknown) => (typeof v === "string" ? JSON.parse(v) : v) as T;
const switches = async (request: APIRequestContext) =>
  json<Record<string, { enabled: boolean; version: number }>>((await sql(request, "SELECT uss.race_feature_state() AS s"))[0].s);

async function setSwitches(request: APIRequestContext, enable: boolean) {
  const actor = await idOf(request, "e2e-provider-super");
  const state = await switches(request);
  for (const f of ["race_journey", "race_hub"]) {
    if (state[f].enabled === enable) continue;
    const [r] = await sql(request, "SELECT uss.set_race_feature($1,$2,$3,$4,'Synthetic e2e race suite') AS r", [actor, f, enable, state[f].version]);
    expect(json<{ code: string }>(r.r).code).toBe("OK");
  }
}
// Streamed dynamic pages render notFound() after the status and title are sent, so assert the visible 404 page.
async function expectNotFound(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByText("404 / OFF ROUTE")).toBeVisible();
  await expect(page.getByText("MY USS / MY RACES")).toHaveCount(0);
}
async function open(browser: Browser, persona: Persona) {
  const context = await browser.newContext();
  await signIn(context, persona);
  return { context, page: await context.newPage() };
}

const day = (offset: number) => new Date(Date.now() + 7 * 3600e3 + offset * 864e5).toISOString().slice(0, 10);
const PROPOSAL = "E2E Usulan Contoh Run";
const IMPORT = [
  "Race,Start date,End date,City,Discipline,Distances,Status,Official link,Found in",
  `E2E Pesisir Contoh Run,${day(90)},,Makassar,Road,"5K, 10K",Open,https://e2e-pesisir-contoh.example.test/,Sheet`,
  `E2E Tanpa Tautan Contoh,${day(95)},,Depok,Road,10K,Open,,Sheet`,
].join("\n");

test.describe.configure({ mode: "serial", timeout: 240_000 });

test.describe("race journey and race hub", () => {
  test.afterAll(async ({ request }) => {
    // Leave the shared harness in the production default even if a step failed.
    await setSwitches(request, false).catch(() => {});
  });

  test("switches OFF: members get a plain 404 and no navigation link; admins cannot open Race Hub", async ({ browser, request }) => {
    const state = await switches(request);
    expect(state.race_journey.enabled).toBe(false);
    expect(state.race_hub.enabled).toBe(false);
    const m = await open(browser, "member");
    await expectNotFound(m.page, "/dashboard/races");
    await expectNotFound(m.page, "/dashboard/races/new");
    await m.page.goto("/dashboard");
    await expect(m.page.getByRole("link", { name: "My Races" })).toHaveCount(0);
    await m.context.close();
    const a = await open(browser, "admin");
    // Admins: race permissions are hidden while race_hub is OFF, so the module answers "access restricted".
    await a.page.goto("/admin?module=races");
    await expect(a.page.getByRole("heading", { name: "ACCESS RESTRICTED." })).toBeVisible();
    await expect(a.page.getByRole("heading", { name: "Which races are our members running?" })).toHaveCount(0);
    await expect(a.page.getByRole("link", { name: "Race Hub" })).toHaveCount(0);
    await a.context.close();
  });

  test("switches ON (audited): member sees My Races and the catalog", async ({ browser, request }) => {
    const ids = { super_admin: await idOf(request, "e2e-provider-super"), member: await idOf(request, "e2e-provider-member") };
    await seedRaces((q: string, p?: unknown[]) => sql(request, q, p), ids);
    const audit = await sql(request, "SELECT count(*)::int AS n FROM uss.audit_logs WHERE action='race.feature_changed'");
    expect(Number(audit[0].n)).toBeGreaterThanOrEqual(2);
    const m = await open(browser, "member");
    await m.page.goto("/dashboard");
    await expect(m.page.getByRole("link", { name: "My Races" }).first()).toBeVisible();
    await m.page.goto("/dashboard/races");
    await expect(m.page.getByText("MY USS / MY RACES")).toBeVisible();
    await expect(m.page.getByRole("heading", { name: "YOUR NEXT FINISH LINE." })).toBeVisible();
    await expect(m.page.getByRole("heading", { name: "Kota Contoh Marathon" })).toBeVisible();
    await m.page.goto("/dashboard/races/new");
    await expect(m.page.getByRole("heading", { name: "Popular with USS runners" })).toBeVisible();
    await m.context.close();
  });

  test("Add to Calendar: Google draft link and .ics hold public race fields only; past races are not offered", async ({ browser, request }) => {
    const member = await idOf(request, "e2e-provider-member");
    const [next] = await sql(request, `SELECT e.local_start_date::text AS start, (e.local_start_date + 1)::text AS end_excl FROM uss.race_editions e
      JOIN uss.race_series s ON s.id=e.series_id WHERE s.canonical_name='Kota Contoh Marathon'`);
    const [past] = await sql(request, `SELECT en.id FROM uss.race_entries en JOIN uss.race_editions e ON e.id=en.edition_id
      JOIN uss.race_series s ON s.id=e.series_id WHERE en.account_id=$1 AND s.canonical_name='Pantai Contoh 21K'`, [member]);
    const compact = (d: unknown) => String(d).replaceAll("-", "");
    const m = await open(browser, "member");
    // Never reach the real Google endpoint from the suite.
    await m.context.route("https://calendar.google.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>" }));
    await m.page.goto("/dashboard/races");
    const cta = m.page.getByRole("button", { name: "Add to Calendar" });
    await cta.click();
    const dialog = m.page.getByRole("dialog", { name: "Add to Calendar" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Keep your next finish line on your calendar.")).toBeVisible();
    await expect(dialog.getByText(/All day/)).toBeVisible();

    const google = new URL(String(await dialog.getByRole("link", { name: "Open Google Calendar" }).getAttribute("href")));
    expect(google.origin + google.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(Object.fromEntries(google.searchParams)).toEqual({
      action: "TEMPLATE",
      text: "Kota Contoh Marathon Half Marathon",
      dates: `${compact(next.start)}/${compact(next.end_excl)}`,
      location: "Jakarta",
      details: "Check official race details before race day.\nhttps://kota-contoh-marathon.example.test/",
    });
    const popup = m.page.waitForEvent("popup");
    await dialog.getByRole("link", { name: "Open Google Calendar" }).click();
    await (await popup).close();
    await expect(dialog.getByRole("status")).toContainText("Calendar opened");

    await dialog.getByLabel("Reminder (.ics)").selectOption("P7D");
    const download = m.page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Apple Calendar (.ics)" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`kota-contoh-marathon-half-marathon-${next.start}.ics`);
    const chunks: Buffer[] = [];
    for await (const c of (await file.createReadStream())!) chunks.push(c as Buffer);
    const ics = Buffer.concat(chunks).toString("utf8");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    expect(ics).toContain(`DTSTART;VALUE=DATE:${compact(next.start)}\r\nDTEND;VALUE=DATE:${compact(next.end_excl)}\r\n`);
    expect(ics).toContain("SUMMARY:Kota Contoh Marathon Half Marathon\r\nLOCATION:Jakarta\r\n");
    expect(ics).toContain("TRIGGER:-P7D");
    expect(ics).toMatch(/\r\nUID:[0-9a-f]{32}@ussrunning\.com\r\n/);
    expect(ics).toMatch(/\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/);
    // Data minimization: no identity, target, unreviewed link or internal id.
    for (const secret of ["rani", "Rani", "instagram", "2:05", "7500", member]) expect(ics + google.href).not.toContain(secret);
    await expect(dialog.getByRole("status")).toContainText("Calendar file downloaded");
    await expect(m.page.getByText(/\bSaved\b/)).toHaveCount(0);

    await m.page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(cta).toBeFocused();

    // Past entry: explained, never offered.
    await m.page.goto(`/dashboard/races/${past.id}`);
    await expect(m.page.getByText("This race date has passed. Calendar export is for upcoming races.")).toBeVisible();
    await expect(m.page.getByRole("button", { name: "Add to Calendar" })).toHaveCount(0);
    await m.context.close();
  });

  test("member adds a catalog race (Instagram step first), edits it and withdraws", async ({ browser, request }) => {
    const journey = await idOf(request, "e2e-provider-journey");
    await sql(request, "DELETE FROM uss.member_race_preferences WHERE account_id=$1", [journey]);
    await sql(request, "UPDATE uss.member_profiles SET instagram_handle=NULL WHERE account_id=$1", [journey]);
    const { context, page } = await open(browser, "journey");
    await page.goto("/dashboard/races/new");
    await page.getByRole("link", { name: "Lari Malam Contoh" }).first().click();
    await expect(page.getByRole("heading", { name: "First, your Instagram" })).toBeVisible();
    await page.getByRole("button", { name: "I don't have an Instagram account" }).click();
    await expect(page.getByRole("heading", { name: "First, your Instagram" })).toHaveCount(0);
    await page.goto("/dashboard/races/new");
    await page.getByRole("link", { name: "Lari Malam Contoh" }).first().click();
    await page.getByRole("radio", { name: "5K · Road" }).check();
    await page.getByRole("button", { name: "Add to My Races" }).click();
    await page.waitForURL(/saved=added/);
    await expect(page.getByText("Added to My Races.")).toBeVisible();

    await page.getByRole("radio", { name: "I've registered" }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(/saved=updated/);
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

    await page.getByText("Withdraw from this race").click();
    await page.getByRole("checkbox", { name: "I'm no longer running this race" }).check();
    await page.getByRole("button", { name: "Withdraw from race" }).click();
    await page.waitForURL(/saved=withdrawn/);
    await expect(page.getByText("You've withdrawn from that race.")).toBeVisible();
    await context.close();
  });

  test("member proposes a race that is not in the catalog", async ({ browser }) => {
    const { context, page } = await open(browser, "journey");
    await page.goto("/dashboard/races/new?mode=propose");
    await page.getByLabel("Race name").fill(PROPOSAL);
    await page.getByLabel("Race date").fill(day(60));
    await page.getByLabel("City").fill("Malang");
    await page.getByLabel("Category").fill("10K");
    await page.getByLabel("Distance (km)").fill("10");
    await page.getByLabel("Official website").fill("https://e2e-usulan-contoh.example.test/");
    await page.getByRole("button", { name: "Send for review" }).click();
    await page.waitForURL(/saved=proposed/);
    await expect(page.getByRole("heading", { name: "Waiting for review" })).toBeVisible();
    await expect(page.getByText(PROPOSAL)).toBeVisible();
    await context.close();
  });

  test("admin sees Race Hub, imports drafts, publishes only with an official link, accepts the proposal", async ({ browser }) => {
    const { context, page } = await open(browser, "admin");
    await page.goto("/admin?module=races");
    await expect(page.getByRole("heading", { name: "Which races are our members running?" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Race Hub" }).first()).toBeVisible();

    await page.goto("/admin?module=races&view=import");
    await page.locator("#import-text").fill(IMPORT);
    await page.getByRole("button", { name: "Preview import" }).click();
    await expect(page.getByRole("heading", { name: /Preview/ })).toBeVisible();
    await page.getByRole("button", { name: /^Import \d+ as drafts$/ }).click();
    await expect(page.getByRole("heading", { name: "Imported as drafts" })).toBeVisible();

    await page.goto("/admin?module=races&view=catalog");
    const linkless = page.getByRole("row", { name: /E2E Tanpa Tautan Contoh/ });
    await expect(linkless.getByText("Needs official link")).toBeVisible();
    await page.getByRole("row", { name: /E2E Pesisir Contoh Run/ }).getByRole("button", { name: "Publish" }).click();
    await page.waitForURL(/saved=published/);

    const proposals = page.locator("section[aria-labelledby='proposals-title']");
    await proposals.getByRole("row", { name: new RegExp(PROPOSAL) }).getByRole("button", { name: "Accept into catalog" }).click();
    await page.waitForURL(/saved=accepted/);
    await context.close();
  });

  test("published and accepted races reach members", async ({ browser }) => {
    const j = await open(browser, "journey");
    await j.page.goto("/dashboard/races");
    await expect(j.page.getByText(PROPOSAL).first()).toBeVisible();
    await expect(j.page.getByRole("heading", { name: "Waiting for review" })).toHaveCount(0);
    await j.context.close();
    const m = await open(browser, "member");
    await m.page.goto(`/dashboard/races/new?q=${encodeURIComponent("E2E Pesisir")}`);
    await expect(m.page.getByRole("link", { name: "E2E Pesisir Contoh Run" }).first()).toBeVisible();
    await m.page.goto(`/dashboard/races/new?q=${encodeURIComponent("E2E Tanpa")}`);
    await expect(m.page.getByRole("link", { name: "E2E Tanpa Tautan Contoh" })).toHaveCount(0);
    await m.context.close();
  });

  test("switches OFF again (rollback path): screens are hidden", async ({ browser, request }) => {
    await setSwitches(request, false);
    const state = await switches(request);
    expect(state.race_journey.enabled).toBe(false);
    expect(state.race_hub.enabled).toBe(false);
    const m = await open(browser, "member");
    await expectNotFound(m.page, "/dashboard/races");
    await m.context.close();
  });
});
