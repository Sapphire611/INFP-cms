import { z } from "zod";

import { requireAuth } from "@/lib/jwt";
import { addDocument, changeDocument, listDocuments, reindexDocuments } from "@/services/knowledge";

const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    title: z.string().trim().min(1).max(100),
    text: z.string().trim().min(1).max(30000),
  }),
  z.object({
    action: z.enum(["publish", "hide", "delete"]),
    id: z.string().uuid(),
    published: z.boolean(),
  }),
  z.object({
    action: z.literal("reindex"),
    id: z.string().uuid().optional(),
  }),
]);

async function executeAction(data: z.infer<typeof input>) {
  if (data.action === "add") {
    await addDocument(data.title, data.text);
    return;
  }
  if (data.action === "reindex") {
    await reindexDocuments(data.id);
    return;
  }
  await changeDocument(data.id, data.action, data.published);
}

async function manage(request?: Request) {
  const user = await requireAuth().catch(() => null);
  if (user?.userType !== "admin") {
    return Response.json({ error: "仅超级管理员可管理资料" }, { status: user ? 403 : 401 });
  }
  try {
    if (request) {
      const result = input.safeParse(await request.json().catch(() => null));
      if (!result.success) {
        return Response.json({ error: "请求参数无效：请输入标题和正文（正文最多 3 万字）。" }, { status: 400 });
      }
      await executeAction(result.data);
    }
    return Response.json(await listDocuments(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const detail = err instanceof Error && err.message.includes("1024 维") ? err.message : null;
    return Response.json(
      { error: detail ?? "操作失败，请刷新列表并检查 Supabase 连接和向量模型配置。" },
      { status: 500 },
    );
  }
}

export function GET() {
  return manage();
}

export function POST(request: Request) {
  return manage(request);
}
