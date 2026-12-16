/** @jest-environment node */ // eslint-disable-line unicorn/filename-case
import { DELETE, GET, POST, PUT } from "../../app/api/knowledge/embedding/route";
import { requireAuth } from "../../lib/jwt";
import { resolveEmbeddingConfig } from "../../services/embeddingConfigService";
import { mockQueryBuilder, mockResolve } from "../helpers/supabase-mock";

// eslint-disable-next-line no-var
var mockClient: {
  from: jest.Mock;
};

jest.mock("@supabase/supabase-js", () => {
  mockClient = {
    from: jest.fn(),
  };
  return { createClient: jest.fn(() => mockClient) };
});

jest.mock("../../lib/jwt", () => ({ requireAuth: jest.fn() }));

interface StoredEmbeddingRow {
  id: string;
  provider: string;
  base_url: string;
  api_key: string;
  api_secret: string | null;
  model: string;
  min_score: number;
  is_active: boolean;
  updated_at: string;
}

let storedRow: StoredEmbeddingRow | null = null;
const originalEnv = process.env;

function wireEmbeddingTableMock() {
  mockClient.from.mockImplementation(() => {
    const builder = mockQueryBuilder();
    builder.single.mockImplementation(() =>
      Promise.resolve(
        storedRow ? { data: storedRow, error: null } : { data: null, error: { code: "PGRST116", message: "no rows" } },
      ),
    );
    builder.upsert = jest.fn((payload: StoredEmbeddingRow) => {
      storedRow = { ...payload };
      return builder;
    });
    builder.delete.mockImplementation(() => {
      const delBuilder = mockQueryBuilder();
      delBuilder.eq.mockImplementation(() => {
        storedRow = null;
        return Promise.resolve({ data: null, error: null });
      });
      return delBuilder;
    });
    mockResolve(builder, storedRow);
    return builder;
  });
}

function makeVector(dim: number, hotIndex = 0): number[] {
  return Array.from({ length: dim }, (_, idx) => (idx === hotIndex ? 3 : 0));
}

beforeEach(() => {
  storedRow = null;
  jest.clearAllMocks();
  wireEmbeddingTableMock();
  process.env = {
    ...originalEnv,
    RAG_EMBEDDING_BASE_URL: "",
    RAG_EMBEDDING_MODEL: "",
    RAG_EMBEDDING_API_KEY: "",
    RAG_MIN_SCORE: "0.4",
  };
  (requireAuth as jest.Mock).mockResolvedValue({ userType: "admin" });
});

afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

const jsonRequest = (method: string, body?: object) =>
  new Request("http://localhost/api/knowledge/embedding", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

test("rejects unauthenticated (401) and non-admin users (403) across all methods", async () => {
  (requireAuth as jest.Mock).mockRejectedValueOnce(new Error("Unauthorized"));
  expect((await GET()).status).toBe(401);

  (requireAuth as jest.Mock).mockResolvedValue({ userType: "user" });
  expect((await GET()).status).toBe(403);
  expect(
    (
      await PUT(
        jsonRequest("PUT", {
          provider: "siliconflow",
          baseUrl: "https://api.siliconflow.cn/v1",
          apiKey: "ghp_key_123456",
          model: "BAAI/bge-m3",
        }),
      )
    ).status,
  ).toBe(403);
  expect((await POST()).status).toBe(403);
  expect((await DELETE()).status).toBe(403);
});

test("DB config masks secrets, preserves blank key on edit, overrides ENV, and falls back when disabled or deleted", async () => {
  process.env.RAG_EMBEDDING_BASE_URL = "https://env.example/v1";
  process.env.RAG_EMBEDDING_MODEL = "ghp_env_bge";
  process.env.RAG_EMBEDDING_API_KEY = "ghp_env_secret_0001";
  process.env.RAG_MIN_SCORE = "0.45";

  const initial = await (await GET()).json();
  expect(initial.config).toBeNull();
  expect(initial.active).toMatchObject({
    source: "env",
    model: "ghp_env_bge",
    minScore: 0.45,
    dimensions: 1024,
  });

  const saveRes = await PUT(
    jsonRequest("PUT", {
      provider: "glm",
      baseUrl: "https://open.bigmodel.cn/api/paas/v4/",
      apiKey: "ghp_glm_key_8899",
      apiSecret: "ghp_glm_sec_7766",
      model: "embedding-3",
      minScore: 0.5,
      isActive: true,
    }),
  );
  expect(saveRes.status).toBe(200);
  const savedBody = await saveRes.json();
  expect(savedBody.config.apiKey).toBe("****8899");
  expect(savedBody.config.apiSecret).toBe("****7766");
  expect(JSON.stringify(savedBody)).not.toContain("ghp_glm_key_8899");
  expect(JSON.stringify(savedBody)).not.toContain("ghp_glm_sec_7766");
  expect(savedBody.active).toMatchObject({
    source: "db",
    provider: "glm",
    baseURL: "https://open.bigmodel.cn/api/paas/v4",
    model: "embedding-3",
    minScore: 0.5,
  });

  const resolvedDb = await resolveEmbeddingConfig();
  expect(resolvedDb?.apiKey).toBe("ghp_glm_key_8899.ghp_glm_sec_7766");

  const editRes = await PUT(
    jsonRequest("PUT", {
      provider: "glm",
      baseUrl: "https://open.bigmodel.cn/api/paas/v4",
      apiKey: "",
      model: "ghp_embedding_3_v2",
      minScore: 0.55,
      isActive: true,
    }),
  );
  expect(editRes.status).toBe(200);
  expect((await resolveEmbeddingConfig())?.apiKey).toBe("ghp_glm_key_8899.ghp_glm_sec_7766");
  expect((await resolveEmbeddingConfig())?.model).toBe("ghp_embedding_3_v2");

  const disableRes = await PUT(jsonRequest("PUT", { isActive: false }));
  expect(disableRes.status).toBe(200);
  const disabledBody = await disableRes.json();
  expect(disabledBody.config.isActive).toBe(false);
  expect(disabledBody.active).toMatchObject({ source: "env", model: "ghp_env_bge" });

  process.env.RAG_EMBEDDING_MODEL = "";
  const delRes = await DELETE();
  expect(delRes.status).toBe(200);
  const delBody = await delRes.json();
  expect(delBody.config).toBeNull();
  expect(delBody.active).toBeNull();
});

test("connection test validates 1024-dim output and reports mismatch for 1536-dim legacy models", async () => {
  await PUT(
    jsonRequest("PUT", {
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "ghp_openai_1234",
      model: "text-embedding-3-small",
    }),
  );

  const fetchMock = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: makeVector(1024, 2) }] }))
    .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: makeVector(1536, 0) }] }));

  const okBody = await (await POST()).json();
  expect(okBody.ok).toBe(true);
  expect(okBody.message).toContain("1024 维");

  const badBody = await (await POST()).json();
  expect(badBody.ok).toBe(false);
  expect(badBody.message).toContain("1024 维");
  expect(badBody.message).toContain("1536 维");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
