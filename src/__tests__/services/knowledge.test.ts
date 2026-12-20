/** @jest-environment node */
import { streamText } from "ai";

import { POST as ask } from "../../app/api/ask/route";
import { GET, POST as manage } from "../../app/api/knowledge/route";
import { requireAuth } from "../../lib/jwt";
import { authorAnswer } from "../../services/author-answer";
import { buildMarkdownChunks, searchKnowledge, splitText } from "../../services/knowledge";
import {
  documents,
  type KnowledgeChunkRecord,
  type KnowledgeDocument,
  type MatchedKnowledgeChunk,
} from "../../services/knowledge-storage";

const mockRows = new Map<string, KnowledgeDocument>();
const mockChunks = new Map<string, KnowledgeChunkRecord[]>();

function cosine(a: number[], b: number[]): number {
  return a.reduce((sum, x, idx) => sum + x * (b.at(idx) ?? 0), 0);
}

jest.mock("../../services/knowledge-storage", () => ({
  documents: jest.fn((publicOnly: boolean) => [...mockRows.values()].filter((row) => !publicOnly || row.published)),
  saveDocumentWithChunks: async (doc: KnowledgeDocument, chunks: KnowledgeChunkRecord[]) => {
    mockRows.set(doc.id, doc);
    mockChunks.set(doc.id, chunks);
  },
  replaceDocumentChunks: async (docId: string, modelKey: string, chunks: KnowledgeChunkRecord[]) => {
    const doc = mockRows.get(docId);
    if (doc) doc.model = modelKey;
    mockChunks.set(
      docId,
      chunks.map((c) => ({ ...c, embeddingModel: modelKey })),
    );
  },
  matchKnowledgeChunks: jest.fn(
    async (
      queryVector: number[],
      targetModel: string,
      minScore: number,
      limit = 3,
    ): Promise<MatchedKnowledgeChunk[]> => {
      const hits: MatchedKnowledgeChunk[] = [];
      for (const doc of mockRows.values()) {
        if (!doc.published) continue;
        for (const chunk of mockChunks.get(doc.id) ?? []) {
          if (!chunk.embedding || chunk.embeddingModel !== targetModel) continue;
          const score = cosine(queryVector, chunk.embedding);
          if (score >= minScore) {
            hits.push({
              id: doc.id,
              title: doc.title,
              part: chunk.chunkIndex,
              text: chunk.content,
              score,
            });
          }
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, limit);
    },
  ),
  changeDocument: async (id: string, action: string) => {
    if (action === "delete") {
      mockRows.delete(id);
      mockChunks.delete(id);
    } else {
      mockRows.get(id)!.published = action === "publish";
    }
  },
}));

jest.mock("../../services/embeddingConfigService", () => {
  const actual = jest.requireActual("../../services/embeddingConfigService");
  return {
    ...actual,
    getEmbeddingConfig: jest.fn(async () => null),
    resolveEmbeddingConfig: jest.fn(async () => actual.getEnvEmbeddingConfig()),
  };
});

jest.mock("../../lib/jwt", () => ({ requireAuth: jest.fn() }));
jest.mock("ai", () => ({ streamText: jest.fn() }));
jest.mock("../../lib/ai-client", () => ({ createModelClient: () => ({ chat: () => ({}) }) }));
jest.mock("../../services/aiProviderService", () => ({ resolveApiConfig: async () => ({}) }));

function vec1024(hotIndex: number, magnitude = 1): number[] {
  return Array.from({ length: 1024 }, (_, idx) => (idx === hotIndex ? magnitude : 0));
}

const originalEnv = process.env;
beforeEach(() => {
  mockRows.clear();
  mockChunks.clear();
  jest.clearAllMocks();
  process.env = {
    ...originalEnv,
    RAG_EMBEDDING_BASE_URL: "",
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
  const body = await res.json();
  return body.documents.at(-1).id as string;
};
const action = (id: string, act: string, published = false) => manage(request({ action: act, id, published }));

test("only administrators can list, change, or reindex documents", async () => {
  (requireAuth as jest.Mock).mockRejectedValueOnce(new Error());
  expect((await GET()).status).toBe(401);
  (requireAuth as jest.Mock).mockResolvedValue({ userType: "user" });
  expect((await GET()).status).toBe(403);
  expect((await manage(request({ action: "add", title: "ghp_test", text: "不可写入" }))).status).toBe(403);
  expect((await manage(request({ action: "reindex" }))).status).toBe(403);
});

test.each([
  ["你好", "你好呀"],
  ["Hello！", "很高兴认识你"],
  ["1", "收到啦"],
  ["在吗？", "在呢"],
  ["谢谢你", "不客气"],
  ["你好，你的工作经历有哪些？", "深视光拓"],
  ["你喜欢什么颜色？", "这个话题"],
  ["你的工作经历有哪些？", "深视光拓"],
  ["你做过哪些个人项目？", "bigImgPin"],
  ["你的技术栈是什么？", "TypeScript"],
  ["你的教育背景是什么？", "东华大学"],
  ["你是怎么开发 Sapphire Studio 的？", "Next.js"],
])("guest skips storage and gets a static answer: %s", async (question, expected) => {
  await action(await add("ghp_private 工作经历"), "publish");
  jest.mocked(documents).mockClear();
  process.env.RAG_EMBEDDING_MODEL = "ghp_model";
  process.env.RAG_EMBEDDING_BASE_URL = "http://localhost/v1";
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

test("1024-dim pgvector RPC maps shuffled embeddings, retries without dimensions on 400, and filters unrelated chunks", async () => {
  process.env.RAG_EMBEDDING_MODEL = "ghp_bge_m3";
  process.env.RAG_EMBEDDING_BASE_URL = "http://localhost/v1";
  const fetchMock = jest
    .spyOn(global, "fetch")
    // First call returns 400 when `dimensions: 1024` is rejected by a native 1024-dim gateway
    .mockResolvedValueOnce(new Response("unsupported field dimensions", { status: 400 }))
    // Automatic retry without `dimensions` succeeds with 1024-dim vectors
    .mockResolvedValueOnce(
      Response.json({
        data: [
          { index: 1, embedding: vec1024(1, 4) },
          { index: 0, embedding: vec1024(0, 2) },
        ],
      }),
    )
    .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: vec1024(1, 3) }] }));

  await action(await add("项目".repeat(300) + "我爱打羽毛球"), "publish");

  const firstBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
  const retryBody = JSON.parse((fetchMock.mock.calls[1]?.[1] as RequestInit).body as string);
  expect(firstBody.dimensions).toBe(1024);
  expect(retryBody).not.toHaveProperty("dimensions");

  const guest = await (await ask(request({ question: "羽毛球", mode: "ai" }))).text();
  expect(guest).not.toContain('"type":"sources"');
  expect(guest).not.toContain("我爱打羽毛球");
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(streamText).not.toHaveBeenCalled();

  const result = await searchKnowledge("业余爱好");
  expect(result.mode).toBe("semantic");
  expect(result.hits.map((h) => h.text)).toEqual(["我爱打羽毛球"]);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test("legacy unsynced documents fall back to keyword mode until one-click reindex syncs them to 1024-dim pgvector", async () => {
  // Upload while no embedding model is configured
  const id = await add("我平时周末喜欢去户外徒步与露营。");
  await action(id, "publish");

  // Later enable 1024-dim embedding model
  process.env.RAG_EMBEDDING_MODEL = "ghp_embedding_3";
  process.env.RAG_EMBEDDING_BASE_URL = "http://localhost/v1";

  const listBefore = await (await GET()).json();
  expect(listBefore.documents[0].current).toBe(false);

  // Unsynced published doc triggers safe keyword fallback
  const fallbackResult = await searchKnowledge("徒步");
  expect(fallbackResult.mode).toBe("keyword");
  expect(fallbackResult.hits).toHaveLength(1);

  // One-click reindex upgrades existing chunks without re-uploading
  jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: vec1024(7, 5) }] }))
    .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: vec1024(7, 2) }] }));

  const reindexRes = await manage(request({ action: "reindex" }));
  expect(reindexRes.status).toBe(200);
  const listAfter = await reindexRes.json();
  expect(listAfter.documents[0].current).toBe(true);

  // Semantic search now works for synonym query with zero exact keyword overlap
  const semanticResult = await searchKnowledge("大自然旅行活动");
  expect(semanticResult.mode).toBe("semantic");
  expect(semanticResult.hits[0]?.text).toContain("徒步与露营");
});

