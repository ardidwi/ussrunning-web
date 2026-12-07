import { expect, test } from "@playwright/test";
import { signIn } from "./session";

// Real routes; the harness only uses synthetic identities and isolated PGlite.
test("active member can leave MY USS for public Runs and return through desktop navigation", async ({ context, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(context, "member");
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
  await page.goto("/runs");
  await page.locator("header").getByRole("link", { name: /MY USS/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
});

test("active member returns through the mobile Runs menu and footer", async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(context, "member");
  await page.goto("/runs");
  await page.getByRole("button", { name: /MENU/ }).click();
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: /MY USS/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
  await page.goto("/runs");
  await page.locator("footer").getByRole("link", { name: "My USS", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: /View Member Card/ })).toBeVisible();
});

test("signed-out MY USS navigation still requires login", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/runs");
  await page.locator("header").getByRole("link", { name: /MY USS/i }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
});
