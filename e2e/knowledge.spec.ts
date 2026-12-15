import { test, expect } from "@playwright/test";

test("anonymous visitors can ask and inspect a source @smoke", async ({ page }) => {
  await page.route("**/api/ask", async (route) => {
    const frames = [
      { type: "sources", mode: "semantic", hits: [{ title: "ghp_profile", part: 1, text: "我喜欢打羽毛球。" }] },
      { type: "text", content: "我的爱好" },
      { type: "text", content: "是羽毛球。[1]" },
      { type: "done" },
    ];
    await route.fulfill({
      contentType: "text/event-stream",
      body: frames.map((frame) => "data: " + JSON.stringify(frame) + "\n\n").join(""),
    });
  });
  await page.goto("/ask");
  await expect(page).toHaveURL(/\/chat$/);
  await page.getByLabel("你的问题").fill("业余爱好是什么？");
  await page.getByRole("button", { name: "提问", exact: true }).click();
  await expect(page.getByText("我的爱好是羽毛球。[1]")).toBeVisible();
  await page.getByText(/ghp_profile/).click();
  await expect(page.getByText("我喜欢打羽毛球。")).toBeVisible();
});

test("mobile visitors can switch intent without exposing private chat @smoke", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/chat");
  const input = page.getByLabel("你的问题");
  await input.fill("你能帮我写代码吗？");
  await expect(page.getByText("登录使用通用 AI")).toBeVisible();
  await expect(page.getByRole("button", { name: "提问", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "自动", exact: true }).click();
  await page.getByRole("button", { name: "问作者", exact: true }).last().click();
  await expect(page.getByText(/将根据 Sapphire611/)).toBeVisible();
  await page.getByRole("button", { name: "打开菜单" }).click();
  await page.locator("aside").getByText("你的教育背景是什么？").click();
  await expect(input).toHaveValue("你的教育背景是什么？");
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
