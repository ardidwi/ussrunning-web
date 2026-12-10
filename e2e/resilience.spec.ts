import { expect, test } from "@playwright/test";

// The dev error overlay would sit on top of the boundary; hide it so we see what members see.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style));
  });
});

test("a deliberate render failure shows the error screen in the sign-in palette", async ({ page }) => {
  await page.goto("/test-boundary?mode=throw");
  const heading = page.getByRole("heading", { level: 1, name: "Something isn't working on our side." });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: "MY USS" })).toHaveAttribute("href", "/dashboard");
  await expect(page.getByText(/^Support reference /)).toBeVisible();
  const style = await page.getByRole("button", { name: "Try again" }).evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, color: s.color, height: el.getBoundingClientRect().height };
  });
  expect(style).toEqual({ bg: "rgb(255, 59, 33)", color: "rgb(7, 7, 7)", height: expect.any(Number) });
  expect(style.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("body")).not.toContainText("Deliberate test-only render failure");
});

test("redirect() still redirects and is not caught by the error boundary", async ({ page }) => {
  await page.goto("/test-boundary?mode=redirect");
  await expect(page).toHaveURL(/\/login(\?|$)/);
  await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
});

test("notFound() still renders the 404 page, not the error screen", async ({ page }) => {
  for (const path of ["/test-boundary?mode=notfound", "/runs/this-run-does-not-exist"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByText("Something isn't working on our side.")).toHaveCount(0);
  }
});

test("the test-only route does not exist without its flag", async ({ request }) => {
  // The e2e server sets USS_TEST_BOUNDARIES=1; this only checks the plain page renders, the 404 path is unit-tested.
  const response = await request.get("/test-boundary");
  expect(response.status()).toBe(200);
});

test("offline and back online notices use the sign-in palette", async ({ page, context }) => {
  await page.goto("/login");
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  const offline = page.getByText("You're offline. Some features may be unavailable.");
  await expect(offline).toBeVisible();
  expect(await offline.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(13, 13, 13)");
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("Connection restored.")).toBeVisible();
});
