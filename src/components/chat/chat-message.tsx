/**
 * Chat message - displays a single message with tool call visualization and sources
 */

"use client";

import { ExternalLink, Loader2, CheckCircle2, AlertCircle, Brain, ShieldAlert } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Card } from "@/components/ui/card";
import type { Message, ToolCallRecord } from "@/types/chat";

interface ChatMessageProps {
  message: Message;
}

/** 与 agentReflection 的阈值保持一致：低于此值前端也标出来 */
const CONFIDENCE_FLOOR = 0.8;

/** Human-readable tool name */
const TOOL_LABELS: Record<string, string> = {
  getWeather: "查询天气",
  getCurrentTime: "获取时间",
  calculate: "数学计算",
  webSearch: "联网搜索",
  fetchWebPage: "读取网页",
};

/** Format tool args for display */
function formatToolArgs(toolName: string, args: Record<string, unknown>): string {
  switch (toolName) {
    case "getWeather":
      return `城市: ${args.city}`;
    case "getCurrentTime":
      return `时区: ${args.timezone ?? "Asia/Shanghai"}`;
    case "calculate":
      return `表达式: ${args.expression}`;
    case "webSearch":
      return `搜索: ${args.query}`;
    case "fetchWebPage":
      return `页面: ${args.url}`;
    default:
      return JSON.stringify(args);
  }
}

/**
 * 把散落的工具调用按 Agent 轮次分组 —— 同一轮里的并行调用归到一组。
 * 循环每一轮就是 ReAct 的一步，分组之后过程才读得出来。
 */
function groupByStep(records: ToolCallRecord[]) {
  const groups: Array<{ step: number; records: ToolCallRecord[] }> = [];

  for (const record of records) {
    const step = record.step ?? 1;
    const last = groups[groups.length - 1];
    if (last && last.step === step) last.records.push(record);
    else groups.push({ step, records: [record] });
  }

  return groups;
}

/** 工具自报的可信度 / 耗时。可信度过低时标黄，和右侧的反思告示呼应 */
function ToolMeta({ confidence, latencyMs }: { confidence?: number; latencyMs?: number }) {
  const hasConfidence = typeof confidence === "number";
  if (!hasConfidence && !latencyMs) return null;

  const low = hasConfidence && confidence < CONFIDENCE_FLOOR;

  return (
    <div className={`mt-0.5 text-[10px] ${low ? "text-amber-600 dark:text-amber-500" : "text-muted-foreground/60"}`}>
      {hasConfidence && `可信度 ${(confidence * 100).toFixed(0)}%`}
      {hasConfidence && latencyMs ? " · " : ""}
      {latencyMs ? `${latencyMs}ms` : ""}
    </div>
  );
}

function ToolCallBubble({ tc }: { tc: ToolCallRecord }) {
  const label = TOOL_LABELS[tc.toolName] || tc.toolName;
  const isCalling = tc.status === "calling";
  const isError = tc.status === "error";
  const hasArgs = tc.args && Object.keys(tc.args).length > 0;

  return (
    <div
      className={`flex items-start gap-2 rounded-md border px-2 py-1.5 text-xs ${
        isError
          ? "bg-destructive/5 border-destructive/20 text-destructive"
          : "border-blue-200/50 bg-blue-50/50 dark:border-blue-800/30 dark:bg-blue-950/20"
      }`}
    >
      {isCalling ? (
        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-blue-500" />
      ) : isError ? (
        <AlertCircle className="text-destructive mt-0.5 h-3.5 w-3.5 shrink-0" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-500" />
      )}
      <div className="min-w-0 flex-1">
        <div>
          <span className="text-muted-foreground font-medium">
            {isCalling ? "正在" : isError ? "失败" : "已"}
            {label}
          </span>
          {hasArgs && <span className="text-muted-foreground/70 ml-1">{formatToolArgs(tc.toolName, tc.args)}</span>}
        </div>
        {!isCalling && <ToolMeta confidence={tc.confidence} latencyMs={tc.latencyMs} />}
      </div>
    </div>
  );
}

/** 结果自检发现问题时，Agent 自己贴出来的告示 */
function ReflectionNote({ content }: { content: string }) {
  const [headline, ...detail] = content.split("\n");

  return (
    <div className="rounded-md border border-amber-200/60 bg-amber-50/60 px-2 py-1.5 text-xs dark:border-amber-900/40 dark:bg-amber-950/20">
      <div className="flex items-start gap-1.5 font-medium text-amber-700 dark:text-amber-400">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>{headline}</span>
      </div>
      {detail.length > 0 && (
        <div className="text-muted-foreground mt-1 pl-5 whitespace-pre-wrap">{detail.join("\n").trim()}</div>
      )}
    </div>
  );
}

