import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

// Use the existing development-only UI adapters, which make no provider or database requests.
test("join validates credentials before showing the verification state", async ({ page }) => {
  await page.goto("/design-system?surface=auth&flow=register");
  const account = page.getByRole("button", { name: /Create account/ });
  await account.click();
  await expect(page.getByTestId("auth-calls")).toHaveText("Requests: 0");

  await page.getByLabel("Full name").fill("Synthetic Runner");
  await page.getByLabel("Email address").fill("runner@fixture.invalid");
  await page.locator('input[name="password"]').fill("example-password");
  await page.getByLabel("Confirm password").fill("example-password");
  await page.getByRole("checkbox").check();
  await account.click();

  await expect(page.getByRole("heading", { name: "Check your inbox", exact: true })).toBeVisible();
  await expect(page.getByTestId("auth-calls")).toHaveText("Requests: 1");
});

test("retries a changed avatar version without losing the crop", async ({ page }) => {
  const portrait = await sharp({
    create: { width: 700, height: 900, channels: 3, background: "#a2522b" },
  }).jpeg().toBuffer();
  await page.goto("/design-system/member-identity?surface=conflict");
  await page.getByLabel("Choose a profile photo").setInputFiles({
    name: "fixture-portrait.jpg",
    mimeType: "image/jpeg",
    buffer: portrait,
  });
  await expect(page.getByRole("img", { name: "Square profile photo preview" })).toBeVisible();
  const zoom = page.getByRole("slider", { name: "Zoom" });
  const navigations: string[] = [];
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await zoom.press("ArrowRight");
  const crop = await zoom.inputValue();

  await page.getByRole("button", { name: "Save photo", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your crop is kept" })).toBeVisible();
  await expect(zoom).toHaveValue(crop);
  await page.getByRole("button", { name: "Update profile and save photo" }).click();
  await expect(page.getByText("Profile photo saved.")).toBeVisible();
  expect(navigations).toEqual([]);
});

test("supports manual member lookup without a photo", async ({ page }) => {
  await page.goto("/design-system/member-identity?surface=scanner");
  await page.getByRole("textbox", { name: "Member barcode", exact: true })
    .fill("USS-22222222-2222-4222-8222-222222222222");
  await page.getByRole("button", { name: "Look up barcode", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Synthetic No-Photo Runner" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("Photo unavailable");
  const result = page.getByRole("region", { name: "Scan result" });
  await expect(result).toBeFocused();
  await expect(result.locator("img")).toHaveCount(0);
});

test("shows a registration confirmation after one submission", async ({ page }) => {
  await page.goto("/design-system?surface=registration&flow=event");
  const register = page.getByRole("button", { name: "Register for this run" });
  await register.click();

  const registration = page.getByRole("region", { name: "Event registration" });
  await expect(registration.getByRole("status")).toContainText(/confirmed|registered/i);
  await expect(register).toHaveCount(0);
  await expect(page.locator("output")).toHaveText("1");
});

test("admin directory masks email addresses for restricted operators", async ({ page }) => {
  await page.goto("/design-system/admin-ui?surface=members-restricted");
  const directory = page.locator("#cms-content");
  await expect(directory.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(directory).toContainText("•••@");
  await expect(directory).not.toContainText("runner@example.test");
});

test("manual check-in reports an existing attendance record", async ({ page }) => {
  await page.goto("/design-system?surface=scanner&scenario=ALREADY_CHECKED_IN");
  await page.getByLabel("Event Pass value").fill("USS-EVENT:1:" + "A".repeat(43));
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Already checked in" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Preview Runner" })).toBeVisible();
  await expect(page.getByTestId("requests")).toHaveText("1");
});
