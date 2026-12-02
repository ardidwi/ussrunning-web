import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { signIn, type Persona } from "./session";

// Responsive and accessibility evidence stays in the ignored QA output directory by default.
const EVIDENCE = process.env.USS_EVIDENCE_DIR ?? resolve("test-results/settings-ops-evidence");
const WIDTHS = [320, 375, 768, 1440];
const PAGES: [Persona, string, string][] = [
  ["member", "/dashboard", "member-dashboard"],
  ["member", "/dashboard/events#attendance", "member-attendance"],
  ["admin", "/admin?module=overview", "admin-overview"],
  ["super_admin", "/admin?module=overview", "super-admin-overview"],
  ["super_admin", "/admin?module=settings", "super-admin-settings"],
  ["super_admin", "/admin?module=settings&view=health", "super-admin-system-health"],
  ["admin", "/admin?module=notifications&status=failed", "admin-failed-notifications"],
  // System audit 2026-12: privacy acknowledgment step (030) and Event check-in configuration (AUDIT-03).
  ["incomplete", "/dashboard/onboarding", "onboarding-privacy"],
  ["admin", "/admin?module=events&view=create", "admin-event-editor-checkin"],
];
// Containers introduced by this lane; contrast is asserted inside them.
const OWN = ".uss-settings, .uss-admin-events, .uss-admin-shortcuts, .uss-admin-metric, .uss-dashboard-section, #attendance, .uss-health-list, .uss-avatar-editor";
const findings: Record<string, unknown>[] = [];

async function audit(page: Page) {
  return page.evaluate(own => {
    const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) => {
      const c = [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const background = (element: Element | null): number[] => {
      for (let node = element; node; node = node.parentElement) {
        const rgba = parse(getComputedStyle(node).backgroundColor);
        if (rgba.length >= 3 && (rgba[3] ?? 1) > 0.5) return rgba;
      }
      return [7, 7, 7];
    };
    const low: string[] = [];
    for (const element of document.querySelectorAll(`${own}`)) {
      for (const node of element.querySelectorAll("h1,h2,h3,p,dt,dd,li,a,button,label,span,time,code,strong,summary")) {
        const style = getComputedStyle(node);
        if (!node.textContent?.trim() || style.visibility === "hidden" || style.display === "none" || (node as HTMLElement).offsetParent === null) continue;
        if ([...node.childNodes].every(child => child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim())) continue;
        const fg = parse(style.color), bg = background(node);
        const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5)) low.push(`${node.tagName.toLowerCase()} "${node.textContent.trim().slice(0, 40)}" ${ratio.toFixed(2)}`);
        if (parseFloat(style.fontSize) < 13) low.push(`${node.tagName.toLowerCase()} below 13px floor: ${style.fontSize}`);
      }
    }
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      low: [...new Set(low)],
    };
  }, OWN);
}

test.beforeAll(() => mkdirSync(EVIDENCE, { recursive: true }));
test.afterAll(() => writeFileSync(join(EVIDENCE, "qa-findings.json"), JSON.stringify(findings, null, 2)));

for (const [persona, path, name] of PAGES) {
  test(`${name}: no horizontal overflow, contrast and 13px floor at 320/375/768/1440`, async ({ context, page }) => {
    await signIn(context, persona);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main, body").first()).toBeVisible();
      const result = await audit(page);
      findings.push({ page: name, persona, width, ...result });
      await page.screenshot({ path: join(EVIDENCE, `${name}-${width}.png`), fullPage: true });
      expect(result.overflow, `${name} @${width}px horizontal overflow`).toBeLessThanOrEqual(1);
      expect(result.low, `${name} @${width}px contrast/size`).toEqual([]);
    }
  });
}

test("keyboard: settings tabs, editor fields and actions are reachable with visible focus", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/admin?module=settings");
  const targets = ["System health", "Email template", "Headline", "Preview email"];
  const reached = new Set<string>();
  for (let i = 0; i < 80 && reached.size < targets.length; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return null;
      const label = el.getAttribute("aria-label") || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || el.textContent || "";
      const style = getComputedStyle(el);
      return { label: label.trim(), outline: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0, shadow: style.boxShadow !== "none" };
    });
    const match = targets.find(target => info?.label.startsWith(target));
    if (match && info) {
      expect(info.outline || info.shadow, `${match} focus indicator`).toBe(true);
      reached.add(match);
    }
  }
  expect([...reached].sort()).toEqual([...targets].sort());
  await page.screenshot({ path: join(EVIDENCE, "keyboard-focus-settings-375.png") });
});

test("email templates render without horizontal scroll at 320 and 600px, with images blocked", async ({ page }) => {
  const logo = readFileSync(resolve("public/uss-logo.png"));
  for (const template of ["T1-verification", "T2-welcome", "T4-confirmed", "T5-waitlisted", "T6-cancelled"]) {
    const html = readFileSync(resolve(`docs/email-previews/${template}.html`), "utf8");
    for (const width of [320, 600]) {
      await page.setViewportSize({ width, height: 900 });
      await page.route("https://uss.example.test/uss-logo.png", route => route.fulfill({ body: logo, contentType: "image/png" }));
      await page.setContent(html, { waitUntil: "load" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${template} @${width}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: join(EVIDENCE, `email-${template}-${width}.png`), fullPage: true });
      await page.unroute("https://uss.example.test/uss-logo.png");
    }
    await page.setViewportSize({ width: 320, height: 900 });
    await page.route("https://uss.example.test/uss-logo.png", route => route.abort());
    await page.setContent(html, { waitUntil: "load" });
    await expect(page.getByText("USS Running").first()).toBeAttached();
    await page.screenshot({ path: join(EVIDENCE, `email-${template}-320-images-blocked.png`), fullPage: true });
    await page.unroute("https://uss.example.test/uss-logo.png");
  }
});
