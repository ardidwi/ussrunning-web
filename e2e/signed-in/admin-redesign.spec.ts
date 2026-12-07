import { expect, test } from "@playwright/test";
import { signIn } from "./session";

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`overview screenshot ${width}x${height}`, async ({ context, page }, testInfo) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && /hydrat/i.test(message.text())) errors.push(message.text());
    });
    await signIn(context, "super_admin");
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Good (morning|afternoon|evening)\./);
    await expect(page.getByText("Saturday Long Run: Senayan Loop", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Upcoming events", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Operations", exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Governance/ })).toHaveCount(0);
    const numbers = page.getByRole("term").filter({ hasText: /Active members|Pending verification|Upcoming events|Check-ins \(30 days\)/ });
    await expect(numbers).toHaveCount(4);
    const styles = await page.locator(".uss-control-room-number").first().evaluate(el => {
      const css = getComputedStyle(el);
      return { size: css.fontSize, weight: css.fontWeight, digits: css.fontVariantNumeric, font: css.fontFamily };
    });
    expect(styles).toMatchObject({ size: "40px", weight: "700", digits: "tabular-nums" });
    expect(styles.font).toContain("Arial");
    await page.evaluate(() => document.fonts.ready);
    const logoWidth = await page.getByRole("link", { name: "USS Running home" }).locator("img").evaluate(image => image.getBoundingClientRect().width);
    expect(logoWidth).toBe(54);
    const style = "nextjs-portal { display: none }";
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
    await page.screenshot({ style, path: testInfo.outputPath(`admin-${width}x${height}.png`) });
    await page.screenshot({ style, path: testInfo.outputPath(`admin-full-${width}x${height}.png`), fullPage: true });
  });
}

test("keyboard toggles the collapsible groups and remembers them after reload", async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(context, "super_admin");
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "CMS navigation" });
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  const members = nav.getByRole("button", { name: /^Members/ });
  await expect(members).toHaveAttribute("aria-expanded", "false");
  await members.focus();
  await members.press("Enter");
  await expect(members).toHaveAttribute("aria-expanded", "true");
  await expect(members).toBeFocused();
  expect(await members.evaluate(button => getComputedStyle(button).outlineStyle)).toBe("solid");
  await expect(nav.getByRole("link", { name: /^Photo review.*need attention/ })).toBeVisible();
  await page.reload();
  await expect(members).toHaveAttribute("aria-expanded", "true");
  await members.click();
  await page.reload();
  await expect(members).toHaveAttribute("aria-expanded", "false");
});

test("Admin sees event tools and queue badges without Super Admin settings or data rights", async ({ context, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(context, "admin");
  await page.goto("/admin");
  await expect(page.getByText("Signed in as Adi Admin · Admin")).toBeVisible();
  await expect(page.getByRole("link", { name: "+ Create event" })).toHaveAttribute("href", "/admin?module=events&view=create");
  await expect(page.getByRole("link", { name: "Scan member card" })).toHaveAttribute("href", "/admin?module=member-scanner");
  const nav = page.getByRole("navigation", { name: "CMS navigation" });
  await expect(nav.getByRole("link", { name: /^Notifications.*need attention/ })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Settings & health|Data requests|Roles & access/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "System Health", exact: true })).toHaveCount(0);
  await page.goto("/admin?module=settings&view=health");
  await expect(page.getByRole("heading", { name: "ACCESS RESTRICTED." })).toBeVisible();
});
