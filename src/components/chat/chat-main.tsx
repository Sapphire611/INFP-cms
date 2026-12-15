"use client";
import { useEffect, useRef } from "react";

import { useChatStore } from "@/stores/chat";

import { ChatInput } from "./chat-input";
import { ChatMessage } from "./chat-message";

export function ChatMain() {
  const messages = useChatStore((s) => s.currentMessages);
  const loading = useChatStore((s) => s.isLoadingMessages);
  const busy = useChatStore((s) => s.isSending);
  const error = useChatStore((s) => s.error);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const empty = !messages.length && !loading;
  useEffect(() => {
    const box = scroll.current;
    if (box && (follow.current || messages.at(-1)?.role === "user")) box.scrollTop = box.scrollHeight;
  }, [messages]);
  return (
    <main className="studio-main" data-empty={empty}>
      {!empty && (
        <div
          ref={scroll}
          className="min-h-0 flex-1 overflow-y-auto"
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
          }}
        >
          <div className="mx-auto max-w-[808px] space-y-7 px-5 py-7">
            {loading ? <p>加载中…</p> : messages.map((m) => <ChatMessage key={m.id} message={m} />)}
            {busy && messages.at(-1)?.role === "user" && (
              <p role="status" className="animate-pulse text-sm text-blue-500">
                正在思考…
              </p>
            )}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mx-auto max-w-xl px-5 py-2 text-sm text-red-500">
          {error}
        </p>
      )}
      <ChatInput empty={empty} />
    </main>
  );
}
