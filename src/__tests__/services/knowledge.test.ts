/** @jest-environment node */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { streamText } from "ai";

import { POST as ask } from "../../app/api/ask/route";
import { GET, POST as manage } from "../../app/api/knowledge/route";
import { requireAuth } from "../../lib/jwt";
import { authorAnswer } from "../../services/author-answer";
import { splitText, searchKnowledge } from "../../services/knowledge";

jest.mock("../../lib/jwt", () => ({ requireAuth: jest.fn() }));
jest.mock("ai", () => ({ streamText: jest.fn() }));
jest.mock("../../lib/ai-client", () => ({ createModelClient: () => ({ chat: () => ({}) }) }));
jest.mock("../../services/aiProviderService", () => ({ resolveApiConfig: async () => ({}) }));

const originalEnv = process.env;
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "ghp_rag_"));
  process.env = {
    ...originalEnv,
    RAG_DATA_DIR: directory,
    RAG_EMBEDDING_MODEL: "",
    RAG_MIN_SCORE: "0.4",
    RAG_EMBEDDING_API_KEY: "",
  };
  (requireAuth as jest.Mock).mockResolvedValue({ userType: "admin" });
});
afterEach(async () => {
  process.env = originalEnv;
  jest.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});
const request = (data: object) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(data) });
const add = async (text: string) => {
  const res = await manage(request({ action: "add", title: "ghp_profile", text }));
  return (await res.json()).documents[0].id;
};
const action = (id: string, action: string, published = false) => manage(request({ action, id, published }));

test("only administrators can list or change documents", async () => {
  (requireAuth as jest.Mock).mockRejectedValueOnce(new Error());
  expect((await GET()).status).toBe(401);
  (requireAuth as jest.Mock).mockResolvedValue({ userType: "user" });
  expect((await GET()).status).toBe(403);
  expect((await manage(request({ action: "add", title: "ghp_test", text: "不可写入" }))).status).toBe(403);
});
test("draft, publish, public SSE, withdraw and delete", async () => {
  const id = await add("我擅长 React 和 TypeScript。");
  expect((await searchKnowledge("React")).hits).toEqual([]);
  expect((await action(id, "publish")).status).toBe(200);
  await add("React 私密资料");
  const output = await (await ask(request({ question: "你擅长 React 吗？" }))).text();
  expect(output).toContain("TypeScript");
  expect(output).not.toContain("私密");
  expect(output).toContain("公开资料摘录");
  expect(streamText).not.toHaveBeenCalled();
  expect(output).toContain('"type":"done"');
  expect((await action(id, "hide", true)).status).toBe(200);
  expect((await searchKnowledge("React")).hits).toEqual([]);
  expect((await action(id, "delete")).status).toBe(200);
  expect((await (await GET()).json()).documents).toHaveLength(1);
});
test("no matching text skips generation and generation failure returns source", async () => {
  await action(await add("我喜欢摄影"), "publish");
  expect(await (await ask(request({ question: "你有哪些项目？" }))).text()).toContain("没有找到");
  expect(streamText).not.toHaveBeenCalled();
  (streamText as jest.Mock).mockImplementationOnce(() => {
    throw new Error("provider error");
  });
  expect(await authorAnswer(request({}), "摄影", "", "ai").text()).toContain("暂时无法生成");
  (streamText as jest.Mock).mockReturnValueOnce({ stream: [{ type: "text-delta", text: "我的回答 [1]" }] });
  expect(await authorAnswer(request({}), "摄影", "", "ai").text()).toContain("我的回答 [1]");
});
test("semantic retrieval maps shuffled embeddings and filters unrelated chunks", async () => {
  process.env.RAG_EMBEDDING_MODEL = "ghp_demo";
  process.env.RAG_EMBEDDING_BASE_URL = "http://localhost/v1";
  const fetchMock = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        data: [
          { index: 1, embedding: [0, 4] },
          { index: 0, embedding: [2, 0] },
        ],
      }),
    )
    .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: [0, 3] }] }));
  await action(await add("项目".repeat(300) + "我爱打羽毛球"), "publish");
  const guest = await (await ask(request({ question: "羽毛球", mode: "ai" }))).text();
  expect(guest).toContain('"mode":"keyword"');
  expect(guest).toContain("我爱打羽毛球 [1]");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(streamText).not.toHaveBeenCalled();
  const result = await searchKnowledge("业余爱好");
  expect(result.mode).toBe("semantic");
  expect(result.hits.map((h) => h.text)).toEqual(["我爱打羽毛球"]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
test("rejects invalid content and preserves Unicode in long text", async () => {
  expect((await manage(request({ action: "add", title: "ghp_test", text: " " }))).status).toBe(400);
  expect((await ask(request({ question: "a".repeat(501) }))).status).toBe(400);
  const text = "a".repeat(599) + "🎨";
  expect(splitText(text)).toEqual(["a".repeat(599), "🎨"]);
});

test("author name replies exclude unrelated matches and draft identity fields", async () => {
  await action(await add("项目要求实名认证，填写真实姓名。"), "publish");
  await add("真实姓名：ghp_private");
  const output = await (await ask(request({ question: "你真名叫啥？" }))).text();
  expect(output).toContain("没有注明真名");
  expect(output).not.toContain("ghp_private");
  expect(streamText).not.toHaveBeenCalled();
});
