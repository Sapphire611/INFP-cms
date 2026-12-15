"use client";
import { useState, useEffect, useCallback } from "react";

import { ExternalLink, Library, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { listDocuments } from "@/services/knowledge";

export default function KnowledgePage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof listDocuments>>>();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const update = useCallback(
    async (body?: { action: string; id?: string; published?: boolean; title?: string; text?: string }) => {
      setBusy(true);
      setError("");
      try {
        const response = await fetch(
          "/api/knowledge",
          body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {},
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setData(result);
        if (body?.action === "add") {
          setTitle("");
          setText("");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  useEffect(() => {
    void update();
  }, [update]);
  function cannotSave() {
    return !data || busy || !title.trim() || !text.trim();
  }
  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Library />
            个人知识库
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {data ? (data.model ? "向量模型 · " + data.model : "关键词检索") : "读取配置中…"}
          </p>
        </div>
        <Button asChild variant="outline">
          <a href="/chat" target="_blank" rel="noreferrer">
            打开 AI 对话 <ExternalLink />
          </a>
        </Button>
      </header>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <form
        className="bg-card space-y-4 rounded-xl border p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void update({ action: "add", title, text });
        }}
      >
        <h2 className="font-semibold">添加资料</h2>
        <p className="text-muted-foreground text-sm">
          选择 UTF-8 文本文件，或直接粘贴正文。资料保存到
          Supabase。发布后，登录用户问作者时可查看匹配的原文。访客只会收到固定回复。
          {data?.model && "保存时正文将发送给向量模型。"}
        </p>
        <Input
          type="file"
          aria-label="上传资料"
          accept=".md,.txt"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!/\.(txt|md)$/i.test(file.name) || file.size > 120000) {
              setError("请选择 120 KB 以内的 TXT 或 Markdown 文件。");
              return;
            }
            try {
              const content = await file.text();
              if (content.length > 30000) {
                setError("正文最多 3 万字，请拆分后上传。");
                return;
              }
              setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 100));
              setText(content);
              setError("");
            } catch {
              setError("文件读取失败");
            }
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
          placeholder="在这里粘贴或修改正文…"
          aria-label="正文"
          value={text}
          maxLength={30000}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground text-xs">{text.length} / 30000</span>
          <Button disabled={cannotSave()}>{busy ? "处理中…" : "保存为草稿"}</Button>
        </div>
      </form>
      <section className="space-y-3">
        <h2 className="font-semibold">资料列表</h2>
        {data?.documents.length === 0 && (
          <p className="text-muted-foreground text-sm">
            还没有资料。保存草稿并发布后，就可以登录后选择「问作者」试问了。
          </p>
        )}
        {data?.documents.map(({ id, title, count, published, current }) => (
          <div key={id} className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-all">{title}</p>
              <p className="text-muted-foreground text-sm">
                {published ? "已公开" : "草稿"} · {count} 个片段{" "}
                {!current && " · 模型已变更，请重新上传，当前使用关键词检索"}
              </p>
            </div>
            <Button
              variant={published ? "outline" : "default"}
              disabled={busy}
              onClick={() => update({ id, published, action: published ? "hide" : "publish" })}
            >
              {published ? "撤下" : "发布"}
            </Button>
            <Button
              variant="ghost"
              aria-label={"删除" + title}
              disabled={busy}
              onClick={() => {
                if (confirm("永久删除「" + title + "」？")) void update({ id, published, action: "delete" });
              }}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </section>
    </main>
  );
}
