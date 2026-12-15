/**
 * Chat store - manages chat state with Zustand
 * Supports streaming responses with tool call visibility
 * Persistence: messages stored in Supabase (not localStorage)
 */

import { createStore } from "zustand/vanilla";

import type { ChatTarget } from "@/lib/chat-intent";
import type { Conversation, Message } from "@/types/chat";

import { applyEvent, readEvents } from "./stream";

function prepareConversation(state: ChatState) {
  if (state.isSending || state.isCreating || state.isLoadingMessages) return false;
  if (!state.guest && !state.currentConversationId) return state.createConversation();
  return true;
}

function requestAnswer(
  guest: boolean,
  content: string,
  messagesBeforeSend: Message[],
  newConversationId: string | null,
  target: ChatTarget,
) {
  return fetch(guest ? "/api/ask" : "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      guest
        ? { question: content, previous: messagesBeforeSend.filter((m) => m.role === "user").at(-1)?.content }
        : {
            target,
            conversationId: newConversationId,
            message: content,
            agentId: "default",
            conversationHistory: messagesBeforeSend,
          },
    ),
  });
}
function upsertReply(messages: Message[], reply: Message) {
  if (messages.at(-1)?.id === reply.id) return [...messages.slice(0, -1), reply];
  if (!reply.content && !reply.toolCalls?.length) return messages;
  return [...messages, reply];
}
export type ChatState = {
  guest: boolean;
  conversations: Conversation[];
  currentConversationId: string | null;
  currentMessages: Message[];
  isLoading: boolean; // Loading conversation list
  isCreating: boolean; // Creating new conversation
  isDeleting: boolean; // Deleting a conversation (per-item state)
  isLoadingMessages: boolean; // Loading messages from API
  isSending: boolean; // AI is generating a response (SSE streaming)
  error: string | null;

  setCurrentConversation: (id: string | null) => void;
  createConversation: (title?: string) => Promise<Conversation>;
  deleteConversation: (id: string) => Promise<void>;
  sendMessage: (content: string, target?: ChatTarget) => Promise<void>;
  loadConversations: () => Promise<void>;
  loadMessages: (conversationId: string) => Promise<void>;
  updateConversationTitle: (id: string, title: string) => Promise<void>;
  clearCurrentConversation: () => void;
  setError: (error: string | null) => void;
};

