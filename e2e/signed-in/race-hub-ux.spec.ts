import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { signIn } from "./session";

// The existing harness starts with both race switches OFF. The synthetic super admin uses its existing preview permission.
const hub = "/admin?module=races";
const catalog = hub + "&view=race-catalog";
const evidence = "test-results/race-hub-ux/after";
let month: string;

async function seed(request: APIRequestContext) {
  // A retry or a new worker reruns beforeAll: seed once per harness database.
  const existing = await request.post("http://127.0.0.1:3141/sql", { data: {
    query: "SELECT to_char(date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'),'YYYY-MM'), EXISTS(SELECT 1 FROM uss.race_series WHERE normalized_name='fixture road a')" } });
  expect(existing.ok()).toBeTruthy();
  const [[current, seeded]] = (await existing.json()).rows as [string, boolean | string][];
  if (seeded === true || seeded === "t") { month = String(current); return; }
  const response = await request.post("http://127.0.0.1:3141/sql", {
    data: {
      query: `WITH day AS (SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')::date m),
      series AS (
        INSERT INTO uss.race_series(canonical_name,normalized_name) VALUES
          ('Fixture Road A','fixture road a'),('Fixture Trail B','fixture trail b'),
          ('Fixture Catalog Only','fixture catalog only'),('Fixture Private Draft','fixture private draft')
        RETURNING id,canonical_name
      ), editions AS (
        INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,city,status)
        SELECT s.id,'Test edition',CASE s.canonical_name WHEN 'Fixture Road A' THEN m+5 WHEN 'Fixture Trail B' THEN m+12 WHEN 'Fixture Catalog Only' THEN m+70 ELSE NULL END,
          CASE WHEN s.canonical_name='Fixture Catalog Only' THEN 'Bandung' ELSE 'Jakarta' END,
          CASE WHEN s.canonical_name='Fixture Private Draft' THEN 'draft' ELSE 'published' END
        FROM series s CROSS JOIN day RETURNING id,series_id
      ), categories AS (
        INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m)
        SELECT e.id, CASE WHEN s.canonical_name IN ('Fixture Trail B','Fixture Catalog Only') THEN '17K Fajar' ELSE '10K' END,
          CASE WHEN s.canonical_name IN ('Fixture Trail B','Fixture Catalog Only') THEN 'trail' ELSE 'road' END,
          CASE WHEN s.canonical_name IN ('Fixture Trail B','Fixture Catalog Only') THEN 17000 ELSE 10000 END
        FROM editions e JOIN series s ON s.id=e.series_id
        UNION ALL SELECT e.id,'17K Senja','trail',17000 FROM editions e JOIN series s ON s.id=e.series_id
          WHERE s.canonical_name='Fixture Catalog Only'
        RETURNING id,edition_id,category_label
      ), runners AS (
        INSERT INTO uss.accounts(auth_provider_user_id,email,display_name,status,email_verified_at)
        SELECT 'race-hub-ux-'||n,'race-hub-ux-'||n||'@example.test','Fixture Runner '||n,'active',now()
        FROM generate_series(1,4) n RETURNING id,auth_provider_user_id
      ), entry_rows AS (
        INSERT INTO uss.race_entries(account_id,edition_id,category_id,state,target_kind,withdrawn_at)
        SELECT r.id,e.id,c.id,x.state,'finish_only',CASE WHEN x.state='withdrawn' THEN now() END
        FROM (VALUES ('Fixture Road A',1,'registered'),('Fixture Road A',2,'registered'),('Fixture Road A',3,'planning'),
          ('Fixture Trail B',1,'registered'),('Fixture Trail B',4,'withdrawn')) x(name,n,state)
        JOIN series s ON s.canonical_name=x.name JOIN editions e ON e.series_id=s.id JOIN categories c ON c.edition_id=e.id
        JOIN runners r ON r.auth_provider_user_id='race-hub-ux-'||x.n RETURNING id
      )
      SELECT to_char(m,'YYYY-MM') FROM day`,
    },
  });
  expect(response.ok(), "loopback-only synthetic race fixture").toBeTruthy();
  month = (await response.json()).rows[0][0];
}

// This additional fixture must stay out of the standard shared-fixture run.
test.skip(process.env.USS_E2E_RACE_HUB_UX !== "1", "Use the focused synthetic Race Hub run");
test.beforeAll(async ({ request }) => seed(request));

