import { expect, test } from "@playwright/test";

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
      const cta = page.locator(".uss-home-quick-actions").getByRole("link", { name: "Explore runs", exact: true });
      await expect(cta).toHaveAttribute("href", "/runs");
      await expect(cta).toBeInViewport({ ratio: 1 });
      const bounds = await cta.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator(".uss-motion-chapter")).toHaveCount(4);
      await expect(page.locator(".uss-motion-canvas")).toHaveCount(1);
      // Trial click checks that no fixed header, canvas or scrubber intercepts the action.
      await cta.click({ trial: true });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await cta.click();
      await expect(page).toHaveURL(/\\/runs$/);
    });
  }
});

test.describe("homepage without animation scripts", () => {
  test.use({ javaScriptEnabled: false, reducedMotion: "reduce", viewport: { width: 320, height: 568 } });

  test("the server-rendered link works without hydration", async ({ page }) => {
    await page.goto("/");
    const cta = page.locator(".uss-home-quick-actions").getByRole("link", { name: "Explore runs", exact: true });
    await expect(cta).toBeInViewport({ ratio: 1 });
    await cta.focus();
    await expect(cta).toBeFocused();
    await cta.press("Enter");
    await expect(page).toHaveURL(/\\/runs$/);
  });
});

test.describe("homepage reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 375, height: 812 } });

  test("the shortcut is not dependent on animation progress", async ({ page }) => {
    await page.goto("/");
    const cta = page.locator(".uss-home-quick-actions").getByRole("link", { name: "Explore runs", exact: true });
    await expect(cta).toBeInViewport({ ratio: 1 });
    await cta.click();
    await expect(page).toHaveURL(/\\/runs$/);
  });
});
