"use client";

import { useCallback, useEffect, useState } from "react";

import { ExternalLink, Library } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { EmbeddingConfigDialog } from "./_components/embedding-config-dialog";
import {
  DocumentRow,
  EmbeddingStatusPanel,
  describeActiveStatus,
  type DocumentListPayload,
  type DocumentSummary,
  type EmbeddingStatusResponse,
} from "./_components/embedding-status-panel";

type KnowledgeActionBody = {
  action: string;
  id?: string;
  published?: boolean;
  title?: string;
  text?: string;
};

async function readMarkdownFile(file: File): Promise<{ title?: string; text?: string; error?: string }> {
  if (!/\.(md|markdown)$/i.test(file.name) || file.size > 120000) {
    return { error: "请选择 120 KB 以内的 Markdown（.md）文件，或直接在下方文本框粘贴内容。" };
  }
  try {
    const content = await file.text();
    if (content.length > 30000) {
      return { error: "正文最多 3 万字，请拆分后上传。" };
    }
    return {
      title: file.name.replace(/\.[^.]+$/, "").slice(0, 100),
      text: content,
    };
  } catch {
    return { error: "文件读取失败" };
  }
}

async function postKnowledgeRequest(body?: KnowledgeActionBody): Promise<DocumentListPayload> {
  const init = body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : {};
  const response = await fetch("/api/knowledge", init);
  const result = (await response.json()) as DocumentListPayload & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "操作失败");
  return result;
}

async function runConnectionTest(): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch("/api/knowledge/embedding", { method: "POST" });
    const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
    return {
      ok: Boolean(payload.ok),
      message: payload.message ?? payload.error ?? `测试失败（${res.status}）`,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "连接测试失败" };
  }
}

function countUnsyncedDocs(docs: DocumentSummary[], hasActiveModel: boolean): number {
  if (!hasActiveModel) return 0;
  return docs.filter((doc) => !doc.current).length;
}

function isDraftSaveDisabled(loaded: boolean, busy: boolean, title: string, text: string): boolean {
  if (!loaded || busy) return true;
  return !title.trim() || !text.trim();
}

export default function KnowledgePage() {
  const [data, setData] = useState<DocumentListPayload>();
  const [embStatus, setEmbStatus] = useState<EmbeddingStatusResponse>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const loadEmbeddingStatus = useCallback(async () => {
    const res = await fetch("/api/knowledge/embedding");
    if (res.ok) setEmbStatus((await res.json()) as EmbeddingStatusResponse);
  }, []);

  const update = useCallback(async (body?: KnowledgeActionBody) => {
    setBusy(true);
    setError("");
    try {
      const result = await postKnowledgeRequest(body);
      setData(result);
      if (body && body.action === "add") {
        setTitle("");
        setText("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setTestResult(null);
    await Promise.all([loadEmbeddingStatus(), update()]);
  }, [loadEmbeddingStatus, update]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleTestEmbedding = async () => {
    setTesting(true);
    setTestResult(null);
    setTestResult(await runConnectionTest());
    setTesting(false);
  };

  const handleResetEmbedding = async () => {
    if (!confirm("确定清空数据库中的向量模型配置吗？清空后将回退到环境变量或关键词检索。")) return;
    const res = await fetch("/api/knowledge/embedding", { method: "DELETE" });
    if (res.ok) await refreshAll();
  };

  const handleMarkdownUpload = async (file: File | undefined) => {
    if (!file) return;
    const parsed = await readMarkdownFile(file);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setTitle(parsed.title ?? "");
    setText(parsed.text ?? "");
    setError("");
  };

  const docs = data ? data.documents : [];
  const hasActiveModel = Boolean(data && data.model);
  const unsyncedCount = countUnsyncedDocs(docs, hasActiveModel);
  const cannotSave = isDraftSaveDisabled(Boolean(data), busy, title, text);
  const showEmptyHint = Boolean(data) && docs.length === 0;

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Library />
            个人知识库
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">{describeActiveStatus(embStatus)}</p>
        </div>
        <Button asChild variant="outline">
          <a href="/chat" target="_blank" rel="noreferrer">
            打开 AI 对话 <ExternalLink />
          </a>
        </Button>
      </header>

      <EmbeddingStatusPanel
        status={embStatus}
        unsyncedCount={unsyncedCount}
        busy={busy}
        testing={testing}
        testResult={testResult}
        onTest={() => void handleTestEmbedding()}
        onConfigure={() => setDialogOpen(true)}
        onReset={() => void handleResetEmbedding()}
        onReindexAll={() => void update({ action: "reindex" })}
      />

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      <form
        className="bg-card space-y-4 rounded-xl border p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void update({ action: "add", title, text });
        }}
      >
        <h2 className="font-semibold">添加 Markdown 资料</h2>
        <p className="text-muted-foreground text-sm">
          上传 UTF-8 编码的 Markdown（.md）文档，或直接在文本框粘贴/编辑内容。系统按标题与段落边界切分后写入 Supabase。
          发布后供登录用户「问作者」检索，访客保持固定回复。
          {hasActiveModel ? " 保存时将同步生成 1024 维 pgvector 向量。" : ""}
        </p>
        <Input
          type="file"
          aria-label="上传资料"
          accept=".md"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            await handleMarkdownUpload(file);
          }}
        />
        <Input
          placeholder="资料标题，例如「我的项目经历」"
          aria-label="标题"
          value={title}
          maxLength={100}
          disabled={busy}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          className="min-h-44"
          placeholder="在这里粘贴或编辑 Markdown 正文…"
          aria-label="正文"
          value={text}
          maxLength={30000}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground text-xs">{text.length} / 30000</span>
          <Button disabled={cannotSave}>{busy ? "处理中…" : "保存为草稿"}</Button>
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="font-semibold">资料列表</h2>
        {showEmptyHint ? (
          <p className="text-muted-foreground text-sm">
            还没有资料。保存草稿并发布后，就可以登录后选择「问作者」试问了。
          </p>
        ) : null}
        {docs.map((doc) => (
          <DocumentRow
            key={doc.id}
            doc={doc}
            hasActiveModel={hasActiveModel}
            busy={busy}
            onAction={(payload) => void update(payload)}
          />
        ))}
      </section>

      <EmbeddingConfigDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        config={embStatus ? embStatus.config : null}
        onSaved={() => void refreshAll()}
      />
    </main>
  );
}
