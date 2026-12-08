// Security hardening Phase 1: a disposable address at sign-up gets an inline, unclipped, focused email error at every width.
import { test, expect } from "@playwright/test";

for (const width of [320, 375, 768, 1440]) {
  test(`disposable sign-up message at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    await page.goto("/join");
    const form = page.locator("form").filter({ has: page.locator('input[name="email"]') }).first();
    await form.locator('input[name="fullName"]').fill("Layout Check");
    await form.locator('input[name="email"]').fill(`layout-${width}@mailinator.com`);
    await form.locator('input[name="password"]').fill("safe-password-123");
    await form.locator('input[name="confirmPassword"]').fill("safe-password-123");
    await form.locator('input[name="consent"]').check();
    await form.locator('button[type="submit"]').click();
    const message = page.getByText("Use a permanent email address.");
    await expect(message).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('input[name="email"]')).toBeFocused();
    await expect(page.locator('input[name="email"]')).toHaveAttribute("aria-invalid", "true");
    const box = await page.locator(".uss-field-error").filter({ hasText: "permanent email" }).evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(box, "error text is not clipped").toBeLessThanOrEqual(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "no horizontal page scroll").toBeLessThanOrEqual(0);
  });
}