/** Agent 循环的一轮：思考 → 行动 → 观察 → 反思 */
function AgentStepGroup({
  step,
  records,
  showHeader,
}: {
  step: number;
  records: ToolCallRecord[];
  showHeader: boolean;
}) {
  const thought = records.find((r) => r.thought)?.thought;
  const reflection = records.find((r) => r.reflection)?.reflection;

  return (
    <div className="border-border/70 flex flex-col gap-1 rounded-md border border-dashed p-1.5">
      {showHeader && (
        <div className="text-muted-foreground/60 px-1 text-[10px] font-medium tracking-wide uppercase">
          第 {step} 轮
        </div>
      )}
      {thought && (
        <div className="text-muted-foreground/80 flex items-start gap-1.5 px-1 text-xs italic">
          <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{thought}</span>
        </div>
      )}
      {records.map((tc) => (
        <ToolCallBubble key={tc.id} tc={tc} />
      ))}
      {reflection && <ReflectionNote content={reflection} />}
    </div>
  );
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "user";
  const stepGroups = groupByStep(message.toolCalls ?? []);
  const hasToolCalls = stepGroups.length > 0;
  // 只有一轮时不显示"第 1 轮"——那是噪声，不是信息
  const showStepHeaders = stepGroups.length > 1;

  return (
    <div className={`flex gap-2 ${isUser ? "flex-row-reverse" : ""}`}>
      {!isUser && <span className="studio-avatar mt-2" aria-hidden />}

      <div className={isUser ? "max-w-[85%]" : "min-w-0 flex-1 space-y-2"}>
        {/* Agent 执行过程（按轮次分组，assistant only） */}
        {hasToolCalls && (
          <div className="flex flex-col gap-1.5">
            {stepGroups.map((group) => (
              <AgentStepGroup
                key={`${group.step}-${group.records[0].id}`}
                step={group.step}
                records={group.records}
                showHeader={showStepHeaders}
              />
            ))}
          </div>
        )}
        <MessageBody message={message} />
        <References message={message} />{" "}
        <div
          className={`mt-0.5 text-xs opacity-70 ${
            isUser ? "text-muted-foreground text-right" : "text-muted-foreground"
          }`}
        >
          {new Date(message.timestamp).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>
    </div>
  );
}

function MessageBody({ message }: ChatMessageProps) {
  const isUser = message.role === "user";
  const hasToolCalls = Boolean(message.toolCalls?.length);
  return (
    <>
      {" "}
      {/* Message content */}
      {message.content && (
        <Card
          className={`px-3 py-2 ${
            isUser
              ? "dark:bg-muted rounded-[22px] border-none bg-[#e9eef6] !px-5 !py-3 shadow-none"
              : "border-none bg-transparent !px-1 shadow-none"
          }`}
        >
          {isUser ? (
            <p className="text-[16px] leading-relaxed break-words whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose dark:prose-invert max-w-none space-y-3 text-[16px] leading-7 break-words [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:opacity-70 [&_code]:text-sm [&_ol]:list-decimal [&_ol]:pl-6 [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-black/10 [&_pre]:p-3 [&_table]:border-collapse [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-6">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
              {message.isStreaming && (
                <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-current align-middle" />
              )}
            </div>
          )}
        </Card>
      )}
      {/* Streaming placeholder (tool calls only, no content yet) */}
      {!message.content && hasToolCalls && message.isStreaming && (
        <div className="text-muted-foreground flex items-center gap-2 px-1 text-xs">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>正在处理...</span>
        </div>
      )}
    </>
  );
}
function References({ message }: ChatMessageProps) {
  return (
    <>
      {message.knowledge?.length ? (
        <section className="text-muted-foreground mt-2 space-y-2 text-sm">
          <p className="font-medium text-blue-600 dark:text-blue-300">Sapphire611 · 公开资料</p>
          {message.knowledge.map((hit, i) => (
            <details key={hit.id + "-" + hit.part} className="bg-muted/60 rounded-2xl px-4 py-3">
              <summary className="cursor-pointer break-all">
                [{i + 1}] {hit.title} · 片段 {hit.part}
              </summary>
              <p className="mt-3 leading-6 break-words whitespace-pre-wrap">{hit.text}</p>
            </details>
          ))}
        </section>
      ) : null}
      {/* Search sources */}
      {message.sources && message.sources.length > 0 && (
        <div className="mt-0.5 space-y-0.5">
          <span className="text-muted-foreground text-xs font-medium">参考来源：</span>
          {message.sources.map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block flex items-center gap-1 truncate text-xs text-blue-600 hover:underline"
            >
              <ExternalLink className="h-3 w-3 shrink-0" />
              {s.title}
            </a>
          ))}
        </div>
      )}
    </>
  );
}
