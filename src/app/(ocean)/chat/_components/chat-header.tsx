"use client";
import { useEffect, useState, type ReactNode } from "react";

import Link from "next/link";

import { Menu, Search, SquarePen, LayoutDashboard, LogIn, PanelLeft, CircleUserRound } from "lucide-react";

import { ChatSidebar } from "@/components/chat/chat-sidebar";
import { AccountSwitcher } from "@/components/sidebar/account-switcher";
import { cn } from "@/lib/utils";
import { useChatStore } from "@/stores/chat";

import { ChatSearchDialog } from "./chat-search-dialog";
import { ThemeSettings } from "./theme-settings";

export function ChatHeader({
  defaultOcean,
  guest,
  cmsHref,
  children,
}: {
  defaultOcean: boolean;
  guest: boolean;
  cmsHref: string | null;
  children: ReactNode;
}) {
  const [useOceanDefault, setUseOceanDefault] = useState(defaultOcean);
  const [expanded, setExpanded] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const reset = useChatStore((s) => s.setCurrentConversation);
  const busy = useChatStore((s) => s.isSending || s.isCreating);
  const load = useChatStore((s) => s.loadConversations);
  useEffect(() => {
    if (!guest) void load().catch(() => {});
  }, [guest, load]);
  function toggle() {
    if (window.matchMedia("(max-width: 800px)").matches) setDrawer(!drawer);
    else setExpanded(!expanded);
  }
  function fresh() {
    reset(null);
    setDrawer(false);
  }
  return (
    <div
      className={cn("studio", { dark: useOceanDefault })}
      data-wide={expanded}
      data-open={drawer}
      onKeyDown={(e) => {
        if (e.key === "Escape") setDrawer(false);
      }}
    >
      {drawer && <button className="studio-shade" aria-label="关闭菜单" onClick={() => setDrawer(false)} />}
      <aside className="studio-nav">
        <div className="rail-heading">
          <button className="rail-brand nav-label" onClick={fresh} disabled={busy}>
            <span className="studio-avatar" aria-hidden />
            Sapphire
          </button>
          {!guest && (
            <button
              className="studio-icon nav-label"
              disabled={busy}
              aria-label="搜索对话"
              onClick={() => setSearch(true)}
            >
              <Search size={17} />
            </button>
          )}
          <button className="studio-icon" aria-label="切换侧栏" onClick={toggle}>
            <PanelLeft size={17} />
          </button>
        </div>
        <button className="nav-link font-medium" title="新对话" onClick={fresh} disabled={busy}>
          <SquarePen size={16} />
          <span className="nav-label">发起新对话</span>
        </button>
        {cmsHref && (
          <Link className="nav-link" href={cmsHref} title="管理后台">
            <LayoutDashboard size={16} />
            <span className="nav-label">管理后台</span>
          </Link>
        )}
        <div className="nav-label mt-5 flex min-h-0 flex-1 flex-col">
          <h2 className="flex h-8 shrink-0 items-center px-4 font-normal opacity-65">
            {guest ? "了解 Sapphire611" : "最近对话"}
          </h2>
          {guest ? (
            <div className="overflow-y-auto">
              {["你的工作经历有哪些？", "你做过哪些个人项目？", "你的技术栈是什么？", "你的教育背景是什么？"].map(
                (question) => (
                  <button
                    className="topic-link"
                    key={question}
                    disabled={busy}
                    onClick={() => {
                      setDrawer(false);
                      window.dispatchEvent(new CustomEvent("studio-question", { detail: question }));
                    }}
                  >
                    {question}
                  </button>
                ),
              )}
            </div>
          ) : (
            <ChatSidebar close={() => setDrawer(false)} />
          )}
        </div>
        <div className="rail-footer">
          {guest ? (
            <Link className="rail-user" href="/login" title="登录后可使用通用 AI 和保存对话">
              <CircleUserRound size={23} />
              <span className="nav-label">访客 · 登录</span>
            </Link>
          ) : (
            <AccountSwitcher compact />
          )}
          <ThemeSettings useOceanDefault={useOceanDefault} onChoose={() => setUseOceanDefault(false)} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-2 px-3 sm:px-6">
          <button className="studio-icon mobile-menu" onClick={toggle} aria-label="打开菜单">
            <Menu size={21} />
          </button>
          <button
            className="mobile-brand items-center gap-2 text-lg font-medium tracking-tight"
            onClick={fresh}
            disabled={busy}
          >
            <span className="studio-avatar" aria-hidden />
            Sapphire<span className="text-sm opacity-55">Studio</span>
          </button>
          <div className="ml-auto flex items-center gap-3">
            {guest ? (
              <Link
                className="inline-flex items-center gap-2 rounded-full bg-[#bdeaff] px-5 py-2.5 text-sm font-medium text-[#102958] hover:bg-[#99ceff]"
                href="/login"
              >
                <LogIn size={16} />
                登录
              </Link>
            ) : null}
          </div>
        </header>
        {children}
      </div>
      {!guest && !busy && <ChatSearchDialog open={search} onOpenChange={setSearch} />}
    </div>
  );
}
