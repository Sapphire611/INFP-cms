import { randomUUID } from "node:crypto";

import { EMBEDDING_DIMENSIONS } from "@/types/embedding-config";

import { resolveEmbeddingConfig, type ResolvedEmbeddingConfig } from "./embeddingConfigService";
import {
  changeDocument,
  documents,
  matchKnowledgeChunks,
  replaceDocumentChunks,
  saveDocumentWithChunks,
  type KnowledgeChunkRecord,
  type KnowledgeDocument,
} from "./knowledge-storage";

export { changeDocument };

export interface DocumentChunkInput {
  content: string;
  metadata?: Record<string, unknown>;
}

interface EmbeddingApiItem {
  index: number;
  embedding: number[];
}

function findSplitEnd(head: string): number {
  const headingBreak = head.lastIndexOf("\n#");
  if (headingBreak >= 150) return headingBreak;

  const paragraphBreak = head.lastIndexOf("\n\n");
  if (paragraphBreak >= 200) return paragraphBreak + 2;

  const sentenceBreak =
    Math.max(head.lastIndexOf("\n"), head.lastIndexOf("。"), head.lastIndexOf("！"), head.lastIndexOf("？")) + 1;
  if (sentenceBreak >= 250) return sentenceBreak;

  return /[\uD800-\uDBFF]$/.test(head) ? 599 : 600;
}

