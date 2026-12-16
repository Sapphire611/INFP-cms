"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_PROVIDER_KINDS,
  getEmbeddingPreset,
  type EmbeddingConfig,
  type EmbeddingProviderKind,
} from "@/types/embedding-config";

interface EmbeddingConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: EmbeddingConfig | null;
  onSaved: () => void;
}

interface FormValues {
  isEdit: boolean;
  provider: EmbeddingProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
  apiSecret: string;
  minScore: string;
  isActive: boolean;
}

function validateScore(raw: string): number | null {
  const score = Number(raw);
  if (!Number.isFinite(score) || score < 0 || score > 1) return null;
  return score;
}

function buildFormPayload(values: FormValues): { body?: Record<string, unknown>; err?: string } {
  if (!values.baseUrl.trim() || !values.model.trim()) {
    return { err: "Base URL 和模型名称不能为空" };
  }
  const requiresInitialKey = !values.isEdit && values.provider !== "custom";
  if (requiresInitialKey && !values.apiKey.trim()) {
    return { err: "首次配置必须填写 API Key" };
  }
  const score = validateScore(values.minScore);
  if (score === null) {
    return { err: "相似度阈值需在 0 到 1 之间" };
  }

  const body: Record<string, unknown> = {
    provider: values.provider,
    baseUrl: values.baseUrl.trim(),
    model: values.model.trim(),
    minScore: score,
    isActive: values.isActive,
  };
  if (values.apiKey.trim()) body.apiKey = values.apiKey.trim();
  if (values.apiSecret.trim()) body.apiSecret = values.apiSecret.trim();
  return { body };
}

function getKeyPlaceholder(config: EmbeddingConfig | null, fallback: string): string {
  return config ? `${config.apiKey} 已保存` : fallback;
}

export function EmbeddingConfigDialog({ open, onOpenChange, config, onSaved }: EmbeddingConfigDialogProps) {
  const isEdit = Boolean(config);
  const [provider, setProvider] = useState<EmbeddingProviderKind>("siliconflow");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [minScore, setMinScore] = useState("0.4");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setApiKey("");
    setApiSecret("");

    if (config) {
      setProvider(config.provider);
      setBaseUrl(config.baseUrl);
      setModel(config.model);
      setMinScore(String(config.minScore));
      setIsActive(config.isActive);
      return;
    }

    const preset = getEmbeddingPreset("siliconflow");
    setProvider("siliconflow");
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
    setMinScore("0.4");
    setIsActive(true);
  }, [open, config]);

  const handleProviderChange = (next: EmbeddingProviderKind) => {
    setProvider(next);
    const preset = getEmbeddingPreset(next);
    if (preset.baseUrl) setBaseUrl(preset.baseUrl);
    if (preset.model) setModel(preset.model);
  };

  const handleSave = async () => {
    setError("");
    const result = buildFormPayload({ isEdit, provider, baseUrl, model, apiKey, apiSecret, minScore, isActive });
    if (result.err || !result.body) {
      setError(result.err ?? "参数无效");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/knowledge/embedding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result.body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `保存失败（${res.status}）`);
        return;
      }
      onSaved();
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const preset = getEmbeddingPreset(provider);
  const dialogTitle = isEdit ? "编辑向量模型配置" : "配置向量模型";
  const secretHint = isEdit ? "（可选，留空不修改）" : "（可选）";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>
            {preset.hint}（固定 {EMBEDDING_DIMENSIONS} 维 · Supabase pgvector HNSW）
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="emb-provider">Embedding 平台</Label>
            <Select value={provider} onValueChange={(v) => handleProviderChange(v as EmbeddingProviderKind)}>
              <SelectTrigger id="emb-provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EMBEDDING_PROVIDER_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {getEmbeddingPreset(kind).label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="emb-base-url">Base URL</Label>
            <Input
              id="emb-base-url"
              className="font-mono text-xs"
              placeholder="https://api.siliconflow.cn/v1"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="emb-model">模型名称（须支持 1024 维）</Label>
            <Input
              id="emb-model"
              className="font-mono text-xs"
              placeholder="BAAI/bge-m3"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="emb-key">
              API Key {isEdit ? <span className="text-muted-foreground">（留空保留原密钥）</span> : null}
            </Label>
            <Input
              id="emb-key"
              type="password"
              autoComplete="off"
              className="font-mono text-xs"
              placeholder={getKeyPlaceholder(config, preset.keyPlaceholder)}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>

          {provider === "glm" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emb-secret">
                Secret <span className="text-muted-foreground">{secretHint}</span>
              </Label>
              <Input
                id="emb-secret"
                type="password"
                autoComplete="off"
                className="font-mono text-xs"
                placeholder={preset.secretPlaceholder ?? "没有可留空"}
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="emb-min-score">余弦相似度阈值（0 ~ 1，默认 0.4）</Label>
            <Input
              id="emb-min-score"
              type="number"
              min="0"
              max="1"
              step="0.05"
              className="font-mono text-xs"
              value={minScore}
              onChange={(e) => setMinScore(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <p className="text-sm font-medium">启用该数据库配置</p>
              <p className="text-muted-foreground text-xs">关闭后将回退到 RAG_EMBEDDING_* 环境变量或关键词检索</p>
            </div>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>

          {error ? <p className="text-destructive text-sm">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "保存中..." : "保存配置"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
