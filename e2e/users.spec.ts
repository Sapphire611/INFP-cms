import { test, expect } from "@playwright/test";

import { login, email } from "./login";

test.describe("Users Management", () => {
  test.beforeEach(login);

  test("users page loads with data table @smoke", async ({ page }) => {
    await page.goto("/cms/users");
    await expect(page).toHaveURL(/cms\/users/, { timeout: 10000 });
    await expect(page.getByRole("table")).toBeVisible({ timeout: 10000 });
    if (!process.env.PLAYWRIGHT_BASE_URL) await expect(page.getByRole("table")).toContainText(email);
  });

  test("page title is shown", async ({ page }) => {
    await page.goto("/cms/users");
    await expect(page).toHaveURL(/cms\/users/, { timeout: 10000 });
    await expect(page.locator("body")).toContainText(/用户|Users/i, { timeout: 10000 });
  });
});
