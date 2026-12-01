import { expect, test } from "@playwright/test";

for (const width of [320, 375, 768, 1440]) {
  test("public routes reflow and legacy runs redirect at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (/hydration|hydrated|did not match/i.test(message.text())) errors.push(message.text());
    });

    for (const route of ["/", "/join", "/events"]) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )).toBeLessThanOrEqual(1);
    }

    await expect(page).toHaveURL(/\/runs$/);
    expect(errors).toEqual([]);
  });
}

test("anonymous visitors are directed to sign-in and private photos stay private", async ({ page, request }) => {
  for (const path of ["/dashboard/onboarding", "/dashboard/member-card", "/admin?module=member-scanner"]) {
    await page.goto(path);
    await expect(page).toHaveURL(url => url.pathname === "/login" && url.searchParams.get("returnTo") === path);
    await expect(page.getByRole("heading", { name: "Scan member." })).toHaveCount(0);
    await expect(page.getByLabel("Choose a profile photo")).toHaveCount(0);
  }

  const avatar = await request.get("/api/member/avatar?id=11111111-1111-4111-8111-111111111111");
  expect(avatar.status()).toBe(404);
  expect(avatar.headers()["cache-control"]).toMatch(/no-store/);
});
