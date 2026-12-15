/**
 * POST /api/chat - Send a message to DeepSeek (streaming with tool calls)
 *
 * Response: SSE stream (text/event-stream)
 * Events: { type: "text", content: string }
 *          { type: "tool-call", toolCallId, toolName, args }
 *          { type: "tool-result", toolCallId, toolName, result }
 *          { type: "done", finishReason }
 *          { type: "error", error }
 */

import { NextRequest, NextResponse } from "next/server";

import { aboutAuthor, followsTopic } from "@/lib/chat-intent";
import { requireAuth } from "@/lib/jwt";
import { authorAnswer } from "@/services/author-answer";
import { streamChatResponse } from "@/services/chatService";
import {
  getConversationById,
  updateConversationTitle,
  updateConversationTimestamp,
} from "@/services/conversationService";
import { saveUserMessage, saveAssistantMessage } from "@/services/messageService";
import type { SendMessageRequest } from "@/types/chat";

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();

    const body: SendMessageRequest = await request.json();
    const { conversationId, message } = body;

    if (!conversationId || !message) {
      return NextResponse.json({ error: "conversationId, message, and agentId are required" }, { status: 400 });
    }

    if (typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json({ error: "Message must be a non-empty string" }, { status: 400 });
    }

    return await routeQuestion(request, body, user.id);
  } catch (error: unknown) {
    console.error("Error in POST /api/chat:", error);
    const message = error instanceof Error ? error.message : "An unexpected error occurred";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

async function routeQuestion(request: NextRequest, body: SendMessageRequest, userId: string) {
  const { conversationId, message, agentId } = body;
  const conversationHistory = Array.isArray(body.conversationHistory) ? body.conversationHistory : [];
  const previous = conversationHistory.filter((m) => m.role === "user").at(-1)?.content ?? "";
  if (aboutAuthor(message, previous, body.target)) {
    const conversation = await getConversationById(conversationId);
    if (conversation?.userId !== userId) return NextResponse.json({ error: "会话不存在" }, { status: 404 });
    await saveUserMessage(conversationId, message);
    return authorAnswer(
      request,
      message,
      followsTopic(message) ? previous.slice(0, 500) : "",
      "ai",
      async (content) => {
        await saveAssistantMessage(conversationId, content);
        if (!conversationHistory.length && conversation.title === "新对话")
          await updateConversationTitle(conversationId, message.slice(0, 32));
        else await updateConversationTimestamp(conversationId);
      },
    );
  }

  const stream = await streamChatResponse(conversationId, userId, message, agentId, conversationHistory);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