export const createChatStore = (init?: Partial<ChatState>) =>
  createStore<ChatState>()((set, get) => ({
    guest: init?.guest ?? false,
    conversations: init?.conversations ?? [],
    currentConversationId: init?.currentConversationId ?? null,
    currentMessages: init?.currentMessages ?? [],
    isLoading: false,
    isCreating: false,
    isDeleting: false,
    isLoadingMessages: false,
    isSending: false,
    error: null,

    setCurrentConversation: (id: string | null) => {
      set({ currentConversationId: id, error: null });
      if (id) {
        get().loadMessages(id);
      } else {
        set({ currentMessages: [] });
      }
    },

    loadMessages: async (conversationId: string) => {
      set({ isLoadingMessages: true });
      try {
        const response = await fetch(`/api/chat/conversations/${conversationId}/messages?limit=100`);
        if (!response.ok) {
          set({ currentMessages: [], isLoadingMessages: false });
          return;
        }

        const data = await response.json();
        const messages: Message[] = (data.messages ?? []).map((m: Message & { timestamp?: string }) => ({
          ...m,
          timestamp: m.timestamp ? new Date(m.timestamp) : new Date(),
          toolCalls: m.toolCalls ?? [],
        }));

        set({ currentMessages: messages, isLoadingMessages: false });
      } catch {
        set({ currentMessages: [], isLoadingMessages: false });
      }
    },

    createConversation: async (title = "新对话") => {
      set({ isCreating: true, error: null });
      try {
        const response = await fetch("/api/chat/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error ?? "Failed to create conversation");
        }

        const conversation = await response.json();

        set((state) => ({
          conversations: [conversation, ...state.conversations],
          currentConversationId: conversation.id,
          currentMessages: [],
          isCreating: false,
        }));

        return conversation;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to create conversation";
        set({ error: message, isCreating: false });
        throw error;
      }
    },

    deleteConversation: async (id: string) => {
      set({ isDeleting: true, error: null });
      try {
        const res = await fetch(`/api/chat/conversations/${id}`, {
          method: "DELETE",
        });

        // 接口失败时不能假装删掉了：以前不看 res.ok，列表照样把对话抹掉，
        // 刷新之后又冒出来，看起来就是「删不掉」，报错还被吞了。
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          const message = data.error ?? `删除失败（HTTP ${res.status}）`;
          console.error(`[chat] DELETE /api/chat/conversations/${id} → ${res.status}`, data);
          set({ error: message, isDeleting: false });
          return;
        }

        set((state) => ({
          conversations: state.conversations.filter((c) => c.id !== id),
          currentConversationId: state.currentConversationId === id ? null : state.currentConversationId,
          currentMessages: state.currentConversationId === id ? [] : state.currentMessages,
          isDeleting: false,
        }));
      } catch (error) {
        // 不要 throw：调用方（sidebar）没有 catch，会变成 unhandled rejection
        const message = error instanceof Error ? error.message : "Failed to delete conversation";
        set({ error: message, isDeleting: false });
      }
    },

    sendMessage: async (content: string, target = "auto") => {
      const ready = prepareConversation(get());
      if (!ready) return;
      if (ready !== true) await ready;
      const { guest, currentConversationId: newConversationId } = get();

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content,
        timestamp: new Date(),
      };

      const messagesBeforeSend = get().currentMessages;

      set((state) => ({
        currentMessages: [...state.currentMessages, userMessage],
        isSending: true,
        error: null,
      }));

      let reply: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        timestamp: new Date(),
        content: "",
        isStreaming: true,
      };
      try {
        const response = await requestAnswer(guest, content, messagesBeforeSend, newConversationId, target);
        for await (const event of readEvents(response)) {
          reply = applyEvent(reply, event);
          if (event.type === "error") set({ error: event.error });
          if (event.type !== "sources")
            set((state) => ({ currentMessages: upsertReply(state.currentMessages, reply) }));
        }
        set({ isSending: false });
        if (guest) return;
        // Move current conversation to top immediately (instant feedback)
        set((state) => {
          const idx = state.conversations.findIndex((c) => c.id === newConversationId);
          if (idx > 0) {
            const convos = [...state.conversations];
            const [moved] = convos.splice(idx, 1);
            convos.unshift({ ...moved, updatedAt: new Date() });
            return { conversations: convos };
          }
          if (idx === 0) {
            return {
              conversations: state.conversations.map((c, i) => (i === 0 ? { ...c, updatedAt: new Date() } : c)),
            };
          }
          return {};
        });

        // After a delay, refresh conversation list to pick up server-generated title
        // (SSE title event gives instant feedback; this is the safety net)
        // Refresh after a delay to pick up server-generated title
        // (title is generated asynchronously after stream closes)
        setTimeout(() => {
          void get()
            .loadConversations()
            .catch(() => {});
        }, 5000);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to send message";
        set({ error: message, isSending: false });

        set((state) => ({
          currentMessages: state.currentMessages.filter((m) => ![userMessage.id, reply.id].includes(m.id)),
        }));

        throw error;
      }
    },

    loadConversations: async () => {
      set({ isLoading: true, error: null });
      try {
        const response = await fetch("/api/chat/conversations");
        if (!response.ok) {
          throw new Error("Failed to load conversations");
        }

        const { data } = await response.json();
        set({ conversations: data, isLoading: false });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to load conversations";
        set({ error: message, isLoading: false });
        throw error;
      }
    },

    updateConversationTitle: async (id: string, title: string) => {
      // Optimistic update
      set((state) => ({
        conversations: state.conversations.map((c) => (c.id === id ? { ...c, title } : c)),
      }));

      try {
        await fetch(`/api/chat/conversations/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        });
      } catch (error) {
        console.error("Failed to update conversation title:", error);
      }
    },

    clearCurrentConversation: () => {
      set({ currentConversationId: null, currentMessages: [] });
    },

    setError: (error: string | null) => {
      set({ error });
    },
  }));
