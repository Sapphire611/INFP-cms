"use client";

import { Loader2, RefreshCw, Settings2, Trash2, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { listDocuments } from "@/services/knowledge";
import { getEmbeddingPreset, type EmbeddingConfig, type EmbeddingProviderKind } from "@/types/embedding-config";

export type DocumentListPayload = Awaited<ReturnType<typeof listDocuments>>;
export type DocumentSummary = DocumentListPayload["documents"][number];

export interface EmbeddingStatusResponse {
  config: EmbeddingConfig | null;
  active: {
    source: "db" | "env";
    provider: EmbeddingProviderKind | "env";
    baseURL: string;
    model: string;
    minScore: number;
    dimensions: number;
  } | null;
  hasEnvFallback: boolean;
}

export function describeActiveStatus(status: EmbeddingStatusResponse | undefined): string {
  if (!status) return "读取配置中…";
  if (!status.active) return "关键词检索";
  return status.active.source === "db"
    ? `pgvector 向量检索 · ${status.active.model}`
    : `环境变量回退 · pgvector · ${status.active.model}`;
}

function getKeySuffix(saved: EmbeddingConfig | null | undefined): string {
  if (!saved || !saved.apiKey) return "";
  return ` · Key ${saved.apiKey}`;
}

function describeConfigSummary(status: EmbeddingStatusResponse | undefined): string {
  if (!status) return "正在加载向量配置…";
  const keySuffix = getKeySuffix(status.config);
  if (status.active) {
    return `${status.active.baseURL} · 模型 ${status.active.model} · 阈值 ${status.active.minScore}${keySuffix}`;
  }
  if (status.config) {
    return `已保存 ${getEmbeddingPreset(status.config.provider).label}（当前已停用）${keySuffix}`;
  }
  return "未配置向量模型，登录用户提问时将使用中文双字与英文词重合度检索";
}

function getBadgeMeta(status: EmbeddingStatusResponse | undefined): {
  variant: "default" | "secondary" | "outline";
  label: string;
} {
  if (!status || !status.active) return { variant: "outline", label: "关键词检索" };
  if (status.active.source === "db") return { variant: "default", label: "数据库配置生效中" };
  return { variant: "secondary", label: "环境变量回退" };
}

function hasTestableTarget(status: EmbeddingStatusResponse | undefined): boolean {
  if (!status) return false;
  return Boolean(status.active ?? status.config);
}

function hasSavedConfig(status: EmbeddingStatusResponse | undefined): boolean {
  return Boolean(status?.config);
}

function getTestResultColor(testResult: { ok: boolean } | null): string {
  return testResult?.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive";
}

interface EmbeddingStatusPanelProps {
  status: EmbeddingStatusResponse | undefined;
  unsyncedCount: number;
  busy: boolean;
  testing: boolean;
  testResult: { ok: boolean; message: string } | null;
  onTest: () => void;
  onConfigure: () => void;
  onReset: () => void;
  onReindexAll: () => void;
}

export function EmbeddingStatusPanel({
  status,
  unsyncedCount,
  busy,
  testing,
  testResult,
  onTest,
  onConfigure,
  onReset,
  onReindexAll,
}: EmbeddingStatusPanelProps) {
  const hasSaved = hasSavedConfig(status);
  const canTest = hasTestableTarget(status);
  const badge = getBadgeMeta(status);
  const resultColor = getTestResultColor(testResult);

  return (
    <section className="bg-card space-y-3 rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">向量模型配置（pgvector · 1024 维）</h2>
            <Badge variant={badge.variant}>{badge.label}</Badge>
          </div>
          <p className="text-muted-foreground text-xs">{describeConfigSummary(status)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canTest ? (
            <Button variant="outline" size="sm" disabled={testing || busy} onClick={onTest}>
              {testing ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="mr-1.5 h-3.5 w-3.5" />
              )}
              测试连接
            </Button>
          ) : null}
          <Button variant="outline" size="sm" disabled={busy} onClick={onConfigure}>
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            {hasSaved ? "编辑配置" : "配置向量模型"}
          </Button>
          {hasSaved ? (
            <Button variant="ghost" size="sm" disabled={busy} onClick={onReset}>
              重置
            </Button>
          ) : null}
        </div>
      </div>

      {unsyncedCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm">
          <span>
            检测到 {unsyncedCount} 篇存量资料尚未同步至当前 1024 维向量空间，同步前知识库将暂时回退关键词检索。
          </span>
          <Button size="sm" disabled={busy} onClick={onReindexAll}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            一键重建向量索引
          </Button>
        </div>
      ) : null}

      {testResult ? (
        <p className={`font-mono text-xs break-all whitespace-pre-wrap ${resultColor}`}>{testResult.message}</p>
      ) : null}
    </section>
  );
}

interface DocumentRowProps {
  doc: DocumentSummary;
  hasActiveModel: boolean;
  busy: boolean;
  onAction: (body: { action: string; id: string; published?: boolean }) => void;
}

export function DocumentRow({ doc, hasActiveModel, busy, onAction }: DocumentRowProps) {
  const { id, title, count, published, current } = doc;
  const showReindex = !current && hasActiveModel;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
      <div className="min-w-0 flex-1">
        <p className="font-medium break-all">{title}</p>
        <p className="text-muted-foreground text-sm">
          {published ? "已公开" : "草稿"} · {count} 个片段
          {!current ? " · 向量索引未同步，当前回退关键词检索" : ""}
        </p>
      </div>
      {showReindex ? (
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onAction({ action: "reindex", id })}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          重建向量
        </Button>
      ) : null}
      <Button
        variant={published ? "outline" : "default"}
        disabled={busy}
        onClick={() => onAction({ id, published, action: published ? "hide" : "publish" })}
      >
        {published ? "撤下" : "发布"}
      </Button>
      <Button
        variant="ghost"
        aria-label={"删除" + title}
        disabled={busy}
        onClick={() => {
          if (confirm("永久删除「" + title + "」？")) onAction({ id, published, action: "delete" });
        }}
      >
        <Trash2 />
      </Button>
    </div>
  );
}
