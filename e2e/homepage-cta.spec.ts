import { expect, test, type Page } from "@playwright/test";

/** The single homepage route to runs: the first chapter's CMS link (default label "EXPLORE RUNS"). */
const heroLink = (page: Page) => page.locator(".uss-motion-chapter").first().getByRole("link", { name: /^explore runs$/i });

const sizes = [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

test.describe("immediate homepage event discovery", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const viewport of sizes) {
    test(`Explore runs is visible and operable at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/");
      const cta = heroLink(page);
      await expect(cta).toHaveAttribute("href", "/runs");
      await expect(cta).toBeInViewport({ ratio: 1 });
      const bounds = await cta.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator(".uss-motion-chapter")).toHaveCount(4);
      await expect(page.locator(".uss-motion-canvas")).toHaveCount(1);
      await expect(page.getByRole("link", { name: /^explore runs$/i })).toHaveCount(1);
      const header = await page.locator(".uss-motion-story > .site-header").boundingBox();
      expect(bounds!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
      const scrubber = page.locator(".uss-motion-scrubber.is-on");
      if (await scrubber.count()) expect(bounds!.y + bounds!.height).toBeLessThanOrEqual((await scrubber.boundingBox())!.y);
      // Nothing (fixed header, canvas, progress bar) sits on top of the link where a finger lands, without scrolling.
      const hit = await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".uss-motion-primary-cta")),
        { x: bounds!.x + bounds!.width / 2, y: bounds!.y + bounds!.height / 2 });
      expect(hit).toBe(true);
      await cta.click();
      await expect(page).toHaveURL(/\/runs$/);
    });
  }
});

test.describe("homepage without animation scripts", () => {
  test.use({ javaScriptEnabled: false, reducedMotion: "reduce", viewport: { width: 320, height: 568 } });

  test("the server-rendered link works without hydration", async ({ page }) => {
    await page.goto("/");
    const cta = heroLink(page);
    await expect(cta).toBeInViewport({ ratio: 1 });
    await cta.focus();
    await expect(cta).toBeFocused();
    await cta.press("Enter");
    await expect(page).toHaveURL(/\/runs$/);
  });
});

test.describe("homepage reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 375, height: 812 } });

  test("the shortcut is not dependent on animation progress", async ({ page }) => {
    await page.goto("/");
    const cta = heroLink(page);
    await expect(cta).toBeInViewport({ ratio: 1 });
    await cta.click();
    await expect(page).toHaveURL(/\/runs$/);
  });
});
