/** @jest-environment node */
import agents from "../../config/agents";
import { tools } from "../../tools";

jest.mock("ai", () => ({ tool: (definition: unknown) => definition }));
jest.mock("cheerio", () => ({}));

test("only search, reading and research are exposed to models", () => {
  expect(Object.keys(tools).sort()).toEqual(["fetchWebPage", "research", "webSearch"]);
});

test.each(agents)("$id uses natural greetings and only advertises current tools", ({ systemPrompt }) => {
  expect(systemPrompt).toContain("不主动介绍功能");
  expect(systemPrompt).not.toMatch(/getWeather|getCurrentTime|calculate|查天气前|计算前/);
  for (const name of Object.keys(tools)) expect(systemPrompt).toContain(name);
});
