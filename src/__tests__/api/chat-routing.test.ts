/** @jest-environment node */
import { NextRequest } from "next/server";

import { POST } from "../../app/api/chat/route";
import { streamChatResponse } from "../../services/chatService";
import { getConversationById } from "../../services/conversationService";
import { saveAssistantMessage, saveUserMessage } from "../../services/messageService";

jest.mock("../../lib/jwt", () => ({ requireAuth: async () => ({ id: "ghp_test" }) }));
jest.mock("../../services/chatService", () => ({
  streamChatResponse: jest.fn(
    async () =>
      new ReadableStream({
        start(c) {
          c.close();
        },
      }),
  ),
}));
jest.mock("../../services/conversationService", () => ({
  getConversationById: jest.fn(async () => ({ userId: "ghp_test", title: "新对话" })),
  updateConversationTimestamp: jest.fn(),
  updateConversationTitle: jest.fn(),
}));
jest.mock("../../services/messageService", () => ({ saveAssistantMessage: jest.fn(), saveUserMessage: jest.fn() }));
jest.mock("../../services/knowledge", () => ({ searchKnowledge: async () => ({ mode: "keyword", hits: [] }) }));
jest.mock("../../services/aiProviderService", () => ({}));
jest.mock("../../lib/ai-client", () => ({}));
jest.mock("ai", () => ({}));

function chat(message: string, target = "auto") {
  return POST(
    new NextRequest("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({ conversationId: "ghp_room", message, target }),
    }),
  );
}
test("author questions persist and never fall through to general AI on missing facts", async () => {
  const response = await chat("你是谁");
  expect(await response.text()).toContain("没有找到");
  expect(saveUserMessage).toHaveBeenCalledWith("ghp_room", "你是谁");
  expect(saveAssistantMessage).toHaveBeenCalled();
  expect(streamChatResponse).not.toHaveBeenCalled();
});
test("general and manually selected questions reach the existing agent", async () => {
  await chat("你帮我写个排序函数");
  await chat("你是谁", "assistant");
  expect(streamChatResponse).toHaveBeenCalledTimes(2);
});
test("cannot save author questions to another account's conversation", async () => {
  (getConversationById as jest.Mock).mockResolvedValueOnce({ userId: "ghp_other" });
  expect((await chat("你在哪工作")).status).toBe(404);
  expect(saveUserMessage).not.toHaveBeenCalled();
});

test.each(["你真名叫啥？", "作者本人真实名字"])(
  "asks about the author even when no name is published: %s",
  async (q) => {
    const response = await chat(q);
    const output = await response.text();
    expect(output).toContain("Sapphire611");
    expect(output).toContain("没有注明真名");
    expect(output).not.toContain("Sapphire AI");
    expect(streamChatResponse).not.toHaveBeenCalled();
    expect(saveAssistantMessage).toHaveBeenCalledWith("ghp_room", expect.stringContaining("Sapphire611"));
  },
);
