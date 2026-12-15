import { test, expect } from "@playwright/test";

import { login, email } from "./login";

test.describe("Dashboard", () => {
  test.beforeEach(login);

  test("shows dashboard page title @smoke", async ({ page }) => {
    await page.goto("/cms/dashboard");
    await expect(page).toHaveURL(/cms\/dashboard/, { timeout: 10000 });
    await expect(page.getByRole("link", { name: "数据概览" })).toBeVisible({ timeout: 10000 });
  });

  test("sidebar navigation is visible", async ({ page }) => {
    await page.goto("/cms/dashboard");
    await expect(page).toHaveURL(/cms\/dashboard/, { timeout: 10000 });
    await expect(page.getByRole("link", { name: "Sapphire Studio" })).toBeVisible({ timeout: 10000 });
  });

  test("logged-in user account shown in sidebar", async ({ page }) => {
    await page.goto("/cms/dashboard");
    await expect(page).toHaveURL(/cms\/dashboard/, { timeout: 10000 });
    await expect(page.getByRole("button", { name: email })).toBeVisible({ timeout: 10000 });
  });
});
