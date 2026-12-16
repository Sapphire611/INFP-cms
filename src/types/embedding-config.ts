import { buildAuthToken, maskSecret } from "@/types/ai-provider";

export { buildAuthToken, maskSecret };

export const EMBEDDING_DIMENSIONS = 1024;

export type EmbeddingProviderKind = "glm" | "siliconflow" | "dashscope" | "openai" | "custom";

export interface EmbeddingConfig {
  id: string;
  provider: EmbeddingProviderKind;
  baseUrl: string;
  apiKey: string;
  apiSecret: string | null;
  model: string;
  minScore: number;
  isActive: boolean;
  updatedAt: string;
}

export interface EmbeddingPreset {
  label: string;
  baseUrl: string;
  model: string;
  keyPlaceholder: string;
  secretPlaceholder?: string;
  hint: string;
}

export const EMBEDDING_PROVIDER_KINDS: EmbeddingProviderKind[] = [
  "glm",
  "siliconflow",
  "dashscope",
  "openai",
  "custom",
];

export const EMBEDDING_PRESETS: Record<EmbeddingProviderKind, EmbeddingPreset> = {
  glm: {
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "embedding-3",
    keyPlaceholder: "API Key",
    secretPlaceholder: "Secret（Key 已含 .Secret 时可留空）",
    hint: "智谱 embedding-3 支持 1024 维向量输出",
  },
  siliconflow: {
    label: "硅基流动 SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "BAAI/bge-m3",
    keyPlaceholder: "sk-xxxxxxxx",
    hint: "BAAI/bge-m3 原生输出 1024 维多语种向量",
  },
  dashscope: {
    label: "阿里云百炼 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "text-embedding-v3",
    keyPlaceholder: "sk-xxxxxxxx",
    hint: "百炼 text-embedding-v3 支持 1024 维向量输出",
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "text-embedding-3-small",
    keyPlaceholder: "sk-xxxxxxxx",
    hint: "text-embedding-3-small / large 支持 1024 维（ada-002 固定 1536 维不可用）",
  },
  custom: {
    label: "自定义 OpenAI 兼容接口",
    baseUrl: "",
    model: "",
    keyPlaceholder: "API Key（免鉴权本地服务可留空）",
    hint: "任意兼容 POST /embeddings 且返回 1024 维向量的接口",
  },
};

export function getEmbeddingPreset(kind: EmbeddingProviderKind): EmbeddingPreset {
  switch (kind) {
    case "glm":
      return EMBEDDING_PRESETS.glm;
    case "siliconflow":
      return EMBEDDING_PRESETS.siliconflow;
    case "dashscope":
      return EMBEDDING_PRESETS.dashscope;
    case "openai":
      return EMBEDDING_PRESETS.openai;
    case "custom":
      return EMBEDDING_PRESETS.custom;
  }
}

export function isEmbeddingProviderKind(value: unknown): value is EmbeddingProviderKind {
  return (
    value === "glm" || value === "siliconflow" || value === "dashscope" || value === "openai" || value === "custom"
  );
}

export function maskEmbeddingConfig(config: EmbeddingConfig): EmbeddingConfig {
  return {
    ...config,
    apiKey: maskSecret(config.apiKey),
    apiSecret: config.apiSecret ? maskSecret(config.apiSecret) : null,
  };
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function buildEmbeddingIndexKey(baseURL: string, model: string): string {
  return JSON.stringify([normalizeBaseUrl(baseURL), model.trim(), EMBEDDING_DIMENSIONS]);
}
