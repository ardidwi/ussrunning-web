import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";
import { renderBrandedQr } from "../../features/qr/render";
import { createHash } from "node:crypto";
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { seedRaces } from "../harness/race-seed.mjs";
import { signIn, type Persona } from "./session";

const origin = "http://localhost:3140";
const evidence = resolve(process.env.USS_HER_EVIDENCE_DIR ?? "test-results/her-evidence");
const themes = ["classic", "her"] as const;
type Theme = (typeof themes)[number];

async function sql(request: APIRequestContext, query: string, params: unknown[] = []) {
  const response = await request.post("http://127.0.0.1:3141/sql", { data: { query, params } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { fields, rows } = (await response.json()) as { fields: { name: string; dataTypeID: number }[]; rows: unknown[][] };
  return rows.map((row) => Object.fromEntries(fields.map(({ name, dataTypeID }, index) => [
    name, [114, 3802].includes(dataTypeID) && typeof row[index] === "string" ? JSON.parse(row[index]) : row[index],
  ])));
}

async function accountId(request: APIRequestContext, provider: string): Promise<string> {
  const [row] = await sql(request, "SELECT id FROM uss.accounts WHERE auth_provider_user_id=$1", [provider]);
  expect(row.id).toBeTruthy();
  return String(row.id);
}

async function release(request: APIRequestContext, actor: string, enabled: boolean) {
  const [row] = await sql(request, "SELECT uss.appearance_feature_state() AS state");
  const current = row.state.uss_her;
  if (current.enabled === enabled) return;
  const [updated] = await sql(request, "SELECT uss.set_appearance_feature($1,'uss_her',$2,$3,'Synthetic HER evidence') AS result",
    [actor, enabled, current.version]);
  expect(updated.result.code).toBe("OK");
}

async function open(browser: Browser, persona: Persona | null, width: number, height: number) {
  const context = await browser.newContext({
    baseURL: origin, viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 500, hasTouch: width < 500, reducedMotion: "reduce",
  });
  // The synthetic run cannot reach real providers, races, media or any public endpoint.
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || url.protocol === "data:" ? route.continue() : route.abort();
  });
  if (persona) await signIn(context, persona);
  return { context, page: await context.newPage() };
}

function shell(page: Page) {
  return page.locator(".uss-member-shell");
}

async function memberPage(page: Page, path: string, theme: Theme) {
  const response = await page.goto(path);
  expect(response?.ok()).toBe(true);
  await expect(shell(page)).toHaveAttribute("data-theme", theme);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(new URL(path, origin).pathname);
  await expect(page.locator(".uss-member-shell")).toHaveCSS("background-color",
    theme === "her" ? "rgb(255, 245, 248)" : "rgb(7, 7, 7)");
}

async function screenshot(page: Page, name: string) {
  // Evidence shows settled pages: no route-level loading skeleton, no pending requests.
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".uss-page-loading")).toHaveCount(0, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  await page.screenshot({
    path: resolve(evidence, name + ".png"), fullPage: true, animations: "disabled",
    style: "nextjs-portal { visibility: hidden; }",
  });
}

async function qrPixels(page: Page, name: string) {
  const qr = page.locator(".uss-card-code-frame");
  await expect(qr.getByRole("img", { name: /Permanent USS member barcode/ })).toBeVisible();
  await qr.locator(".uss-qr-symbol").evaluate((img: HTMLImageElement) => img.decode());
  await qr.locator(".uss-qr-logo img").evaluate((img: HTMLImageElement) => img.decode());
  // Capture on the painted pixel grid: a taller HER headline can put the frame on a half-pixel page offset, and the
  // element screenshot would then start one row earlier or later. The comparison below stays exact, pixel for pixel.
  await qr.scrollIntoViewIfNeeded();
  const box = (await qr.boundingBox())!;
  const clip = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  const image = await page.screenshot({ path: resolve(evidence, name + ".png"), animations: "disabled", clip });
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, hash: createHash("sha256").update(data).digest("hex") };
}

