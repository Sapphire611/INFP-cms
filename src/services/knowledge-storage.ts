import { supabaseAdmin } from "@/lib/supabase-admin";

export interface KnowledgeDocument {
  id: string;
  title: string;
  chunks: string[];
  model?: string | null;
  published: boolean;
}

export interface KnowledgeChunkRecord {
  chunkIndex: number;
  content: string;
  metadata?: Record<string, unknown>;
  embedding?: number[] | null;
  embeddingModel?: string | null;
}

export interface MatchedKnowledgeChunk {
  id: string;
  title: string;
  part: number;
  text: string;
  score: number;
}

interface MatchRpcRow {
  document_id: string;
  title: string;
  chunk_index: number;
  content: string;
  similarity: number;
}

const docsTable = () => supabaseAdmin.from("knowledge_documents");
const chunksTable = () => supabaseAdmin.from("knowledge_chunks");

function toChunkRows(documentId: string, chunks: KnowledgeChunkRecord[]) {
  return chunks.map((chunk) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    metadata: chunk.metadata ?? {},
    embedding: chunk.embedding ? JSON.stringify(chunk.embedding) : null,
    embedding_model: chunk.embeddingModel ?? null,
  }));
}

export async function saveDocumentWithChunks(doc: KnowledgeDocument, chunks: KnowledgeChunkRecord[]) {
  const { error: docError } = await docsTable().insert({
    id: doc.id,
    title: doc.title,
    chunks: doc.chunks,
    model: doc.model ?? null,
    published: doc.published,
  });
  if (docError) throw docError;

  const { error: chunkError } = await chunksTable().insert(toChunkRows(doc.id, chunks));
  if (chunkError) {
    await docsTable().delete().eq("id", doc.id);
    throw chunkError;
  }
}

export async function replaceDocumentChunks(docId: string, modelKey: string, chunks: KnowledgeChunkRecord[]) {
  const rows = toChunkRows(
    docId,
    chunks.map((chunk) => ({ ...chunk, embeddingModel: modelKey })),
  );
  const { error: chunkError } = await chunksTable().upsert(rows, {
    onConflict: "document_id,chunk_index",
  });
  if (chunkError) throw chunkError;

  const { error: cleanupError } = await chunksTable()
    .delete()
    .eq("document_id", docId)
    .gt("chunk_index", chunks.length);
  if (cleanupError) throw cleanupError;

  const { error: docError } = await docsTable().update({ model: modelKey }).eq("id", docId);
  if (docError) throw docError;
}

export async function matchKnowledgeChunks(
  queryVector: number[],
  targetModel: string,
  minScore: number,
  limit = 3,
): Promise<MatchedKnowledgeChunk[]> {
  const { data, error } = await supabaseAdmin.rpc("match_knowledge_chunks", {
    query_embedding: JSON.stringify(queryVector),
    target_model: targetModel,
    match_threshold: minScore,
    match_count: limit,
  });

  if (error) throw error;
  const rows: MatchRpcRow[] = Array.isArray(data) ? data : [];

  return rows.map((row) => ({
    id: row.document_id,
    title: row.title,
    part: row.chunk_index,
    text: row.content,
    score: row.similarity,
  }));
}

export async function changeDocument(id: string, action: "publish" | "hide" | "delete", published: boolean) {
  const query = action === "delete" ? docsTable().delete() : docsTable().update({ published: action === "publish" });
  const { error } = await query.eq("id", id).eq("published", published).select("id").single();
  if (error) throw error;
}

export async function documents(publicOnly: boolean) {
  const rows: KnowledgeDocument[] = [];
  const size = 100;
  for (;;) {
    const columns = "id,title,chunks,model,published";
    let query = docsTable().select(columns).order("id");
    if (publicOnly) query = query.eq("published", true);
    const { data, error } = await query.range(rows.length, rows.length + size - 1).returns<KnowledgeDocument[]>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
