import { expect, test } from "@playwright/test";
import { signIn } from "./session";

/**
 * Audit 2026-12-16: Photo review thumbnails showed an empty black box. The harness has no object storage, so
 * every queued photo has no signed URL: each card must say so and offer a refresh, never an empty frame.
 * (The loading placeholder for a real signed URL is covered by tests/review-photo.test.mjs.)
 */
test("photo review cards without a signed URL say Photo unavailable and offer Refresh", async ({ context, page }) => {
  await signIn(context, "super_admin");
  await page.goto("/admin?module=moderation");
  const cards = page.locator(".uss-admin-photo-card");
  await expect(cards.first()).toBeVisible();
  const first = cards.first();
  await expect(first.getByText("Photo unavailable.")).toBeVisible();
  await expect(first.locator(".uss-admin-photo")).toHaveAttribute("data-state", "failed");
  await first.getByRole("button", { name: "Refresh" }).click();
  await expect(first.getByRole("button", { name: "Refresh" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Approve" }).first()).toBeVisible();
  for (const frame of await page.locator(".uss-admin-photo").all()) {
    await expect(frame).not.toBeEmpty();
  }
});