test.describe("USS HER member route evidence", () => {
  test.skip(process.env.USS_E2E_HER !== "1", "Explicitly opt in to the isolated HER evidence run");
  test.describe.configure({ mode: "serial", timeout: 420_000 });

  let root: string, member: string, incomplete: string, registration: string, event: string, entry: string;

  test.beforeAll(async ({ request }) => {
    await mkdir(evidence, { recursive: true });
    [root, member, incomplete] = await Promise.all([
      accountId(request, "e2e-provider-super"), accountId(request, "e2e-provider-member"), accountId(request, "e2e-provider-incomplete"),
    ]);
    await seedRaces((query: string, params?: unknown[]) => sql(request, query, params), { super_admin: root, member });
    const [reg] = await sql(request, `SELECT r.id, r.event_id FROM uss.event_registrations r JOIN uss.events e ON e.id=r.event_id
      WHERE r.account_id=$1 AND r.status='confirmed' AND e.starts_at > now() AND e.checkin_enabled ORDER BY e.starts_at LIMIT 1`, [member]);
    const [race] = await sql(request, "SELECT id FROM uss.race_entries WHERE account_id=$1 AND state='registered' ORDER BY id LIMIT 1", [member]);
    registration = String(reg.id);
    event = String(reg.event_id);
    entry = String(race.id);
  });

  test.afterAll(async ({ request }) => {
    if (root) await release(request, root, false);
  });

  test("release OFF, Super Admin preview, then Automatic, private notice and saving across refresh", async ({ browser, request }) => {
    await sql(request, "UPDATE uss.member_profiles SET gender='female' WHERE account_id=$1", [member]);
    const user = await open(browser, "member", 1440, 900);
    const staff = await open(browser, "super_admin", 1440, 900);
    try {
      await memberPage(user.page, "/dashboard/settings", "classic");
      await expect(user.page.getByRole("group", { name: "Appearance", exact: true })).toHaveCount(0);
      await memberPage(staff.page, "/dashboard/settings", "her");
      await expect(staff.page.getByText("USS HER · Staff preview")).toBeVisible();
      await screenshot(staff.page, "1440-her-off-staff-preview");
      await expect(staff.page.getByRole("group", { name: "Appearance", exact: true })).toHaveCount(0);

      await release(request, root, true);
      await memberPage(user.page, "/dashboard/settings", "her");
      await expect(user.page.getByRole("radio", { name: "Automatic" })).toBeChecked();
      await expect(user.page.getByRole("complementary", { name: "Appearance notice" })).toBeVisible();
      await screenshot(user.page, "1440-her-appearance-notice");
      const html = await (await user.context.request.get(origin + "/dashboard/settings")).text();
      expect(html).not.toMatch(/"gender"|"female"|appearanceReason|automatic because female/i);
      // Cursor effects default on: the server renders the preference; CSS decides whether the device can show it.
      await expect(shell(user.page)).toHaveAttribute("data-cursor", "on");

      await user.page.getByRole("radio", { name: "Automatic" }).focus();
      await user.page.keyboard.press("ArrowDown");
      await expect(user.page.getByRole("radio", { name: "Classic USS" })).toBeChecked();
      await user.page.getByRole("switch", { name: "Flower pointer and click sparkles" }).uncheck();
      await user.page.getByRole("button", { name: "Save appearance" }).click();
      await expect(user.page.getByRole("status").filter({ hasText: "Appearance updated." })).toBeVisible();
      await expect(shell(user.page)).toHaveAttribute("data-theme", "classic");
      const notice = user.page.getByRole("complementary", { name: "Appearance notice" });
      await expect(notice).toBeVisible();
      await screenshot(user.page, "1440-classic-appearance-notice");
      await notice.getByRole("button", { name: "Dismiss" }).press("Enter");
      await expect(notice).toHaveCount(0);
      await expect(user.page.getByRole("main")).toBeFocused();
      await user.page.reload();
      await expect(notice).toHaveCount(0);
      await expect(user.page.getByRole("radio", { name: "Classic USS" })).toBeChecked();
      await expect(user.page.getByRole("switch", { name: "Flower pointer and click sparkles" })).not.toBeChecked();
      const [row] = await sql(request, "SELECT gender, appearance_notice_seen_at IS NOT NULL AS seen FROM uss.member_profiles WHERE account_id=$1", [member]);
      expect(row.gender).toBe("female");
      expect(String(row.seen)).toMatch(/^(t|true)$/);
    } finally {
      await user.context.close();
      await staff.context.close();
    }
  });

  for (const width of [390, 1440]) {
    test(`Classic and HER route evidence at ${width}px, including exact QR pixels`, async ({ browser, request }) => {
      const viewportHeight = width === 390 ? 844 : 900;
      const qrDiffs = new Map<Theme, Awaited<ReturnType<typeof qrPixels>>>();
      for (const theme of themes) {
        await sql(request, `UPDATE uss.member_profiles SET appearance_theme=$2,cursor_effects=true,
          appearance_notice_seen_at=COALESCE(appearance_notice_seen_at, now()) WHERE account_id=ANY($1::uuid[])`,
        [[member, incomplete, root], theme]);
        const runner = await open(browser, "member", width, viewportHeight);
        const newcomer = await open(browser, "incomplete", width, viewportHeight);
        const staff = await open(browser, "super_admin", width, viewportHeight);
        const errors: string[] = [];
        for (const { page } of [runner, newcomer, staff]) page.on("pageerror", (error) => errors.push(error.message));
        try {
          const routes = [
            ["overview", "/dashboard"],
            ["profile", "/dashboard/profile"],
            ["member-card", "/dashboard/member-card"],
            ["events", "/dashboard/events"],
            ["registration", `/dashboard/registrations/${registration}?eventId=${event}`],
            ["races", "/dashboard/races"],
            ["races-new", "/dashboard/races/new"],
            ["races-detail", `/dashboard/races/${entry}`],
            ["settings", "/dashboard/settings"],
          ];
          for (const [name, path] of routes) {
            await memberPage(runner.page, path, theme);
            if (name === "member-card") {
              qrDiffs.set(theme, await qrPixels(runner.page, `${width}-${theme}-qr`));
            }
            if (theme === "her") await expect(shell(runner.page)).toHaveAttribute("data-cursor", "on");
            else await expect(shell(runner.page)).not.toHaveAttribute("data-cursor", "on");
            await screenshot(runner.page, `${width}-${theme}-${name}`);
          }

          await memberPage(newcomer.page, "/dashboard/onboarding", theme);
          await screenshot(newcomer.page, `${width}-${theme}-onboarding`);
          await memberPage(staff.page, "/dashboard/settings", theme);
          await staff.page.goto("/dashboard/check-in");
          await expect(staff.page).toHaveURL(origin + "/admin?module=check-in");
          await expect(staff.page.getByRole("heading", { name: "Event check-in.", exact: true })).toBeVisible();
          await staff.page.goto(`/dashboard/check-in/${event}`);
          await expect(staff.page).toHaveURL(origin + `/admin?module=check-in&event=${event}`);
          await expect(staff.page.getByRole("button", { name: "Start camera" })).toBeVisible();
          await expect(staff.page.locator("[data-theme=her]")).toHaveCount(0);
          await screenshot(staff.page, `${width}-${theme}-check-in-classic`);
          // The scanner evidence must show the camera controls, never the loading screen.
          await expect(staff.page.getByRole("button", { name: "Start camera" })).toBeVisible();

          expect(errors).toEqual([]);
        } finally {
          await runner.context.close();
          await newcomer.context.close();
          await staff.context.close();
        }
      }
      expect(qrDiffs.get("her")).toEqual(qrDiffs.get("classic"));
    });
  }

  test("HER cursor on every MY USS route: states only under data-cursor=on, reduced motion, one reused sparkle", async ({ browser, request }) => {
    await sql(request, `UPDATE uss.member_profiles SET appearance_theme='her', cursor_effects=true,
      appearance_notice_seen_at=COALESCE(appearance_notice_seen_at, now()) WHERE account_id=ANY($1::uuid[])`, [[member, incomplete]]);
    const cursorOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).cursor, undefined, { timeout: 10_000 });
    const desktop = async (persona: Persona) => {
      const opened = await open(browser, persona, 1440, 900);
      await opened.page.emulateMedia({ reducedMotion: "no-preference" });
      return opened;
    };
    const runner = await desktop("member"), newcomer = await desktop("incomplete");
    try {
      const routes: [Page, string][] = [[runner.page, "/dashboard"], [runner.page, "/dashboard/profile"], [runner.page, "/dashboard/member-card"],
        [runner.page, "/dashboard/events"], [runner.page, `/dashboard/registrations/${registration}?eventId=${event}`], [runner.page, "/dashboard/races"],
        [runner.page, "/dashboard/races/new"], [runner.page, `/dashboard/races/${entry}`], [runner.page, "/dashboard/settings"],
        [newcomer.page, "/dashboard/onboarding"]];
      for (const [page, path] of routes) {
        await memberPage(page, path, "her");
        await expect(shell(page), path).toHaveAttribute("data-cursor", "on");
        expect(await cursorOf(page, "#member-content"), `${path} content`).toMatch(/cursor-default\.svg/);
        // Pointer variant on the page's first action, when it has one (the photo-less Member Card has no enabled action).
        const action = page.locator("#member-content :is(a[href], button:not(:disabled))");
        if (await action.count()) expect(await cursorOf(page, "#member-content :is(a[href], button:not(:disabled))"), `${path} action`).toMatch(/cursor-hover\.svg/);
      }
      // Member Card: the card body keeps the HER arrow, the QR area stays native.
      await memberPage(runner.page, "/dashboard/member-card", "her");
      expect(await cursorOf(runner.page, ".uss-card-code-frame")).toBe("auto");

      // Pressed state: lemon variant while the mouse is held on an action (released elsewhere, so nothing navigates).
      await memberPage(runner.page, "/dashboard/races", "her");
      const add = runner.page.getByRole("link", { name: "+ Add a race" });
      const box = (await add.boundingBox())!;
      await runner.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await runner.page.mouse.down();
      expect(await add.evaluate((el) => getComputedStyle(el).cursor)).toMatch(/cursor-pressed\.svg/);
      await runner.page.mouse.move(5, 5);
      await runner.page.mouse.up();

      // One burst per click on the SAME element; nothing left running afterwards; never on the QR.
      const sparkles = runner.page.locator(".uss-her-click-sparkle"), playing = runner.page.locator(".uss-her-click-sparkle.is-playing");
      await expect(sparkles).toHaveCount(1);
      await expect(playing).toHaveCount(0);
      for (let i = 0; i < 3; i++) await runner.page.getByRole("heading", { level: 1 }).click();
      await expect(playing).toHaveCount(1);
      await expect(sparkles).toHaveCount(1);
      await expect(sparkles).toHaveAttribute("aria-hidden", "true");
      await expect(sparkles).toHaveCSS("pointer-events", "none");
      await expect(sparkles).toHaveCSS("position", "fixed");
      await expect(playing).toHaveCount(0, { timeout: 2_000 });
      expect(await sparkles.evaluate((el) => el.getAnimations().length)).toBe(0);
      await expect(sparkles).toBeHidden();
      await memberPage(runner.page, "/dashboard/member-card", "her");
      await runner.page.locator(".uss-card-code-frame").click();
      await expect(playing).toHaveCount(0);

      // Reduced motion: cursor colours stay, no burst.
      await memberPage(runner.page, "/dashboard/races", "her");
      await runner.page.emulateMedia({ reducedMotion: "reduce" });
      expect(await cursorOf(runner.page, "#member-content")).toMatch(/cursor-default\.svg/);
      await runner.page.getByRole("heading", { level: 1 }).click();
      await expect(playing).toHaveCount(0);

      // Cursor effects off: no data-cursor, no HER cursor, no sparkle element.
      await sql(request, "UPDATE uss.member_profiles SET cursor_effects=false WHERE account_id=$1", [member]);
      await memberPage(runner.page, "/dashboard/races", "her");
      await expect(shell(runner.page)).not.toHaveAttribute("data-cursor", "on");
      expect(await cursorOf(runner.page, "#member-content")).not.toMatch(/her\/cursor/);
      await expect(sparkles).toHaveCount(0);
    } finally {
      await sql(request, "UPDATE uss.member_profiles SET cursor_effects=true WHERE account_id=$1", [member]);
      await runner.context.close();
      await newcomer.context.close();
    }
  });

  test("Member Card PNG export is byte-identical from Classic and from the HER panel (no HER colours, frame or art)", async ({ browser, request }) => {
    // The harness has no media storage, so a member photo cannot be served and the real button stays disabled. This test
    // therefore runs the real export code (features/member-card/utils/download-card.ts, transpiled as-is) inside the real
    // Member Card page in each theme, with a fixed synthetic photo and the QR computed by the real renderer in Node.
    const [card] = await sql(request, `SELECT uss.format_member_number(a.member_number) AS "memberId", a.barcode_value AS barcode, coalesce(p.full_name, a.display_name) AS "displayName"
      FROM uss.accounts a JOIN uss.member_profiles p ON p.account_id=a.id WHERE a.id=$1`, [member]);
    const qr = await renderBrandedQr(String(card.barcode));
    const exportSource = ts.transpileModule(await readFile("features/member-card/utils/download-card.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText.replace('from "@/features/qr/render"', 'from "/__her-export-test/render.mjs"');
    const photo = await sharp({ create: { width: 144, height: 144, channels: 3, background: { r: 120, g: 120, b: 120 } } }).png().toBuffer();
    const cardData = { memberId: card.memberId, displayName: card.displayName, barcode: { value: card.barcode }, avatar: { id: "her-export-test" } };
    const exports = new Map<Theme, Buffer>();
    for (const theme of themes) {
      await sql(request, "UPDATE uss.member_profiles SET appearance_theme=$2 WHERE account_id=$1", [member, theme]);
      const { context, page } = await open(browser, "member", 1440, 900);
      try {
        await context.route("**/__her-export-test/export.mjs", (r) => r.fulfill({ contentType: "text/javascript", body: exportSource }));
        await context.route("**/__her-export-test/render.mjs", (r) => r.fulfill({ contentType: "text/javascript",
          body: `export async function renderBrandedQr() { return ${JSON.stringify(qr)}; }` }));
        await context.route("**/api/member/avatar?id=her-export-test", (r) => r.fulfill({ contentType: "image/png", body: photo }));
        await memberPage(page, "/dashboard/member-card", theme);
        // The visible control is the in-card button in Classic and the panel button in HER, never both.
        await expect(page.locator(".uss-member-card").getByRole("button", { name: "Download Member Card (PNG)" })).toBeVisible({ visible: theme === "classic" });
        await expect(page.locator(".uss-her-card-info").getByRole("button", { name: "Download Member Card (PNG)" })).toBeVisible({ visible: theme === "her" });
        const download = page.waitForEvent("download");
        await page.evaluate(async ({ data, url }) => {
          const { downloadMemberCard } = await import(url);
          await downloadMemberCard(data);
        }, { data: cardData, url: "/__her-export-test/export.mjs" });
        const file = await download;
        const bytes = await readFile((await file.path())!);
        exports.set(theme, bytes);
        await writeFile(resolve(evidence, `member-card-export-${theme}.png`), bytes);
      } finally {
        await context.close();
      }
    }
    const [classic, her] = [exports.get("classic")!, exports.get("her")!];
    expect(createHash("sha256").update(her).digest("hex")).toBe(createHash("sha256").update(classic).digest("hex"));
    // Classic card only: dark Classic background, none of the HER palette anywhere in the image.
    const { data, info } = await sharp(her).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([720, 960]);
    expect([...data.subarray(0, 3)]).toEqual([0x11, 0x11, 0x11]);
    const herColours = [[0xff, 0xf5, 0xf8], [0xff, 0x9e, 0xd0], [0xdb, 0x00, 0x6a], [0xe7, 0xdc, 0xff], [0xfa, 0xff, 0xab], [0xff, 0x73, 0xba], [0x8b, 0x00, 0x53]];
    let herPixels = 0;
    for (let i = 0; i < data.length; i += 3) {
      if (herColours.some(([r, g, b]) => data[i] === r && data[i + 1] === g && data[i + 2] === b)) herPixels++;
    }
    expect(herPixels, "pixels in a HER palette colour").toBe(0);
  });

  test("public, login, join and Control Room never inherit the HER theme", async ({ browser }) => {
    const anon = await open(browser, null, 1440, 900);
    const staff = await open(browser, "super_admin", 1440, 900);
    try {
      await memberPage(staff.page, "/dashboard/settings", "her");
      await staff.page.goto("/admin");
      await expect(staff.page.locator(".uss-control-room")).toBeVisible();
      await expect(staff.page.locator("[data-theme=her]")).toHaveCount(0);
      for (const path of ["/", "/login", "/join"]) {
        const response = await anon.page.goto(path);
        expect(response?.ok()).toBe(true);
        await expect(anon.page.locator("[data-theme=her]")).toHaveCount(0);
      }
    } finally {
      await staff.context.close();
      await anon.context.close();
    }
  });
});