function summary(page: Page) {
  return page.locator(".uss-hub-result");
}

test("UX-01 and UX-03: activity applies URL filters, keeps them on reload and counts distinct runners", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.goto(hub);
  const discipline = page.getByLabel("Discipline");
  await expect(summary(page)).toHaveText(/All disciplines · All active · 2 race editions/);
  const totals = page.locator("dl[aria-label='Member activity totals'] dd");
  await expect(totals).toHaveText(["2", "3", "4", "3"]);
  await discipline.selectOption("road");
  await expect(page).toHaveURL(/discipline=road/);
  await expect(totals).toHaveText(["1", "3", "3", "2"]);
  await discipline.selectOption("trail");
  await expect(totals).toHaveText(["1", "1", "1", "1"]);
  await page.reload();
  await expect(discipline).toHaveValue("trail");
  await expect(totals).toHaveText(["1", "1", "1", "1"]);
  await discipline.selectOption("");
  await expect(totals).toHaveText(["2", "3", "4", "3"]);
  await page.goBack();
  await expect(discipline).toHaveValue("trail");
  await page.getByRole("link", { name: "Previous month" }).click();
  await expect(page.getByText(/No member race activity for this month/)).toBeVisible();
  expect(new URL(page.url()).searchParams.get("month")).not.toBe(month);
  expect(new URL(page.url()).searchParams.get("discipline")).toBe("trail");
  await page.getByRole("link", { name: "Next month" }).click();
  await expect(totals).toHaveText(["1", "1", "1", "1"]);
  await page.getByRole("combobox", { name: /^Status/ }).selectOption("planning");
  await expect(page.getByText("No matching races. Try changing or resetting your filters.")).toBeVisible();
  await page.getByRole("link", { name: "Member activity" }).click();
  await expect(summary(page)).toHaveText(/All disciplines · All active · 2 race editions/);
  await page.getByRole("combobox", { name: /^Month/ }).selectOption(month.endsWith("-01") ? "02" : "01");
  await page.getByRole("link", { name: "This month", exact: true }).click();
  await expect(totals).toHaveText(["2", "3", "4", "3"]);
  await page.getByRole("group", { name: "Member activity filters" }).getByRole("link", { name: "Reset filters" }).click();
  await expect(page).toHaveURL(new RegExp("/admin\\?module=races$"));
  await expect(page.getByText("Fixture Catalog Only")).toHaveCount(0);
  await expect(page.getByText(/Fixture Runner/)).toHaveCount(0);
});

test("UX-02 and UX-05: catalog lists editions independently and direct access requires permission", async ({ browser, context, page }) => {
  await signIn(context, "super_admin");
  await page.goto(catalog);
  await expect(summary(page)).toHaveText("3 race editions");
  const row = page.locator(".uss-hub-catalog-row").filter({ hasText: "Fixture Catalog Only" });
  // UX-02: published and dated, but no member entries, so it is in the catalog and never in Member activity.
  await expect(row).not.toContainText("Date to confirm");
  await expect(row).toContainText("17K Fajar");
  await expect(row).toContainText("17K Senja");
  await expect(row).toContainText("No active members");
  // Less noise: Published is the default filter, so no badge; the year is not repeated before the date.
  await expect(row.locator(".uss-race-tag")).toHaveCount(0);
  await expect(row.locator(".uss-race-meta")).toHaveText(/^\d{1,2} \w+ \d{4} · Bandung$/);
  await expect(page.getByText("Fixture Private Draft")).toHaveCount(0);
  await row.getByRole("link", { name: /View details/ }).click();
  await expect(page.getByRole("heading", { name: "Fixture Catalog Only" })).toBeVisible();
  const details = page.url();
  await expect(page.getByText(/Fixture Runner/)).toHaveCount(0);
  await page.getByRole("link", { name: "Back to race catalog" }).click();
  // Owner decision: dropdowns apply on change (no Search button); the filter is kept in the URL.
  await expect(page.getByRole("button", { name: "Search catalog" })).toHaveCount(0);
  await page.getByLabel("Publication status").selectOption("draft");
  await expect(page).toHaveURL(/publication=draft/);
  await expect(summary(page)).toHaveText("1 race edition");
  await expect(page.locator(".uss-hub-catalog-row").filter({ hasText: "Fixture Private Draft" })).toContainText("Date to confirm");
  await page.reload();
  await expect(page.getByLabel("Publication status")).toHaveValue("draft");
  await page.goBack();
  await expect(page.getByLabel("Publication status")).toHaveValue("published");
  // The search box applies after a short typing pause.
  await page.getByLabel("Race name or city").pressSequentially("Bandung", { delay: 30 });
  await expect(page).toHaveURL(/q=Bandung/);
  await expect(summary(page)).toHaveText("1 race edition");

  const member = await browser.newContext();
  try {
    await signIn(member, "member");
    const denied = await member.newPage();
    for (const target of [catalog, details]) {
      await denied.goto(target);
      await expect(denied.getByRole("heading", { name: "ACCESS RESTRICTED." })).toBeVisible();
      await expect(denied.getByText("Fixture Catalog Only")).toHaveCount(0);
    }
  } finally {
    await member.close();
  }
});

