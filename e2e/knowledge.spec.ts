import { test, expect } from "@playwright/test";

test("anonymous visitors get fixed work history @smoke", async ({ page }) => {
  await page.goto("/ask");
  await expect(page).toHaveURL(/\/chat$/);
  await page.getByLabel("你的问题").fill("你的工作经历有哪些？");
  await page.getByRole("button", { name: "提问", exact: true }).click();
  await expect(page.getByText(/深视光拓/).first()).toBeVisible();
});

test("guests can greet the author without choosing a mode @smoke", async ({ page }) => {
  await page.goto("/chat");
  await expect(page.locator(".mode-button")).toHaveText("问作者");
  const input = page.getByLabel("你的问题");
  for (const [message, reply] of [
    ["你好", "你好呀"],
    ["1", "收到啦"],
  ]) {
    await input.fill(message);
    await input.press("Enter");
    await expect(page.getByText(reply, { exact: false })).toBeVisible();
  }
});

test("mobile visitors can switch intent without exposing private chat @smoke", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/chat");
  const input = page.getByLabel("你的问题");
  await page.locator(".mode-button").filter({ hasText: "问作者" }).click();
  await page.getByRole("button", { name: "自动", exact: true }).click();
  await input.fill("你能帮我写代码吗？");
  await expect(page.getByText("登录使用通用 AI")).toBeVisible();
  await expect(page.getByRole("button", { name: "提问", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "自动", exact: true }).click();
  await page.getByRole("button", { name: "问作者", exact: true }).last().click();
  await expect(page.getByText(/将根据 Sapphire611/)).toBeVisible();
  await page.getByRole("button", { name: "打开菜单" }).click();
  await page.locator("aside").getByText("你的教育背景是什么？").click();
  await expect(input).toHaveValue("你的教育背景是什么？");
  await expect(page.locator(".mode-button")).toHaveText("问作者");
});
test("anonymous visitors cannot manage knowledge", async ({ request }) => {
  expect((await request.get("/api/knowledge")).status()).toBe(401);
  expect((await request.post("/api/ask", { data: { question: "" } })).status()).toBe(400);
});

test("personal cards fill the composer and the rail footer stays aligned", async ({ page }) => {
  await page.goto("/chat");
  const cards = page.locator(".art-card");
  await expect(cards).toHaveCount(6);
  await expect(page.locator(".art-card img")).toHaveCount(4);
  await page
    .locator(".art-card img")
    .evaluateAll((images) => Promise.all(images.map((image) => (image as HTMLImageElement).decode())));
  for (const card of await cards.all()) {
    await card.click();
    await expect(page.getByLabel("你的问题")).toHaveValue((await card.getAttribute("aria-label"))!);
    await expect(page.getByRole("button", { name: "提问", exact: true })).toBeEnabled();
  }
  const metrics = await page.locator("aside").evaluate((rail) => {
    const left = (selector: string) => {
      const el = rail.querySelector(selector)!;
      return el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
    };
    return {
      edges: [".nav-link svg", "h2", ".topic-link", ".rail-user"].map(left),
      bottom: rail.getBoundingClientRect().bottom - rail.querySelector(".rail-footer")!.getBoundingClientRect().bottom,
    };
  });
  expect(metrics.edges).toEqual([16, 16, 16, 16]);
  expect(metrics.bottom).toBeLessThanOrEqual(8);
});

test("chat theme switches directly and survives reload @smoke", async ({ page }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "切换到浅色模式" }).click();
  await page.getByRole("button", { name: "切换到深色模式" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "theme_mode")?.value)
    .toBe("dark");
  await page.reload();
  await page.getByRole("button", { name: "切换侧栏" }).click();
  await page.getByRole("button", { name: "切换到浅色模式" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("the Ocean background survives navigation into chat @smoke", async ({ page }) => {
  await page.goto("/");
  const scene = page.locator('[aria-hidden="true"] > div:has(canvas)');
  await expect(scene).toBeVisible();
  await scene.evaluate((el) => el.setAttribute("data-original", "true"));
  await page.getByRole("link", { name: "开始对话" }).click();
  await expect(page.getByLabel("你的问题")).toBeVisible();
  await expect(scene).toHaveAttribute("data-original", "true");
  await expect(page.getByRole("button", { name: "切换到浅色模式" })).toBeVisible();
});
