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
