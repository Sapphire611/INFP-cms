## Project Overview

**Sapphire Studio** is an AI workstation and CMS backend built on Next.js 16, React 19, TypeScript, Supabase (PostgreSQL + `pgvector`), and Tailwind CSS v4 / Shadcn UI. It provides a dual-channel AI chat experience — general ReAct tool-calling AI (`webSearch`, `fetchWebPage`, `research`) and a personal knowledge base RAG channel ("问作者", 1024-dim Embedding + Supabase `pgvector` HNSW index, with static zero-cost replies for unauthenticated guests) — alongside a RBAC-protected CMS backend.

**Branding**: "Sapphire Studio — AI 工作站"

## AI Tech Stack

```text
┌──────────────────────────────────────────────────────────────────────┐
│                            AI Tech Stack                             │
├──────────────────┬───────────────────────────────────────────────────┤
│  Chat UI         │  React 19 + Zustand vanilla store + SSE streaming │
│                  │  Intent routing: 自动 / 问作者 / 通用 AI          │
├──────────────────┼───────────────────────────────────────────────────┤
│  Chat Model      │  CMS「模型管理」(/cms/models) 启用的平台          │
│                  │  DeepSeek / 智谱 GLM（OpenAI 兼容，密钥脱敏）     │
│                  │  未配置时回退 DEEPSEEK_* 环境变量                 │
├──────────────────┼───────────────────────────────────────────────────┤
│  Personal RAG    │  CMS「个人知识库」(/cms/knowledge) 1024 维配置    │
│  (问作者)        │  百炼 / 硅基流动 / 智谱 / OpenAI / 自定义 + ENV   │
│                  │  Supabase pgvector (vector(1024) + HNSW + RPC)    │
│                  │  未配置/未同步回退关键词检索；访客走本地固定回复  │
├──────────────────┼───────────────────────────────────────────────────┤
│  Tools           │  research     → 搜索并并发读取前 3 篇网页正文     │
│  (通用 AI)       │  webSearch    → Bing 主源 + DuckDuckGo 降级       │
│                  │  fetchWebPage → cheerio 提取网页正文              │
├──────────────────┼───────────────────────────────────────────────────┤
│  Agent & Memory  │  手写 ReAct 循环 (MAX_STEPS=12) + agentReflection │
│                  │  Supabase 会话/消息持久化 + 20 条自动触发摘要     │
└──────────────────┴───────────────────────────────────────────────────┘
```

### Core AI Dependencies

| Package          | Version | Purpose                                                               |
| ---------------- | ------- | --------------------------------------------------------------------- |
| `ai`             | ^7.0.8  | Vercel AI SDK v7 — `streamText()`, `generateText()`, `tool()`         |
| `@ai-sdk/openai` | ^4.0.4  | OpenAI-compatible chat provider adapter (DeepSeek / GLM)              |
| `openai`         | ^6.32.0 | Raw OpenAI SDK (used in `summaryService.ts` via `resolveApiConfig()`) |

### Chat Model / Provider (`/cms/models`)

聊天用的平台和密钥在 **CMS「模型管理」（`/cms/models`）** 配置，不再只依赖环境变量：

