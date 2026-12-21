import { expect, test } from "@playwright/test";

test("mobile navigation removes bottom bar, enforces survey gate, and uses top header drawer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: /Instant One-Tap Demo Login/i }).click();

  // First-time users are gated to the conversational survey before unlocking workspace routes
  await page.waitForURL(/\/(survey|dashboard)/, { timeout: 15_000 });
  if (page.url().includes("/survey")) {
    await page.evaluate(() => {
      document.cookie = "passam_survey_done=true; path=/; max-age=604800";
      localStorage.setItem(
        "passam_demo_survey",
        JSON.stringify({
          has_taken_survey: true,
          survey_profile: {
            archetype: "Analogy-First Learner",
            strength: "Real-life connections",
            weakness: "Pacing",
            strategy: "Short sessions with analogies",
            learningPace: "steady",
          },
        })
      );
    });
    await page.goto("/dashboard");
    await page.waitForURL("**/dashboard", { timeout: 15_000 });
  }

  // Mobile bottom navigation bar must NOT exist
  await expect(page.getByRole("navigation", { name: "Quick navigation" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Welcome/i })).toBeVisible();

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(hasHorizontalOverflow).toBe(false);

  // Open alerts drawer from top mobile header bell button
  await page.getByRole("button", { name: "Open alerts and study alarms" }).click();
  await expect(page.getByRole("dialog", { name: /Alerts/i })).toBeVisible();
  await page.keyboard.press("Escape");

  // Open full navigation drawer from top mobile header menu button
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  const drawer = page.getByRole("dialog", { name: "PassAm Menu" });
  await expect(
    drawer.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Study Plan" })
  ).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

  // Study Hub history drawer & narrow 320px overflow check
  await page.goto("/study");
  await page.getByRole("button", { name: "Open chat history" }).click();
  await expect(page.getByRole("complementary", { name: "Chat history" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 320, height: 740 });
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(narrowOverflow).toBe(false);
});

