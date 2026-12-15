import { expect, type Page } from "@playwright/test";

import account from "./account.json";

const external = Boolean(process.env.PLAYWRIGHT_BASE_URL);
export const email = external ? (process.env.PLAYWRIGHT_EMAIL ?? "") : account.email;
const password = external ? process.env.PLAYWRIGHT_PASSWORD : account.password;

export async function login({ page }: { page: Page }) {
  if (!email || !password) throw new Error("Set PLAYWRIGHT_EMAIL and PLAYWRIGHT_PASSWORD for external tests.");
  await page.goto("/cms/login");
  await page.context().addCookies([{ name: "sidebar_state", value: "true", url: new URL("/", page.url()).href }]);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/auth/login") && r.request().method() === "POST", {
      timeout: 20000,
    }),
    page.locator('button[type="submit"]').click(),
  ]);
  expect(response.status(), "POST /api/auth/login").toBe(200);
  await expect(page).toHaveURL(/\/chat$/, { timeout: 15000 });
}