| 平台     | Base URL                               | 模型示例                               | 凭证                                                 |
| -------- | -------------------------------------- | -------------------------------------- | ---------------------------------------------------- |
| DeepSeek | `https://api.deepseek.com/v1`          | `deepseek-v4-flash`、`deepseek-v4-pro` | `apiKey`                                             |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.6`、`glm-4.5`、`glm-4-flash`    | `apiKey` + 可选 `apiSecret`（拼成 `{key}.{secret}`） |

**解析顺序**（`aiProviderService.resolveApiConfig()`）：

1. 数据库 `ai_providers` 表中 `is_active = true` 的平台（partial unique index 保证全局单活）。
2. Agent 声明的 `model` 在该平台的 `models` 列表里就用它，否则用该平台的 `default_model`。
3. 未启用任何数据库平台（或查询异常）时，回退 `DEEPSEEK_API_KEY` / `DEEPSEEK_BASE_URL` 环境变量。

**密钥安全**：`api_key` / `api_secret` 只经 `supabaseAdmin`（`service_role`）读写，接口返回前一律 `maskProvider()` 打码成 `****xxxx`；编辑时留空表示保持原密钥不变。

### Personal Knowledge Base & `pgvector` RAG (`/cms/knowledge`)

「问作者」通道使用独立的数据库端向量检索管道（不接入通用 ReAct 工具循环）：

1. **访客与登录用户隔离**：
   - 访客请求 `POST /api/ask`（`mode: "local"`）：直接返回 `src/services/author-answer.ts` 中的固定文案（提炼自 `docs/sapphire611-rag.md`），**不查数据库、不调 Embedding、不调聊天模型**，共享进程级 30 次/分钟限流。
   - 登录用户请求 `POST /api/chat`：经 `src/lib/chat-intent.ts`（`aboutAuthor()`）判定为问作者时，走 `authorAnswer(..., "ai")` → `searchKnowledge()`。
2. **Embedding 配置解析顺序**（`src/services/embeddingConfigService.ts`）：
   - 优先读取 `public.embedding_configs` 表中 `is_active = true` 的配置（支持智谱 `embedding-3`、硅基流动 `BAAI/bge-m3`、阿里云百炼 `text-embedding-v3`、OpenAI `text-embedding-3-small` 与自定义兼容接口，密钥同样 `maskEmbeddingConfig()` 脱敏）。
   - 停用或未配置时回退 `RAG_EMBEDDING_BASE_URL` + `RAG_EMBEDDING_MODEL` + `RAG_EMBEDDING_API_KEY` + `RAG_MIN_SCORE` 环境变量。
   - 均未配置时返回 `null`，自动使用中文相邻双字 + 英文单词重合度检索。
3. **固定 1024 维 `pgvector` 与一键重建索引**（`src/services/knowledge.ts` + `knowledge-storage.ts`）：
   - `public.knowledge_chunks` 表使用 `embedding extensions.vector(1024)` + `HNSW (extensions.vector_cosine_ops)` 索引，并预留 `metadata jsonb`（当前记录 Markdown 标题层级，便于后期扩展 PDF 页码/章节）。
   - `embed()` 按 16 段/批请求 `POST {baseURL}/embeddings` 并默认传 `dimensions: 1024`；若原生 1024 维网关因不支持 `dimensions` 字段返回 400，则自动无参重试一次，严格校验输出维度为 `1024` 并做 L2 归一化。
   - 检索通过 `SECURITY INVOKER` + `service_role` 专属的 `match_knowledge_chunks` RPC 在 Postgres 内完成余弦相似度过滤与 Top-3 排序。
   - 切换或首次启用向量模型后，CMS 支持通过 `POST /api/knowledge`（`action: "reindex"`）对存量文档**一键重建向量索引**；存在未同步已发布文档或向量接口偶发故障时，自动平滑回退关键词检索。

## Development

Follow [AGENTS.md](AGENTS.md) for repository rules, verification and commits. See [README.md](README.md) for local setup, database migrations and scripts.

## Architecture

### Directory Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── ai-providers/      # Chat model provider CRUD + [id]/test (super-admin only)
│   │   ├── ask/               # Public guest Q&A endpoint (static replies, rate-limited)
│   │   ├── auth/              # Authentication endpoints (CMS + WeChat)
│   │   ├── chat/              # Chat SSE endpoint (intent routing) + conversations/messages CRUD
│   │   ├── dashboard/         # Dashboard statistics
│   │   ├── health/            # Health check (/api/health)
│   │   ├── knowledge/         # Knowledge CRUD, reindex, and embedding/ config & test (super-admin only)
│   │   ├── permissions/       # Permissions list
│   │   ├── roles/             # Roles CRUD
│   │   ├── users/             # CMS user management
│   │   └── wechat-users/      # WeChat user management
│   ├── (main)/cms/            # Protected CMS pages (dashboard, users, wechat-users, roles, models, knowledge)
│   ├── chat/                  # Main chat workstation (/chat)
│   └── mbti/                  # Public MBTI pages
├── components/
│   ├── ui/                    # Shadcn UI primitives
│   ├── data-table/            # Reusable TanStack Table components
│   ├── sidebar/               # CMS sidebar & theme controls
│   └── chat/                  # Chat UI (Markdown, multi-step tool trace, knowledge source disclosures)
├── config/
│   ├── agents.ts              # Agent definitions (system prompts, preferred models)
│   └── app-config.ts          # App metadata
├── hooks/                     # Custom React hooks (use-auth, use-permissions, etc.)
├── lib/
│   ├── ai-client.ts           # createModelClient(apiKey, baseURL) factory
│   ├── ai-config.ts           # Env fallback config for chat models
│   ├── chat-intent.ts         # Author vs. general AI intent detection & real-name privacy guard
│   ├── supabase-client.ts     # Browser Supabase client
│   ├── supabase-server.ts     # Server Supabase client (RLS)
│   ├── supabase-admin.ts      # Service-role Supabase client (server-only, bypasses RLS)
│   ├── auth.ts / crypto.ts    # SHA-256 + bcrypt password utilities
│   ├── fetch-with-timeout.ts  # Timeout-wrapped fetch helper
│   └── jwt.ts                 # JWT sign/verify, requireAuth()
├── middleware/auth-middleware.ts # Edge/Proxy route protection & SUPER_ADMIN_ONLY_ROUTES guard
├── navigation/                # Sidebar navigation items
├── services/
│   ├── chatService.ts         # Hand-written ReAct loop + SSE + title generation + summary trigger
│   ├── agentReflection.ts     # Zero-LLM-cost tool result confidence/error reflection
│   ├── aiProviderService.ts   # Chat model provider CRUD + resolveApiConfig()
│   ├── embeddingConfigService.ts # 1024-dim Embedding config CRUD + DB/ENV fallback resolution
│   ├── knowledge.ts           # Markdown chunking, 1024-dim embed(), reindexDocuments(), searchKnowledge()
│   ├── knowledge-storage.ts   # knowledge_documents / knowledge_chunks storage & match_knowledge_chunks RPC
│   ├── author-answer.ts       # Author Q&A SSE response & guest static replies
│   ├── messageService.ts      # Message CRUD (Supabase messages table)
│   ├── conversationService.ts # Conversation CRUD
│   ├── summaryService.ts      # Conversation summarization (≥20 messages)
│   ├── userService.ts         # CMS user CRUD
│   ├── wechatUserService.ts   # WeChat user operations
│   └── permissionService.ts   # RBAC permission aggregation & edit-block rules
├── stores/chat/
│   ├── chat-store.ts          # Zustand vanilla store (guest & authenticated chat lifecycle)
│   ├── stream.ts              # SSE frame parser & event reducer
│   └── chat-provider.tsx      # React context provider
├── tools/                     # AI tools (webSearch / fetchWebPage / research, plus utility tools)
└── types/
    ├── ai-provider.ts         # AiProvider presets & secret masking
    ├── embedding-config.ts    # 1024-dim Embedding presets, indexKey builder & secret masking
    ├── permission.ts          # Route permissions & SUPER_ADMIN_ONLY_ROUTES
    └── chat/index.ts          # Message, KnowledgeHit, ToolCallRecord, ChatStreamEvent
```

