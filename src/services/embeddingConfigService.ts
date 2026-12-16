/* eslint-disable unicorn/filename-case */
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  EMBEDDING_DIMENSIONS,
  buildAuthToken,
  buildEmbeddingIndexKey,
  isEmbeddingProviderKind,
  normalizeBaseUrl,
  type EmbeddingConfig,
  type EmbeddingProviderKind,
} from "@/types/embedding-config";

const TABLE = "embedding_configs";
const DEFAULT_ID = "default";
const COLUMNS = "id, provider, base_url, api_key, api_secret, model, min_score, is_active, updated_at";

interface EmbeddingConfigRow {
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

export interface EmbeddingConfigInput {
  provider: EmbeddingProviderKind;
  baseUrl: string;
  apiKey?: string;
  apiSecret?: string | null;
  model: string;
  minScore?: number;
  isActive?: boolean;
}

export interface ResolvedEmbeddingConfig {
  provider: EmbeddingProviderKind | "env";
  baseURL: string;
  apiKey: string;
  model: string;
  minScore: number;
  dimensions: typeof EMBEDDING_DIMENSIONS;
  indexKey: string;
  source: "db" | "env";
}

function clampScore(value: number | undefined, fallback = 0.4): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function transform(row: EmbeddingConfigRow): EmbeddingConfig {
  return {
    id: row.id,
    provider: isEmbeddingProviderKind(row.provider) ? row.provider : "custom",
    baseUrl: row.base_url,
    apiKey: row.api_key,
    apiSecret: row.api_secret,
    model: row.model,
    minScore: clampScore(Number(row.min_score)),
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

export async function getEmbeddingConfig(): Promise<EmbeddingConfig | null> {
  const { data, error } = await supabaseAdmin
    .from(TABLE)
    .select(COLUMNS)
    .eq("id", DEFAULT_ID)
    .single<EmbeddingConfigRow>();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw error;
  }

  return transform(data);
}

function resolveNextApiKey(input: EmbeddingConfigInput, existing: EmbeddingConfig | null): string {
  const trimmedKey = input.apiKey?.trim() ?? "";
  if (trimmedKey) return trimmedKey;
  if (existing) return existing.apiKey;
  if (input.provider === "custom") return "";
  throw new Error("首次配置必须填写 API Key");
}

function resolveNextSecret(
  inputSecret: string | null | undefined,
  existingSecret: string | null | undefined,
): string | null {
  if (inputSecret === undefined) return existingSecret ?? null;
  const trimmed = inputSecret ? inputSecret.trim() : "";
  return trimmed ? trimmed : null;
}

function buildUpsertPayload(input: EmbeddingConfigInput, existing: EmbeddingConfig | null) {
  return {
    id: DEFAULT_ID,
    provider: input.provider,
    base_url: normalizeBaseUrl(input.baseUrl),
    api_key: resolveNextApiKey(input, existing),
    api_secret: resolveNextSecret(input.apiSecret, existing?.apiSecret),
    model: input.model.trim(),
    min_score: clampScore(input.minScore, existing?.minScore ?? 0.4),
    is_active: input.isActive ?? existing?.isActive ?? true,
    updated_at: new Date().toISOString(),
  };
}

export async function upsertEmbeddingConfig(input: EmbeddingConfigInput): Promise<EmbeddingConfig> {
  const existing = await getEmbeddingConfig();
  const payload = buildUpsertPayload(input, existing);

  const { data, error } = await supabaseAdmin
    .from(TABLE)
    .upsert(payload, { onConflict: "id" })
    .select(COLUMNS)
    .single<EmbeddingConfigRow>();

  if (error) throw error;
  return transform(data);
}

export async function deleteEmbeddingConfig(): Promise<void> {
  const { error } = await supabaseAdmin.from(TABLE).delete().eq("id", DEFAULT_ID);
  if (error) throw error;
}

export function getEnvEmbeddingConfig(): ResolvedEmbeddingConfig | null {
  const rawBase = process.env.RAG_EMBEDDING_BASE_URL ?? "";
  const rawModel = process.env.RAG_EMBEDDING_MODEL ?? "";
  const baseURL = normalizeBaseUrl(rawBase);
  const model = rawModel.trim();

  if (!baseURL || !model) return null;

  const apiKey = (process.env.RAG_EMBEDDING_API_KEY ?? "").trim();
  const parsedScore = Number(process.env.RAG_MIN_SCORE ?? "0.4");
  const minScore = clampScore(parsedScore, 0.4);

  return {
    provider: "env",
    baseURL,
    apiKey,
    model,
    minScore,
    dimensions: EMBEDDING_DIMENSIONS,
    indexKey: buildEmbeddingIndexKey(baseURL, model),
    source: "env",
  };
}

function toActiveResolvedConfig(dbConfig: EmbeddingConfig): ResolvedEmbeddingConfig | null {
  if (!dbConfig.isActive) return null;
  const baseURL = normalizeBaseUrl(dbConfig.baseUrl);
  const model = dbConfig.model.trim();
  if (!baseURL || !model) return null;

  return {
    provider: dbConfig.provider,
    baseURL,
    apiKey: buildAuthToken(dbConfig.apiKey, dbConfig.apiSecret),
    model,
    minScore: dbConfig.minScore,
    dimensions: EMBEDDING_DIMENSIONS,
    indexKey: buildEmbeddingIndexKey(baseURL, model),
    source: "db",
  };
}

export async function resolveEmbeddingConfig(): Promise<ResolvedEmbeddingConfig | null> {
  try {
    const dbConfig = await getEmbeddingConfig();
    const resolved = dbConfig ? toActiveResolvedConfig(dbConfig) : null;
    if (resolved) return resolved;
  } catch (err) {
    console.error("读取 Embedding 数据库配置失败，尝试回退环境变量:", err);
  }

  return getEnvEmbeddingConfig();
}
