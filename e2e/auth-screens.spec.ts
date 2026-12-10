import { expect, test, type Page } from "@playwright/test";

// UI Phase 3 (owner-approved Login mockup): every auth screen at every reference width has no clipped content,
// no horizontal scroll, one eyebrow line, 44px targets and no "passes" wording. Presentation only: the auth logic
// is covered by the existing auth tests.
const SCREENS = {
  login: "/login",
  join: "/join",
  forgot: "/login?flow=forgot",
  reset: "/login?flow=reset",
  verify: "/login?flow=verify",
  "session expired": "/login?reason=session-expired&returnTo=%2Fdashboard",
};
const WIDTHS = [320, 375, 390, 768, 1280, 1440, 1920, 2560];

async function layout(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const clipped = [...document.querySelectorAll(".uss-auth-page *")]
      .filter(el => visible(el) && (el.scrollHeight - el.clientHeight > 1 || el.scrollWidth - el.clientWidth > 1))
      .filter(el => ["auto", "hidden", "scroll", "clip"].some(v => [getComputedStyle(el).overflowX, getComputedStyle(el).overflowY].includes(v)))
      .map(el => el.className || el.tagName);
    const small = [...document.querySelectorAll(".uss-auth-page a, .uss-auth-page button, .uss-auth-page input:not([type=checkbox])")]
      .filter(visible)
      .filter(el => el.getBoundingClientRect().height < 44 - 0.5)
      .map(el => (el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || el.tagName).trim());
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      clipped,
      small,
      eyebrows: document.querySelectorAll(".uss-auth-eyebrow").length,
      h1: [...document.querySelectorAll("h1")].map(h => h.textContent),
      text: document.body.innerText,
    };
  });
}

for (const width of WIDTHS) {
  test(`auth screens fit without clipping at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    for (const [name, path] of Object.entries(SCREENS)) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const result = await layout(page);
      expect(result.overflowX, `${name}: no horizontal scroll`).toBeLessThanOrEqual(0);
      expect(result.clipped, `${name}: no clipped or scroll-boxed content`).toEqual([]);
      expect(result.small, `${name}: targets are at least 44px tall`).toEqual([]);
      expect(result.eyebrows, `${name}: one eyebrow line`).toBe(1);
      expect(result.h1, `${name}: one page heading`).toHaveLength(1);
      expect(result.text, `${name}: Member Card wording, not passes`).not.toMatch(/\bpasses\b|run pass/i);
    }
  });
}

test("sign in: tabs, focus order and error text under the field", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  const tabs = page.getByRole("navigation", { name: "Account" });
  await expect(tabs.getByRole("link", { name: "Sign in" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Create USS ID" })).toHaveAttribute("href", "/join");
  // Mockup: the wordmark, tabs and button are not underlined; text links are.
  for (const selector of [".uss-auth-logo", ".uss-auth-tabs a", ".uss-auth-page .uss-button"])
    await expect(page.locator(selector).first()).toHaveCSS("text-decoration-line", "none");
  await expect(page.getByRole("link", { name: "Forgot password?" })).toHaveCSS("text-decoration-line", "underline");

  const email = page.getByLabel("Email address");
  const password = page.locator('input[name="password"]');
  await email.fill("runner@fixture.invalid");
  await password.fill("example-password");
  await email.focus();
  const order: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    order.push(await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return el.getAttribute("aria-label") || el.getAttribute("name") || el.textContent?.trim() || el.tagName;
    }));
  }
  expect(order).toEqual(["Forgot password?", "password", "Show password", "Sign in"]);

  await page.reload();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  const below = await email.evaluate(input => {
    const field = input.closest(".uss-field")!;
    const error = field.querySelector(".uss-field-error")!;
    return { text: error.textContent?.trim(), below: error.getBoundingClientRect().top >= input.getBoundingClientRect().bottom };
  });
  expect(below.text).toBeTruthy();
  expect(below.below).toBe(true);
});

test("create USS ID: the tab is current and sign-in keeps the run return path", async ({ page }) => {
  await page.goto("/join?returnTo=%2Fruns%2Fsample-run");
  const tabs = page.getByRole("navigation", { name: "Account" });
  await expect(tabs.getByRole("link", { name: "Create USS ID" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?returnTo=%2Fruns%2Fsample-run");
  await expect(page.getByRole("heading", { level: 1, name: "Create your USS ID" })).toBeVisible();
});
