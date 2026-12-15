/** @jest-environment node */
import { applyEvent, readEvents } from "../../stores/chat/stream";
import type { Message } from "../../types/chat";

test("split UTF-8 SSE frames keep sources and text until done", async () => {
  const hits = [{ id: "ghp_1", title: "ghp_project", part: 1, text: "我的项目", score: 0.9 }];
  const events = [
    { type: "sources", mode: "keyword", hits },
    { type: "text", content: "项目" },
    { type: "done", finishReason: "stop" },
  ];
  const bytes = new TextEncoder().encode(events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""));
  const response = new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 2) controller.enqueue(bytes.slice(i, i + 2));
        controller.close();
      },
    }),
  );
  let message: Message = {
    role: "assistant",
    content: "",
    id: "ghp_message",
    timestamp: new Date(),
    isStreaming: true,
  };
  for await (const event of readEvents(response)) message = applyEvent(message, event);
  expect(message).toMatchObject({ knowledge: hits, content: "项目", isStreaming: false });
});
test("tool events and reflection update the same record", () => {
  const tool = { toolCallId: "ghp_tool", toolName: "calculate", step: 2 };
  const initial: Message = { role: "assistant", id: "ghp_reply", content: "", timestamp: new Date() };
  const pending = applyEvent(initial, { ...tool, type: "tool-call", args: { value: 3 } });
  const done = applyEvent(pending, { ...tool, type: "tool-result", result: 3 });
  const checked = applyEvent(done, { type: "reflection", step: 2, content: "checked" });
  expect(checked.toolCalls).toHaveLength(1);
  expect(checked.toolCalls?.[0]).toMatchObject({ status: "done", step: 2, result: 3, reflection: "checked" });
  expect(pending.toolCalls?.[0].status).toBe("calling");
});
