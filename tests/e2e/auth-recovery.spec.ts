import { expect, test } from "@playwright/test";

test("registration confirms matching passwords and supports visibility toggles", async ({ page }) => {
  await page.goto("/login?tab=register");
  await expect(page.getByLabel("Full Name")).toBeVisible();

  const password = page.locator("#password");
  const confirmPassword = page.locator("#confirm-password");

  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");

  await expect(confirmPassword).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show confirm password" }).click();
  await expect(confirmPassword).toHaveAttribute("type", "text");

  await page.getByLabel("Full Name").fill("Test Student");
  await page.getByLabel("Email Address").fill("student@example.test");
  await page.getByLabel("University / institution").fill("Test University");
  await password.fill("correct-password");
  await confirmPassword.fill("different-password");
  await page.getByRole("button", { name: "Create Account" }).click();

  await expect(page.getByText("Passwords do not match.")).toBeVisible();
});

test("forgot-password form requests a recovery email", async ({ page }) => {
  await page.route("**/auth/v1/recover**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
  );

  await page.goto("/login");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email Address").fill("student@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();

  await expect(
    page.getByText(/If an account exists for this email, password reset instructions will arrive shortly/i)
  ).toBeVisible();
});

test("registration asks users to confirm their email and can resend verification", async ({ page }) => {
  const now = new Date().toISOString();
  let signupMetadata: unknown = null;
  await page.route("**/auth/v1/signup**", (route) => {
    const body = route.request().postDataJSON();
    if (typeof body === "object" && body !== null && "data" in body) {
      signupMetadata = body.data;
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: "e2e-confirmation-user",
          aud: "authenticated",
          role: "authenticated",
          email: "student@example.test",
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: {},
          identities: [],
          created_at: now,
          updated_at: now,
        },
        session: null,
      }),
    });
  });
  await page.route("**/auth/v1/resend**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
  );

  await page.goto("/login?tab=register");
  await expect(page.getByLabel("Full Name")).toBeVisible();
  await page.getByLabel("Full Name").fill("Test Student");
  await page.getByLabel("Education level").selectOption("exam_prep");
  await page.getByLabel("School / institution").fill("Test Secondary School");
  await page.getByLabel("Class / year").selectOption("SS 2");
  await page.getByLabel("Main exam goal").selectOption("WAEC");
  await page.getByLabel("Email Address").fill("student@example.test");
  await page.locator("#password").fill("correct-password");
  await page.locator("#confirm-password").fill("correct-password");
  await page.getByRole("button", { name: "Create Account" }).click();

  await expect(page.getByText(/confirm your address before signing in/i)).toBeVisible();
  expect(signupMetadata).toMatchObject({
    track: "exam_prep",
    university: "Test Secondary School",
    class_level: "SS 2",
    target_exam: "WAEC",
  });
  await page.getByRole("button", { name: "Resend confirmation email" }).click();
  await expect(page.getByText("A new confirmation email has been sent.")).toBeVisible();
});
