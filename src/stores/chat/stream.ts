import type { ChatStreamEvent, Message, ToolCallRecord } from "@/types/chat";

export async function* readEvents(response: Response) {
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error ?? "发送失败");
  }
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        if (!frame.startsWith("data:")) continue;
        yield JSON.parse(frame.slice(5)) as ChatStreamEvent;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

type ToolEvent = Extract<ChatStreamEvent, { toolCallId: string }>;
function toolUpdate(records: ToolCallRecord[], event: ToolEvent) {
  const current = records.find((r) => r.id === event.toolCallId);
  const record: ToolCallRecord = {
    id: event.toolCallId,
    toolName: event.toolName,
    args: {},
    status: "calling",
    ...current,
  };
  switch (event.type) {
    case "tool-call":
      Object.assign(record, { args: event.args, step: event.step, thought: event.thought });
      break;
    case "tool-result":
      Object.assign(record, {
        status: "done",
        result: event.result,
        confidence: event.confidence,
        latencyMs: event.latencyMs,
      });
      break;
    case "tool-error":
      Object.assign(record, { status: "error", result: event.error, step: event.step ?? record.step });
      break;
  }
  return current ? records.map((r) => (r === current ? record : r)) : [...records, record];
}

export function applyEvent(message: Message, event: ChatStreamEvent): Message {
  const records = message.toolCalls ?? [];
  switch (event.type) {
    case "sources":
      return { ...message, knowledge: event.hits };
    case "text":
      return { ...message, content: message.content + event.content };
    case "reflection":
      return {
        ...message,
        toolCalls: records.map((r) => (r.step === event.step ? { ...r, reflection: event.content } : r)),
      };
    case "done":
    case "error":
      return { ...message, isStreaming: false };
    default:
      return { ...message, toolCalls: toolUpdate(records, event) };
  }
}
