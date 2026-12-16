import { z } from "zod";

import { requireAuth } from "@/lib/jwt";
import {
  deleteEmbeddingConfig,
  getEmbeddingConfig,
  getEnvEmbeddingConfig,
  resolveEmbeddingConfig,
  upsertEmbeddingConfig,
  type ResolvedEmbeddingConfig,
} from "@/services/embeddingConfigService";
import { embed } from "@/services/knowledge";
import {
  EMBEDDING_DIMENSIONS,
  buildAuthToken,
  buildEmbeddingIndexKey,
  maskEmbeddingConfig,
  normalizeBaseUrl,
} from "@/types/embedding-config";

const upsertSchema = z.object({
  provider: z.enum(["glm", "siliconflow", "dashscope", "openai", "custom"]),
  baseUrl: z.string().trim().url("请输入有效的 Base URL"),
  apiKey: z.string().optional(),
  apiSecret: z.string().nullable().optional(),
  model: z.string().trim().min(1, "请输入模型名称").max(120),
  minScore: z.number().min(0).max(1).optional(),
  isActive: z.boolean().optional(),
});

const toggleSchema = z.object({
  isActive: z.boolean(),
});

async function requireSuperAdmin() {
  const user = await requireAuth().catch(() => null);
  if (user?.userType !== "admin") {
    return Response.json({ error: "仅超级管理员可管理向量模型配置" }, { status: user ? 403 : 401 });
  }
  return null;
}

async function buildStatusPayload() {
  const [config, active] = await Promise.all([getEmbeddingConfig(), resolveEmbeddingConfig()]);
  return {
    config: config ? maskEmbeddingConfig(config) : null,
    active: active
      ? {
          source: active.source,
          provider: active.provider,
          baseURL: active.baseURL,
          model: active.model,
          minScore: active.minScore,
          dimensions: active.dimensions,
        }
      : null,
    hasEnvFallback: Boolean(getEnvEmbeddingConfig()),
  };
}

async function resolveTestableConfig(): Promise<ResolvedEmbeddingConfig | null> {
  const active = await resolveEmbeddingConfig();
  if (active) return active;

  const saved = await getEmbeddingConfig();
  if (!saved) return null;

  const baseURL = normalizeBaseUrl(saved.baseUrl);
  const model = saved.model.trim();
  if (!baseURL || !model) return null;

  return {
    provider: saved.provider,
    baseURL,
    apiKey: buildAuthToken(saved.apiKey, saved.apiSecret),
    model,
    minScore: saved.minScore,
    dimensions: EMBEDDING_DIMENSIONS,
    indexKey: buildEmbeddingIndexKey(baseURL, model),
    source: "db",
  };
}

export async function GET() {
  const denied = await requireSuperAdmin();
  if (denied) return denied;

  try {
    return Response.json(await buildStatusPayload(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "读取向量模型配置失败，请检查数据库迁移是否已执行。" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = await requireSuperAdmin();
  if (denied) return denied;

  try {
    const raw: unknown = await request.json().catch(() => null);
    const fullParsed = upsertSchema.safeParse(raw);

    if (fullParsed.success) {
      await upsertEmbeddingConfig(fullParsed.data);
      return Response.json(await buildStatusPayload(), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const toggleParsed = toggleSchema.safeParse(raw);
    if (toggleParsed.success) {
      const existing = await getEmbeddingConfig();
      if (!existing) {
        return Response.json({ error: "尚未保存配置，无法切换启用状态" }, { status: 400 });
      }
      await upsertEmbeddingConfig({
        provider: existing.provider,
        baseUrl: existing.baseUrl,
        model: existing.model,
        minScore: existing.minScore,
        isActive: toggleParsed.data.isActive,
      });
      return Response.json(await buildStatusPayload(), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const firstIssue = fullParsed.error.issues[0]?.message ?? "向量模型配置参数无效";
    return Response.json({ error: firstIssue }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "保存向量模型配置失败";
    const status = message.includes("API Key") ? 400 : 500;
    return Response.json({ error: message }, { status });
  }
}

export async function DELETE() {
  const denied = await requireSuperAdmin();
  if (denied) return denied;

  try {
    await deleteEmbeddingConfig();
    return Response.json(await buildStatusPayload(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "清空向量模型配置失败" }, { status: 500 });
  }
}

export async function POST() {
  const denied = await requireSuperAdmin();
  if (denied) return denied;

  try {
    const target = await resolveTestableConfig();
    if (!target) {
      return Response.json({ ok: false, message: "尚未配置向量模型，请先保存配置或设置环境变量" });
    }

    const [vector] = await embed(["ping"], target);
    return Response.json({
      ok: true,
      message: `连接正常 · 模型 ${target.model} 输出 ${vector.length} 维向量\nPOST ${target.baseURL}/embeddings → 200`,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "连接测试失败";
    return Response.json({ ok: false, message: detail });
  }
}
