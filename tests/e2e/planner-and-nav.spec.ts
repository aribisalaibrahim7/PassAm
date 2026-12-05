import { expect, test } from "@playwright/test";

test("study planner deterministic generation and analytics rendering", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Instant One-Tap Demo Login/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 15_000, waitUntil: "load" });

  await page.goto("/study-plan");
  await expect(page.getByRole("heading", { name: /Deterministic Study Planner/i })).toBeVisible();

  await page.getByRole("button", { name: /Generate Study Plan/i }).click();
  await expect(page.getByText(/Study plan generated locally/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Export \.ics/i })).toBeVisible();

  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: /Performance & Mastery Analytics/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Topic Accuracy/i })).toBeVisible();
});
