import { supabaseAdmin } from "@/lib/supabase-admin";

export interface KnowledgeDocument {
  id: string;
  title: string;
  chunks: string[];
  model?: string | null;
  vectors?: number[][] | null;
  published: boolean;
}

const table = () => supabaseAdmin.from("knowledge_documents");

export async function saveDocument(doc: KnowledgeDocument) {
  const { error } = await table().insert(doc);
  if (error) throw error;
}

export async function changeDocument(id: string, action: "publish" | "hide" | "delete", published: boolean) {
  const query = action === "delete" ? table().delete() : table().update({ published: action === "publish" });
  const { error } = await query.eq("id", id).eq("published", published).select("id").single();
  if (error) throw error;
}

export async function documents(publicOnly: boolean) {
  const rows: KnowledgeDocument[] = [];
  const size = 100;
  for (;;) {
    const columns = "id,title,chunks,model,published";
    let query = table()
      .select(publicOnly ? columns + ",vectors" : columns)
      .order("id");
    if (publicOnly) query = query.eq("published", true);
    const { data, error } = await query.range(rows.length, rows.length + size - 1).returns<KnowledgeDocument[]>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
