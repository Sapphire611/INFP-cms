"use client";
import { useChatStore } from "@/stores/chat";

import { ConversationItem } from "./conversation-item";

export function ChatSidebar({ close }: { close: () => void }) {
  const conversations = useChatStore((s) => s.conversations);
  const select = useChatStore((s) => s.setCurrentConversation);
  const remove = useChatStore((s) => s.deleteConversation);
  const id = useChatStore((s) => s.currentConversationId);
  const loading = useChatStore((s) => s.isLoading);
  const busy = useChatStore((s) => s.isSending || s.isLoadingMessages || s.isCreating);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-1" inert={busy}>
      {!conversations.length && <p className="px-2 opacity-55">{loading ? "正在加载…" : "还没有保存的对话"}</p>}
      {conversations.map((c) => (
        <ConversationItem
          key={c.id}
          conversation={c}
          isActive={id === c.id}
          onDelete={() => remove(c.id)}
          onSelect={() => {
            select(c.id);
            close();
          }}
        />
      ))}
    </div>
  );
}
