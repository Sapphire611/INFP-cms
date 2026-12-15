import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { verify } from "jsonwebtoken";
import { ArrowRight, Bot, Sparkles, Zap, MessageSquare, Cpu } from "lucide-react";

import type { JWTPayload } from "@/lib/jwt";

async function getAuthPayload(): Promise<JWTPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth-token")?.value;
    if (!token) return null;
    return verify(token, process.env.JWT_SECRET ?? "") as JWTPayload;
  } catch {
    return null;
  }
}

export default async function LandingPage() {
  const payload = await getAuthPayload();

  if (payload) {
    redirect("/chat");
  }

  return (
    <div className="bg-background relative min-h-screen overflow-hidden">
      {/* Background ambient */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="bg-primary/5 absolute top-[-20%] left-[-10%] h-[500px] w-[500px] rounded-full blur-[120px]" />
        <div className="absolute right-[-5%] bottom-[-10%] h-[400px] w-[400px] rounded-full bg-indigo-500/5 blur-[100px]" />
        <div className="absolute top-[40%] left-[50%] h-[300px] w-[300px] rounded-full bg-purple-500/5 blur-[80px]" />
      </div>

      {/* Header */}
      <header className="bg-background/80 relative flex items-center justify-between border-b px-6 py-4 backdrop-blur-sm">
        <Link
          href="/"
          className="from-primary to-primary/60 bg-gradient-to-r bg-clip-text text-xl font-bold tracking-tight text-transparent"
        >
          Sapphire Studio
        </Link>
        <nav className="flex items-center gap-3">
          <Link href="/cms/login" className="text-muted-foreground hover:text-foreground text-sm transition-colors">
            管理员
          </Link>
          <Link href="/login" className="text-foreground hover:text-primary text-sm font-medium transition-colors">
            登录
          </Link>
          <button
            disabled
            className="bg-muted text-muted-foreground/50 inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-all"
          >
            免费注册
          </button>
        </nav>
      </header>

      {/* Hero */}
      <section className="relative mx-auto max-w-4xl px-6 pt-28 pb-20 text-center">
        {/* Floating chip */}
        <div className="bg-card/80 animate-in fade-in slide-in-from-bottom-4 mb-8 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium shadow-sm backdrop-blur-sm duration-700">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
          </span>
          基于 DeepSeek AI 大模型
        </div>

        <h1 className="animate-in fade-in slide-in-from-bottom-4 text-5xl leading-tight font-bold tracking-tight duration-700 md:text-7xl">
          <span className="from-foreground via-foreground to-foreground/60 bg-gradient-to-r bg-clip-text text-transparent">
            你的{" "}
          </span>
          <span className="from-primary bg-gradient-to-r via-indigo-500 to-purple-500 bg-clip-text text-transparent">
            AI 智能工作站
          </span>
        </h1>

        <p className="text-muted-foreground animate-in fade-in slide-in-from-bottom-4 mx-auto mt-6 max-w-2xl text-lg leading-relaxed delay-150 duration-700 md:text-xl">
          不只是聊天——深度理解上下文，自动总结对话，多轮连续推理。 一个真正懂你的 AI 助手，随时待命。
        </p>

        <div className="animate-in fade-in slide-in-from-bottom-4 mt-10 flex items-center justify-center gap-4 delay-300 duration-700">
          <Link
            href="/chat"
            className="bg-primary text-primary-foreground shadow-primary/25 hover:bg-primary/90 hover:shadow-primary/30 inline-flex items-center gap-2 rounded-xl px-8 py-4 text-base font-semibold shadow-lg transition-all hover:scale-105 hover:shadow-xl"
          >
            开始使用
            <ArrowRight className="h-5 w-5" />
          </Link>
          <button
            disabled
            className="bg-muted text-muted-foreground/50 inline-flex cursor-not-allowed items-center gap-2 rounded-xl border px-8 py-4 text-base font-semibold transition-all"
          >
            创建账户
          </button>
        </div>

        {/* Floating icon decorations */}
        <div className="absolute top-16 left-8 animate-bounce opacity-20 duration-[4s]">
          <Cpu className="text-primary h-8 w-8" />
        </div>
        <div className="absolute top-24 right-12 animate-bounce opacity-20 delay-1000 duration-[5s]">
          <Sparkles className="h-6 w-6 text-indigo-500" />
        </div>
        <div className="absolute bottom-0 left-[15%] animate-pulse opacity-15 duration-[6s]">
          <Bot className="h-10 w-10 text-purple-500" />
        </div>
      </section>

      {/* Features */}
      <section className="relative mx-auto grid max-w-5xl gap-5 px-6 pb-32 md:grid-cols-3">
        {[
          {
            icon: Bot,
            title: "多模型对话",
            desc: "DeepSeek 大模型驱动，支持长上下文理解，复杂问题深度推理。",
            gradient: "from-blue-500/10 to-blue-500/5",
            iconColor: "text-blue-500",
          },
          {
            icon: MessageSquare,
            title: "智能记忆",
            desc: "对话自动摘要归档，支持随时回溯历史聊天记录，上下文永不丢失。",
            gradient: "from-indigo-500/10 to-indigo-500/5",
            iconColor: "text-indigo-500",
          },
          {
            icon: Zap,
            title: "Agent 扩展",
            desc: "模块化 Agent 架构，未来可接入人格分析、写作辅助、代码助手等更多能力。",
            gradient: "from-purple-500/10 to-purple-500/5",
            iconColor: "text-purple-500",
          },
        ].map(({ icon: Icon, title, desc, gradient, iconColor }) => (
          <div
            key={title}
            className="group bg-card hover:shadow-primary/5 hover:border-primary/20 relative rounded-2xl border p-8 transition-all duration-300 hover:shadow-lg"
          >
            <div
              className={`absolute inset-0 rounded-2xl bg-gradient-to-br ${gradient} opacity-0 transition-opacity duration-300 group-hover:opacity-100`}
            />
            <div className="relative z-10">
              <div className="bg-muted mb-5 inline-flex rounded-xl p-3 transition-transform duration-300 group-hover:scale-110">
                <Icon className={`h-6 w-6 ${iconColor}`} />
              </div>
              <h3 className="group-hover:text-primary mb-2 text-lg font-semibold transition-colors">{title}</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">{desc}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Footer */}
      <footer className="bg-muted/20 relative border-t">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-6 py-12 md:flex-row">
          <div className="text-muted-foreground flex items-center gap-2 text-sm">
            <span className="from-primary to-primary/60 bg-gradient-to-r bg-clip-text font-semibold text-transparent">
              Sapphire Studio
            </span>
            <span>— AI 智能工作站</span>
          </div>
          <p className="text-muted-foreground text-xs">
            &copy; {new Date().getFullYear()} Sapphire Studio. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
