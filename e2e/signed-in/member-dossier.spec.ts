import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./session";

// Admin > Members > detail: super admins see the dossier (contact hidden until asked); restricted admins keep the masked view.
// Screenshots are written only when USS_SHOTS_DIR is set (release evidence, kept outside the repository).
const SHOTS = process.env.USS_SHOTS_DIR;
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];

async function openSeededMember(page: Page) {
  await page.goto("/admin?module=members&search=Rani");
  await page.getByRole("link", { name: "Open Rani Lari" }).first().click();
  await expect(page.getByRole("heading", { name: "Rani Lari", level: 1 })).toBeVisible();
}
async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const viewport of VIEWPORTS) {
  test(`super admin dossier at ${viewport.width}: photo, profile, card without barcode, runs; contact only after Show contact`, async ({ context, page }) => {
    await page.setViewportSize(viewport);
    await signIn(context, "super_admin");
    await openSeededMember(page);
    const dossier = page.locator(".uss-member-dossier");
    await expect(dossier).toBeVisible();
    await expect(dossier.getByText("Barcode not shown in admin preview.")).toBeVisible();
    await expect(dossier.getByText("Saturday Long Run: Senayan Loop")).toBeVisible();
    await expect(page.getByText("+12025550100")).toHaveCount(0);
    await noHorizontalScroll(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dossier-super-hidden-${viewport.width}.png`, fullPage: true });

    await dossier.getByRole("button", { name: "Show contact" }).click();
    await expect(dossier.getByText("+12025550100")).toBeVisible();
    await expect(dossier.getByRole("button", { name: "Hide contact" })).toBeVisible();
    await noHorizontalScroll(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dossier-super-shown-${viewport.width}.png`, fullPage: true });
    await dossier.getByRole("button", { name: "Hide contact" }).click();
    await expect(page.getByText("+12025550100")).toHaveCount(0);
  });

  test(`restricted admin keeps the masked view at ${viewport.width}`, async ({ context, page }) => {
    await page.setViewportSize(viewport);
    await signIn(context, "admin");
    await openSeededMember(page);
    await expect(page.locator(".uss-member-dossier")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Show contact" })).toHaveCount(0);
    await expect(page.getByText("+12025550100")).toHaveCount(0);
    await noHorizontalScroll(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dossier-restricted-${viewport.width}.png`, fullPage: true });
  });
}
