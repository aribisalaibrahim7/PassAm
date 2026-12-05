import { expect, test } from "@playwright/test";

test("assessment generation feedback and flashcard reveal are accessible", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Instant One-Tap Demo Login/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 15_000 });
  await page.goto("/assessments");

  let releaseResponse: () => void = () => {};
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await page.route("**/api/generate-flashcards", async (route) => {
    await responseGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        flashcards: [
          {
            front: "What is the result of mitosis?",
            back: "It creates two identical daughter cells.",
          },
        ],
      }),
    });
  });

  await page.locator('input[placeholder^="E.g. CPU Scheduling"]').fill("Mitosis");
  await page.getByRole("button", { name: /Launch Assessment/i }).click();
  await expect(page.getByRole("status")).toContainText("Preparing your flashcard deck");
  releaseResponse();

  const flashcard = page.getByRole("button", { name: "Show flashcard answer" });
  await expect(flashcard).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Flashcard deck progress" })).toHaveAttribute("aria-valuenow", "1");

  await flashcard.press("Enter");
  await expect(page.getByRole("button", { name: "Show flashcard question" })).toBeVisible();
  await expect(page.getByText("It creates two identical daughter cells.")).toBeVisible();
});
