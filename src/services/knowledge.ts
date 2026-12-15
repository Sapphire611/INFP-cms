import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

interface Document {
  id: string;
  title: string;
  chunks: string[];
  model?: string;
  vectors?: number[][];
}

const directory = () => process.env.RAG_DATA_DIR ?? path.join(homedir(), ".sapphire-studio", "knowledge");
const filename = (id: string, published: boolean) =>
  path.join(directory(), id + (published ? ".public.json" : ".draft.json"));
const model = () => process.env.RAG_EMBEDDING_MODEL?.trim();
const endpoint = () => process.env.RAG_EMBEDDING_BASE_URL?.replace(/\/+$/, "");
const indexKey = () => (model() ? JSON.stringify([endpoint(), model()]) : undefined);

export function splitText(text: string) {
  const chunks: string[] = [];
  let rest = text.replace(/\r\n?/g, "\n").trim();
  while (rest.length > 600) {
    const head = rest.slice(0, 600);
    let end =
      Math.max(head.lastIndexOf("\n"), head.lastIndexOf("。"), head.lastIndexOf("！"), head.lastIndexOf("？")) + 1;
    if (end < 250) end = head.match(/[\uD800-\uDBFF]$/) ? 599 : 600;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

async function embed(input: string[]) {
  if (!endpoint() || !model()) throw new Error("Missing embedding config");
  const vectors: number[][] = [];
  for (let i = 0; i < input.length; i += 16) {
    const batch = input.slice(i, i + 16);
    const key = process.env.RAG_EMBEDDING_API_KEY;
    const response = await fetch(endpoint() + "/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) },
      body: JSON.stringify({ model: model(), input: batch }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("Embedding failed");
    const { data } = (await response.json()) as { data: { index: number; embedding: number[] }[] };
    if (data.length !== batch.length) throw new Error("Incomplete embeddings");
    data
      .sort((a, b) => a.index - b.index)
      .forEach(({ index, embedding: v }, n) => {
        if (
          index !== n ||
          !Array.isArray(v) ||
          !v.length ||
          !v.every(Number.isFinite) ||
          (vectors.length && vectors[0].length !== v.length)
        )
          throw new Error("Invalid vector");
        const norm = Math.hypot(...v);
        if (!norm) throw new Error("Zero vector");
        vectors.push(v.map((x) => x / norm));
      });
  }
  return vectors;
}

export async function addDocument(title: string, text: string) {
  const chunks = splitText(text);
  const doc: Document = {
    id: randomUUID(),
    title,
    chunks,
    model: indexKey(),
    vectors: model() ? await embed(chunks) : undefined,
  };
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const temp = path.join(directory(), doc.id + ".tmp");
  await writeFile(temp, JSON.stringify(doc), { mode: 0o600 });
  await rename(temp, filename(doc.id, false));
  return doc.id;
}

export async function changeDocument(id: string, action: "publish" | "hide" | "delete", published: boolean) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid id");
  if (action === "delete") return unlink(filename(id, published));
  return rename(filename(id, action === "hide"), filename(id, action === "publish"));
}

async function documents(publicOnly: boolean) {
  const files = await readdir(directory()).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const docs: (Document & { published: boolean })[] = [];
  for (const file of files.sort()) {
    const published = file.endsWith(".public.json");
    if (!published && (publicOnly || !file.endsWith(".draft.json"))) continue;
    const doc: Document = JSON.parse(await readFile(path.join(directory(), file), "utf8"));
    docs.push({ ...doc, published });
  }
  return docs;
}

export async function listDocuments() {
  return {
    model: model() ?? null,
    documents: (await documents(false)).map(({ id, title, chunks, published, model: version }) => ({
      id,
      title,
      count: chunks.length,
      published,
      current: version === indexKey(),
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

export async function searchKnowledge(question: string, retrieval: "local" | "auto" = "auto") {
  const docs = await documents(true);
  if (!docs.length) return { mode: "empty", hits: [] };
  const semantic = retrieval === "auto" && Boolean(model()) && docs.every((d) => d.model === indexKey() && d.vectors);
  const query = semantic ? (await embed([question]))[0] : null;
  const words = terms(question);
  const hits = docs
    .flatMap((doc) =>
      doc.chunks.map((text, i) => {
        const vector = doc.vectors?.[i];
        let score = 0;
        if (query && vector) {
          if (query.length !== vector.length) throw new Error("Reindex required");
          score = query.reduce((sum, x, j) => sum + x * vector[j], 0);
        } else {
          const tokens = terms(text);
          score = [...words].filter((w) => tokens.has(w)).length / Math.sqrt(Math.max(1, tokens.size));
        }
        return { id: doc.id, title: doc.title, part: i + 1, text, score };
      }),
    )
    .filter((hit) => (query ? hit.score >= Number(process.env.RAG_MIN_SCORE ?? "0.4") : hit.score > 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  return { mode: semantic ? "semantic" : "keyword", hits };
}