export function splitText(text: string): string[] {
  const chunks: string[] = [];
  let rest = text.replace(/\r\n?/g, "\n").trim();
  while (rest.length > 600) {
    const end = findSplitEnd(rest.slice(0, 600));
    const piece = rest.slice(0, end).trim();
    if (piece) chunks.push(piece);
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function buildMarkdownChunks(text: string): DocumentChunkInput[] {
  const parts = splitText(text);
  let activeHeading = "";
  return parts.map((content) => {
    const headings = Array.from(content.matchAll(/^#{1,6}\s+(.+)$/gm), (match) => match[1].trim());
    const firstHeading = headings.at(0);
    const lastHeading = headings.at(-1);
    const section = firstHeading ?? (activeHeading ? activeHeading : undefined);
    if (lastHeading) activeHeading = lastHeading;
    return {
      content,
      metadata: section ? { heading: section } : {},
    };
  });
}

async function requestEmbeddingBatch(
  batch: string[],
  config: ResolvedEmbeddingConfig,
  includeDimensions: boolean,
): Promise<Response> {
  const url = `${config.baseURL}/embeddings`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const body = includeDimensions
    ? { model: config.model, input: batch, dimensions: EMBEDDING_DIMENSIONS }
    : { model: config.model, input: batch };

  return fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
}

function normalizeVector(raw: number[]): number[] {
  if (!Array.isArray(raw) || !raw.length || !raw.every(Number.isFinite)) {
    throw new Error("向量服务返回了无效数值");
  }
  if (raw.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `向量维度不匹配：期望 ${EMBEDDING_DIMENSIONS} 维，实际返回 ${raw.length} 维，请更换支持 1024 维的模型`,
    );
  }
  const norm = Math.hypot(...raw);
  if (!norm) throw new Error("向量服务返回了零向量");
  return raw.map((x) => x / norm);
}

function parseBatchVectors(items: EmbeddingApiItem[] | undefined, expectedLength: number): number[][] {
  if (!Array.isArray(items) || items.length !== expectedLength) {
    throw new Error("向量服务返回的条数不完整");
  }
  return [...items]
    .sort((a, b) => a.index - b.index)
    .map((item, expectedIndex) => {
      if (item.index !== expectedIndex) throw new Error("向量服务返回的索引顺序异常");
      return normalizeVector(item.embedding);
    });
}

export async function embed(input: string[], config?: ResolvedEmbeddingConfig | null): Promise<number[][]> {
  const activeConfig = config ?? (await resolveEmbeddingConfig());
  if (!activeConfig) throw new Error("未配置向量模型");

  const vectors: number[][] = [];
  for (let i = 0; i < input.length; i += 16) {
    const batch = input.slice(i, i + 16);
    let response = await requestEmbeddingBatch(batch, activeConfig, true);
    if (response.status === 400) {
      response = await requestEmbeddingBatch(batch, activeConfig, false);
    }
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).trim().slice(0, 200);
      throw new Error(`Embedding 请求失败（HTTP ${response.status}）${detail ? `: ${detail}` : ""}`);
    }
    const payload = (await response.json()) as { data?: EmbeddingApiItem[] };
    vectors.push(...parseBatchVectors(payload.data, batch.length));
  }
  return vectors;
}

function toChunkRecords(
  inputs: DocumentChunkInput[],
  vectors: number[][] | null,
  modelKey: string | null,
): KnowledgeChunkRecord[] {
  return inputs.map((item, idx) => ({
    chunkIndex: idx + 1,
    content: item.content,
    metadata: item.metadata ?? {},
    embedding: vectors?.at(idx) ?? null,
    embeddingModel: vectors ? modelKey : null,
  }));
}

export async function addDocument(title: string, text: string, customChunks?: DocumentChunkInput[]) {
  const chunkInputs = customChunks ?? buildMarkdownChunks(text);
  const config = await resolveEmbeddingConfig();
  const vectors = config
    ? await embed(
        chunkInputs.map((c) => c.content),
        config,
      )
    : null;
  const modelKey = config?.indexKey ?? null;

  const doc: KnowledgeDocument = {
    id: randomUUID(),
    title,
    chunks: chunkInputs.map((c) => c.content),
    model: modelKey,
    published: false,
  };
  await saveDocumentWithChunks(doc, toChunkRecords(chunkInputs, vectors, modelKey));
  return doc.id;
}

export async function reindexDocuments(id?: string): Promise<{ updated: number }> {
  const config = await resolveEmbeddingConfig();
  if (!config) throw new Error("请先配置并启用向量模型");

  const allDocs = await documents(false);
  const targets = id ? allDocs.filter((doc) => doc.id === id) : allDocs.filter((doc) => doc.model !== config.indexKey);
  if (id && !targets.length) throw new Error("未找到指定文档");

  for (const doc of targets) {
    const vectors = await embed(doc.chunks, config);
    const chunkInputs: DocumentChunkInput[] = doc.chunks.map((content) => ({ content }));
    await replaceDocumentChunks(doc.id, config.indexKey, toChunkRecords(chunkInputs, vectors, config.indexKey));
  }
  return { updated: targets.length };
}

export async function listDocuments() {
  const [config, allDocs] = await Promise.all([resolveEmbeddingConfig(), documents(false)]);
  return {
    model: config?.model ?? null,
    source: config?.source ?? null,
    documents: allDocs.map(({ id, title, chunks, published, model: version }) => ({
      id,
      title,
      count: chunks.length,
      published,
      current: config ? version === config.indexKey : true,
    })),
  };
}

// 中文用相邻双字，英文按单词。只匹配有区分度的词。
function terms(text: string) {
  const tokens = new Set<string>();
  for (const word of text.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9]+/gu) ?? []) {
    if (/^[a-z0-9]/.test(word)) tokens.add(word);
    else for (let i = 1; i < word.length; i++) tokens.add(word.slice(i - 1, i + 1));
  }
  for (const stop of [
    "什么",
    "哪些",
    "你的",
    "你有",
    "你是",
    "你会",
    "有什",
    "介绍",
    "一下",
    "自己",
    "我的",
    "一个",
    "可以",
    "怎么",
    "如何",
    "the",
    "you",
    "your",
    "what",
    "are",
    "is",
    "a",
  ])
    tokens.delete(stop);
  return tokens;
}

function keywordSearch(docs: KnowledgeDocument[], question: string) {
  const words = terms(question);
  return docs
    .flatMap((doc) =>
      doc.chunks.map((text, i) => {
        const tokens = terms(text);
        const score = [...words].filter((w) => tokens.has(w)).length / Math.sqrt(Math.max(1, tokens.size));
        return { id: doc.id, title: doc.title, part: i + 1, text, score };
      }),
    )
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export async function searchKnowledge(question: string) {
  const docs = await documents(true);
  if (!docs.length) return { mode: "empty", hits: [] };

  const config = await resolveEmbeddingConfig();
  const canUseSemantic = Boolean(config) && docs.every((d) => d.model === config?.indexKey);

  if (canUseSemantic && config) {
    try {
      const [queryVector] = await embed([question], config);
      const hits = await matchKnowledgeChunks(queryVector, config.indexKey, config.minScore, 3);
      return { mode: "semantic", hits };
    } catch (err) {
      console.error("pgvector 检索异常，自动回退关键词检索:", err);
    }
  }

  return { mode: "keyword", hits: keywordSearch(docs, question) };
}