test("rejects non-1024-dim vectors, invalid content, and preserves Markdown headings & Unicode surrogates", async () => {
  expect((await manage(request({ action: "add", title: "ghp_test", text: " " }))).status).toBe(400);
  expect((await ask(request({ question: "a".repeat(501) }))).status).toBe(400);

  const text = "a".repeat(599) + "🎨";
  expect(splitText(text)).toEqual(["a".repeat(599), "🎨"]);

  const md = `# 个人简介\n\n${"全栈开发经历。".repeat(60)}\n\n## 核心项目\n\n${"Sapphire Studio 知识库向量化。".repeat(15)}`;
  const mdChunks = buildMarkdownChunks(md);
  expect(mdChunks).toHaveLength(2);
  expect(mdChunks[1]?.content.startsWith("## 核心项目")).toBe(true);
  expect(mdChunks[1]?.metadata).toEqual({ heading: "核心项目" });

  process.env.RAG_EMBEDDING_MODEL = "ghp_ada_002";
  process.env.RAG_EMBEDDING_BASE_URL = "http://localhost/v1";
  jest.spyOn(global, "fetch").mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: [1, 0, 0] }] }));
  const badDimRes = await manage(request({ action: "add", title: "ghp_bad_dim", text: "测试非 1024 维报错" }));
  expect(badDimRes.status).toBe(500);
  expect((await badDimRes.json()).error).toContain("1024 维");
});

test("author name replies exclude unrelated matches and draft identity fields", async () => {
  await action(await add("项目要求实名认证，填写真实姓名。"), "publish");
  await add("真实姓名：ghp_private");
  const output = await authorAnswer(request({}), "你真名叫啥？", "", "ai").text();
  expect(output).toContain("没有注明真名");
  expect(output).not.toContain("ghp_private");
  expect(streamText).not.toHaveBeenCalled();
});