### CMS Pages

`/cms/dashboard` 数据概览 · `/cms/users` 用户管理 · `/cms/wechat-users` 微信用户 · `/cms/roles` 权限管理 · `/cms/models` 模型管理（仅超管） · `/cms/knowledge` 个人知识库（仅超管）

## AI System Design

### 1. Tools (`src/tools/`)

Three web/research tools are actively exported in `src/tools/index.ts` and passed to `streamText()` (additional standalone tool modules `calculate`, `getCurrentTime`, and `getWeather` also live under `src/tools/` with unit tests). Every tool returns `ToolResult<T>` (`src/tools/types.ts`) containing `metadata { source, confidence, latencyMs }` and graded `error { code, message, retryable, fallback }`.

| Tool           | Source                                 | Auth Required | Description                                                                                                                           |
| -------------- | -------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `research`     | Search + parallel page extraction      | No            | Searches once and fetches the top 3 pages concurrently (`Promise.all`, 2500 chars each), deriving combined `confidence`.              |
| `webSearch`    | Bing (primary) → DuckDuckGo (fallback) | No            | Primary source is always Bing; DuckDuckGo serves as fallback (datacenter IPs hit DDG HTTP 202 anti-bot challenges if DDG is primary). |
| `fetchWebPage` | Any public URL                         | No            | Uses `cheerio` to strip scripts/nav and extract main text (8s timeout, `confidence: 0.85`).                                           |

All `confidence` values are source-reliability priors (constants or result-count tiers) consumed by `src/services/agentReflection.ts` (`CONFIDENCE_FLOOR = 0.8`).

