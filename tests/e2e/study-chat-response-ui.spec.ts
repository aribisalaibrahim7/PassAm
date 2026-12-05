import { expect, test } from "@playwright/test";

test("study chat renders streamed Markdown in a readable response layout", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Instant One-Tap Demo Login/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 15_000 });
  await page.goto("/study");

  let releaseResponse: () => void = () => {};
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await page.route("**/api/chat", async (route) => {
    await responseGate;
    await route.fulfill({
      status: 200,
      contentType: "text/plain",
      body: "## Core idea\nA **useful** rule with `examples`. For \\(f(x)=2x+1\\) and \\(g(x)=x^2\\), find \\((f\\circ g)(x)\\).\n\n- Prepare\n- Review\n\n| Operation | Result | |---|---| | Composite | \\(f(g(x))\\) | \\(2x^2+1\\) |\n\n```ts\nconst ready = true;\n```",
    });
  });

  const prompt = page.getByPlaceholder("Ask your AI tutor…");
  await prompt.fill("Explain this topic");
  await prompt.press("Enter");
  await expect(page.getByText("Thinking through your question…")).toBeVisible();
  releaseResponse();

  await expect(page.getByRole("heading", { name: "Core idea" })).toBeVisible();
  await expect(page.getByText("useful", { exact: true })).toBeVisible();
  await expect(page.getByText("Prepare", { exact: true })).toBeVisible();
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.locator(".ai-response-table-wrap .katex").first()).toBeVisible();
  await expect(page.getByText("const ready = true;")).toBeVisible();
  await expect(page.getByText("Study answer", { exact: true }).last()).toBeVisible();
});
