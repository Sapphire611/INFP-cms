/** @jest-environment node */
import { streamText } from "ai";

import { POST as ask } from "../../app/api/ask/route";
import { GET, POST as manage } from "../../app/api/knowledge/route";
import { requireAuth } from "../../lib/jwt";
import { authorAnswer } from "../../services/author-answer";
import { splitText, searchKnowledge } from "../../services/knowledge";
import { documents, type KnowledgeDocument } from "../../services/knowledge-storage";

const mockRows = new Map<string, KnowledgeDocument>();
jest.mock("../../services/knowledge-storage", () => ({
  documents: jest.fn((publicOnly: boolean) => [...mockRows.values()].filter((row) => !publicOnly || row.published)),
  saveDocument: async (doc: KnowledgeDocument) => mockRows.set(doc.id, doc),
  changeDocument: async (id: string, action: string) => {
    if (action === "delete") mockRows.delete(id);
    else mockRows.get(id)!.published = action === "publish";
  },
}));
jest.mock("../../lib/jwt", () => ({ requireAuth: jest.fn() }));
jest.mock("ai", () => ({ streamText: jest.fn() }));
jest.mock("../../lib/ai-client", () => ({ createModelClient: () => ({ chat: () => ({}) }) }));
jest.mock("../../services/aiProviderService", () => ({ resolveApiConfig: async () => ({}) }));

const originalEnv = process.env;
beforeEach(() => {
  mockRows.clear();
  jest.clearAllMocks();
  process.env = {
    ...originalEnv,
    RAG_EMBEDDING_MODEL: "",
    RAG_MIN_SCORE: "0.4",
    RAG_EMBEDDING_API_KEY: "",
  };
  (requireAuth as jest.Mock).mockResolvedValue({ userType: "admin" });
});
afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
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
test.each([
  ["你的工作经历有哪些？", "深视光拓"],
  ["你做过哪些个人项目？", "bigImgPin"],
  ["你的技术栈是什么？", "TypeScript"],
  ["你的教育背景是什么？", "东华大学"],
  ["你是怎么开发 Sapphire Studio 的？", "Next.js"],
])("guest skips storage and gets a static answer: %s", async (question, expected) => {
  await action(await add("ghp_private 工作经历"), "publish");
  jest.mocked(documents).mockClear();
  process.env.RAG_EMBEDDING_MODEL = "ghp_model";
  const fetchMock = jest.spyOn(global, "fetch");
  const output = await (await ask(request({ question }))).text();
  expect(output).toContain(expected);
  expect(output).toContain('"type":"done"');
  expect(output).not.toContain("ghp_private");
  expect(documents).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(streamText).not.toHaveBeenCalled();
});

test("draft, publish, signed-in SSE, withdraw and delete", async () => {
  const id = await add("我擅长 React 和 TypeScript。");
  expect((await searchKnowledge("React")).hits).toEqual([]);
  expect((await action(id, "publish")).status).toBe(200);
  await add("React 私密资料");
  const output = await authorAnswer(request({}), "你擅长 React 吗？", "", "ai").text();
  expect(output).toContain("TypeScript");
  expect(output).not.toContain("私密");
  expect(output).toContain('"type":"sources"');
  expect(output).toContain('"type":"done"');
  expect((await action(id, "hide", true)).status).toBe(200);
  expect((await searchKnowledge("React")).hits).toEqual([]);
  expect((await action(id, "delete")).status).toBe(200);
  expect((await (await GET()).json()).documents).toHaveLength(1);
});
test("no matching text skips generation and generation failure returns source", async () => {
  await action(await add("我喜欢摄影"), "publish");
  expect(await authorAnswer(request({}), "你有哪些项目？", "", "ai").text()).toContain("没有找到");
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
  expect(guest).not.toContain('"type":"sources"');
  expect(guest).not.toContain("我爱打羽毛球");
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
  const output = await authorAnswer(request({}), "你真名叫啥？", "", "ai").text();
  expect(output).toContain("没有注明真名");
  expect(output).not.toContain("ghp_private");
  expect(streamText).not.toHaveBeenCalled();
});