**Adding a new tool:**

1. Create `src/tools/myTool/myTool.tool.ts` using `tool({...})`
2. Return `success(...)` / `failure(...)` from `src/tools/types.ts` with `metadata.confidence`
3. Export it in `src/tools/index.ts`
4. Update agent system prompts in `src/config/agents.ts`
5. Add unit tests (tag `@jest-environment node` if using Node-only libraries like `cheerio`)

### 2. Agent Loop & Reflection (`src/services/chatService.ts` + `agentReflection.ts`)

- **Hand-written ReAct loop**: AI SDK v7 defaults `streamText()` to `stopWhen: isStepCount(1)`. `chatService.ts` runs its own `for (let step = 1; step <= MAX_STEPS; step++)` loop (`MAX_STEPS = 12`), appending `result.responseMessages` after each tool round until the model produces no tool calls (or forcing a final tool-less answer if step 12 is reached).
- **Zero-LLM reflection**: After tool results are appended, `appendReflectionIfNeeded()` checks `success === false` or `metadata.confidence < 0.8` and injects a hint message so the model can retry with better keywords or answer conservatively.
- **Single `done` event**: Emitted once after the entire loop completes.

### 3. SSE Event Types (`src/types/chat/index.ts`)

| Event         | Direction       | Payload                                                                                |
| ------------- | --------------- | -------------------------------------------------------------------------------------- |
| `sources`     | Server → Client | `{ type: "sources", mode: string, hits: KnowledgeHit[] }` — 问作者命中的知识库引用片段 |
| `text`        | Server → Client | `{ type: "text", content: string }`                                                    |
| `tool-call`   | Server → Client | `{ type: "tool-call", toolCallId, toolName, args, step?, thought? }`                   |
| `tool-result` | Server → Client | `{ type: "tool-result", toolCallId, toolName, result, confidence?, latencyMs? }`       |
| `tool-error`  | Server → Client | `{ type: "tool-error", toolCallId, toolName, error, step? }`                           |
| `reflection`  | Server → Client | `{ type: "reflection", step, content }`                                                |
| `done`        | Server → Client | `{ type: "done", finishReason }`                                                       |
| `error`       | Bidirectional   | `{ type: "error", error: string }`                                                     |

## 权限模型 (RBAC)

| 概念                   | 含义                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| `users.user_type`      | `'admin'` = **超级管理员**（绕过全部权限检查，仅可数据库直接维护，前端/API 禁止创建）；`'user'` = 普通用户 |
| `roles` + `user_roles` | 普通用户的权限来源 —— 所有已分配角色的 `module:action` 权限**并集**；`role_super_admin` 禁止分配           |

- **超管专属路由**：`SUPER_ADMIN_ONLY_ROUTES = ["/cms/models", "/cms/knowledge"]`（管理模型平台密钥、Embedding 密钥与公开知识库）。由 `src/proxy.ts` / `auth-middleware.ts`、侧边栏 `superAdminOnly` 以及 `/api/ai-providers/*`、`/api/knowledge/*` 服务端双重校验。
- **角色与用户编辑保护**：超级管理员可操作任意账号；普通管理员仅能编辑自己与非管理员普通用户（`permissionService.userEditBlockReason()`），且不能授予含用户写权限的敏感角色或修改已有用户角色。

## Environment Variables

| Variable                                                                                     | Required | Purpose                                                                         |
| -------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                                                                   | Yes      | Supabase project URL                                                            |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`                                                              | Yes      | Supabase anonymous key                                                          |
| `SUPABASE_SERVICE_ROLE_KEY`                                                                  | Yes      | Server-only Supabase service role key (bypasses RLS)                            |
| `JWT_SECRET`                                                                                 | Yes      | Secret key for CMS JWT tokens                                                   |
| `NEXT_PUBLIC_PASSWORD_SALT`                                                                  | Yes      | Client-side SHA-256 pre-hash salt                                               |
| `DEEPSEEK_API_KEY` / `DEEPSEEK_BASE_URL`                                                     | No       | Fallback chat model credentials when no `/cms/models` provider is active        |
| `RAG_EMBEDDING_BASE_URL` / `RAG_EMBEDDING_MODEL` / `RAG_EMBEDDING_API_KEY` / `RAG_MIN_SCORE` | No       | Fallback 1024-dim embedding config when no `/cms/knowledge` DB config is active |
