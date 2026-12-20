"use client";
import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import {
  ArrowUp,
  ChevronDown,
  Plus,
  Check,
  LoaderCircle,
  BriefcaseBusiness,
  GraduationCap,
  CodeXml,
  Gem,
} from "lucide-react";

import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { aboutAuthor, type ChatTarget } from "@/lib/chat-intent";
import { useChatStore } from "@/stores/chat";

import { ProjectCollage } from "./project-collage";

const suggestions = [
  { label: "工作经历", icon: BriefcaseBusiness, question: "你的工作经历有哪些？" },
  { label: "个人项目", icon: CodeXml, question: "你做过哪些个人项目？" },
  { label: "教育背景", icon: GraduationCap, question: "你的教育背景是什么？" },
  { label: "AI 工作站", icon: Gem, question: "你是怎么开发 Sapphire Studio 的？" },
];
const modes = new Map<ChatTarget, string>([
  ["auto", "自动"],
  ["author", "问作者"],
  ["assistant", "通用 AI"],
]);

function requiresLogin(guest: boolean, mode: ChatTarget, text: string, author: boolean) {
  return guest && (mode === "assistant" || Boolean(text.trim() && !author));
}
export function ChatInput({ empty }: { empty: boolean }) {
  const [text, setText] = useState("");
  const guest = useChatStore((s) => s.guest);
  const defaultMode = useChatStore((s) => (s.guest ? "author" : "auto"));
  const [mode, setMode] = useState<ChatTarget>(defaultMode);
  const [menu, setMenu] = useState(false);
  const [ideas, setIdeas] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const previous = useChatStore((s) => s.currentMessages.filter((m) => m.role === "user").at(-1)?.content);
  const busy = useChatStore((s) => s.isCreating || s.isSending || s.isLoadingMessages);
  const send = useChatStore((s) => s.sendMessage);
  const author = aboutAuthor(text, previous, mode);
  const needLogin = requiresLogin(guest, mode, text, author);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(172, el.scrollHeight) + "px";
    }
  }, [text]);
  useEffect(() => {
    function fill(e: Event) {
      setText((e as CustomEvent<string>).detail);
      setMode(defaultMode);
      ref.current?.focus();
    }
    window.addEventListener("studio-question", fill);
    return () => window.removeEventListener("studio-question", fill);
  }, [defaultMode]);
  function choose(q: string) {
    setText(q);
    setMode(defaultMode);
    setIdeas(false);
    ref.current?.focus();
  }
  async function submit() {
    if (!text.trim() || busy || needLogin) return;
    const value = text.trim();
    setText("");
    try {
      await send(value, mode);
    } catch {
      setText(value);
    }
  }
  const options = suggestions.map(({ label, question, icon: Icon }) => (
    <button key={label} type="button" onClick={() => choose(question)}>
      <Icon size={17} />
      {label}
    </button>
  ));
  return (
    <div className="studio-compose">
      {empty && (
        <>
          <ProjectCollage choose={choose} />
          <div className="studio-greeting">
            <h1>
              你好，我是 <span>Sapphire611</span>
            </h1>
            <p>想聊聊我的经历，还是一起解决个问题？</p>
            <button type="button" onClick={() => choose("介绍一下你自己")}>
              认识我
            </button>
          </div>
        </>
      )}
      <div className="relative z-10 mx-auto w-full">
        <form
          className="studio-pill"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Popover open={ideas} onOpenChange={setIdeas}>
            <PopoverTrigger asChild>
              <button type="button" className="studio-icon" aria-label="提问灵感">
                <Plus size={23} />
              </button>
            </PopoverTrigger>
            <PopoverContent className="studio-options" align="start">
              {options}
            </PopoverContent>
          </Popover>
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={1}
            maxLength={guest ? 500 : undefined}
            aria-label="你的问题"
            placeholder="问问 Sapphire…"
          />
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger asChild>
              <button type="button" className="mode-button">
                {modes.get(mode)}
                <ChevronDown size={15} />
              </button>
            </PopoverTrigger>
            <PopoverContent className="studio-options" align="end">
              {Array.from(modes, ([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setMode(key);
                    setMenu(false);
                  }}
                >
                  {label}
                  {key === mode && <Check size={16} className="ml-auto" />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          <button type="submit" aria-label="提问" className="studio-send" disabled={busy || !text.trim() || needLogin}>
            {busy ? <LoaderCircle size={20} className="animate-spin" /> : <ArrowUp size={21} />}
          </button>
        </form>
        {needLogin ? (
          <p className="route-note">
            <Link href="/login">登录使用通用 AI</Link>，或切换到
            <button onClick={() => setMode("author")}>问作者</button>
          </p>
        ) : text.trim() ? (
          <p className="route-note">{author ? "将根据 Sapphire611 的公开资料回答" : "将由通用 AI 回答"}</p>
        ) : empty ? (
          <div className="studio-suggestions">{options}</div>
        ) : (
          <p className="route-note">AI 回答可能有误，请核对重要信息。</p>
        )}
      </div>
    </div>
  );
}