test("UX-04: a successful catalog search with no matches offers reset", async ({ page, context }) => {
  await signIn(context, "super_admin");
  await page.goto(catalog);
  await page.getByLabel("Race name or city").fill("No fixture matches this.");
  await page.getByLabel("Race name or city").press("Enter");
  await expect(summary(page)).toHaveText("0 race editions");
  const results = page.getByRole("region", { name: "Race catalog results" });
  await expect(results).toContainText("No matching races. Try changing or resetting your filters.");
  await expect(page.getByText("Race data is temporarily unavailable. Try again.")).toHaveCount(0);
  await results.getByRole("link", { name: "Reset filters" }).click();
  await expect(summary(page)).toHaveText("3 race editions");
});

test("UX-06: responsive widths, focus and before/after comparison evidence", async ({ page, context }) => {
  await signIn(context, "super_admin");
  await mkdir(evidence, { recursive: true });
  const uncaught: string[] = [];
  page.on("pageerror", (error) => uncaught.push(error.message));
  for (const width of [320, 390, 768, 1440, 1920]) {
    const height = width < 768 ? 844 : 900;
    await page.setViewportSize({ width, height });
    for (const [name, url] of [["member-activity", hub], ["race-catalog", catalog]]) {
      await page.goto(url);
      const workspace = page.locator(".uss-hub");
      await expect(workspace).toBeVisible();
      const overflows = await workspace.evaluate((element) => ({
        page: document.documentElement.scrollWidth > window.innerWidth + 1,
        workspace: element.scrollWidth > element.clientWidth + 1,
      }));
      expect(overflows, `${name} at ${width}px`).toEqual({ page: false, workspace: false });
      const tab = page.getByRole("navigation", { name: "Race Hub views" }).getByRole("link").first();
      await tab.focus();
      await page.keyboard.press("Tab");
      expect(await page.locator(":focus").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
      if (name === "member-activity") {
        const rect = await page.getByRole("link", { name: "Previous month" }).boundingBox();
        expect(rect?.width).toBeGreaterThanOrEqual(44);
        expect(rect?.height).toBeGreaterThanOrEqual(44);
      }
      if (name === "race-catalog" && width >= 1440) {
        // Owner polish (17 Dec): compact rows (~8-10 editions at 1440x900) and every filter control on one baseline.
        const rows = await page.locator(".uss-hub-catalog-row").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
        expect(Math.max(...rows), "catalog row height").toBeLessThanOrEqual(84);
        const bottoms = await page.locator(".uss-hub-catalog-filters .uss-control").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().bottom)));
        expect(new Set(bottoms).size, `filter controls share a baseline: ${bottoms}`).toBe(1);
        const heights = await page.locator(".uss-hub-catalog-filters .uss-control").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
        expect(new Set(heights).size, `filter controls share a height: ${heights}`).toBe(1);
      }
      if (width === 390 || width === 1440) {
        await page.locator(":focus").blur();
        // Evidence only: hide the Next.js dev-mode indicator (not part of the app).
        await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
        await page.screenshot({ path: `${evidence}/${name}-full-${width}x${height}.png`, fullPage: true, caret: "initial" });
        await workspace.evaluate((element) => element.scrollIntoView({ block: "start" }));
        await page.screenshot({ path: `${evidence}/${name}-${width}x${height}.png`, caret: "initial" });
      }
    }
  }
  expect(uncaught).toEqual([]);
});
