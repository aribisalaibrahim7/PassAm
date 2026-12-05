import { expect, test } from "@playwright/test";

test("mobile navigation uses a readable drawer and preserves content viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: /Instant One-Tap Demo Login/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 15_000 });

  const quickNavigation = page.getByRole("navigation", { name: "Quick navigation" });
  await expect(quickNavigation.getByRole("link")).toHaveCount(3);
  await expect(quickNavigation.getByRole("button", { name: "Open all navigation" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Welcome/i })).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(hasHorizontalOverflow).toBe(false);

  const mobileTextSize = await page.locator("main .text-xs").first().evaluate(
    (element) => Number.parseFloat(getComputedStyle(element).fontSize)
  );
  expect(mobileTextSize).toBeGreaterThanOrEqual(14);

  await quickNavigation.getByRole("button", { name: "Open all navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "PassAm Menu" });
  await expect(drawer.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Study Plan" })).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

  await page.goto("/study");
  await page.getByRole("button", { name: "Open chat history" }).click();
  await expect(page.getByRole("complementary", { name: "Chat history" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("complementary", { name: "Chat history" })).toHaveCSS("width", "0px");

  await page.setViewportSize({ width: 320, height: 740 });
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(narrowOverflow).toBe(false);
  await expect(page.getByRole("navigation", { name: "Quick navigation" }).getByRole("link", { name: "Assessments" })).toBeVisible();
});
