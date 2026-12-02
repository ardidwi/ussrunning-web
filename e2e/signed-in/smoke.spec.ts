import { expect, test } from "@playwright/test";
import { signIn } from "./session";

test("super admin reaches real /admin settings through the harness", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.goto("/admin?module=settings");
  await expect(page.getByRole("heading", { name: "SYSTEM SETTINGS." })).toBeVisible();
});
