# Sapphire Studio — AI 工作站与 CMS 后台

基于 Next.js 16、React 19、Supabase（PostgreSQL + `pgvector`）和 Shadcn UI 构建的 AI 工作站，集成了流式 AI 智能对话、个人知识库 `pgvector` 语义检索问答、CMS 模型平台管理、用户与微信用户管理、细粒度 RBAC 权限控制及数据分析看板。

## 核心特性

- **双通道 AI 对话** — 自动识别或手动切换「通用 AI」与「问作者」；SSE 流式输出，支持多轮对话持久化与满 20 条自动摘要
- **手写 ReAct 循环与反思** — 自控多步工具调用循环（上限 12 轮兜底），基于工具置信度做零额外 LLM 开销的结果自检
- **免 Key 联网深度调研** — Bing 主源 + DuckDuckGo 降级搜索、`cheerio` 网页正文提取、`research` 并行多页抓取汇总
- **个人知识库 RAG（`pgvector` 1024 维）** — `/cms/knowledge` 可视化配置百炼 / 硅基流动 / 智谱 / OpenAI 向量模型，Markdown 标题段落切分、HNSW 余弦索引、`match_knowledge_chunks` RPC 检索与存量文档一键重建向量；访客走固定回复零开销隔离
- **多平台模型管理** — `/cms/models` 动态切换启用中的聊天模型平台（DeepSeek / 智谱 GLM），密钥服务端存储、接口脱敏返回，支持一键连通性测试与环境变量回退
- **混合认证与 RBAC 权限** — 前端 SHA-256 预哈希 + 服务端 bcrypt + HttpOnly JWT Cookie；超级管理员（`user_type = 'admin'`）与基于 `module:action` 角色并集的细粒度权限隔离
- **现代交互界面** — Tailwind CSS v4 + Shadcn UI + 明暗/多主题切换 + Three.js 首页交互粒子波 + 移动端响应式适配

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并填写基础配置：

```env
# Supabase（必填）
NEXT_PUBLIC_SUPABASE_URL="your-supabase-project-url"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"

# 认证与密码盐值（必填）
JWT_SECRET="your-jwt-secret"
NEXT_PUBLIC_PASSWORD_SALT="your-strong-random-salt"

# 聊天模型兜底配置（可选，优先使用 /cms/models 中启用的平台）
DEEPSEEK_API_KEY="your-deepseek-api-key"
DEEPSEEK_BASE_URL="https://api.deepseek.com/v1"

# 个人知识库 1024 维向量兜底配置（可选，优先使用 /cms/knowledge 中启用的配置）
# RAG_EMBEDDING_BASE_URL="https://dashscope.aliyuncs.com/compatible-mode/v1"
# RAG_EMBEDDING_MODEL="text-embedding-v3"
# RAG_EMBEDDING_API_KEY=""
# RAG_MIN_SCORE="0.4"
```

### 3. 初始化数据库

- **全新安装**：在 Supabase SQL Editor 中执行 `supabase/init.sql`。
- **存量升级**：按文件名日期顺序执行 `supabase/migrations/` 下的增量 SQL 脚本（个人知识库详情参见 `docs/personal-rag.md`）。

### 4. 启动开发服务器

```bash
npm run dev
```

默认访问 `http://localhost:3000`。

## 项目结构

```text
src/
├── app/
│   ├── api/
│   │   ├── ai-providers/      # 聊天模型平台 CRUD 与连通性测试（仅超管）
│   │   ├── ask/               # 访客「问作者」公开端点（固定回复 + 速率限制）
│   │   ├── auth/              # CMS 登录/登出 + 微信用户登录/绑定
│   │   ├── chat/              # 登录用户对话 SSE 接口 + 会话/消息 CRUD
│   │   ├── dashboard/         # 仪表盘统计数据接口
│   │   ├── health/            # 健康检查 (/api/health)
│   │   ├── knowledge/         # 知识库文档管理、一键重建向量 + embedding/ 配置测活（仅超管）
│   │   ├── permissions/       # 权限列表
│   │   ├── roles/             # 角色管理
│   │   ├── users/             # CMS 用户管理
│   │   └── wechat-users/      # 微信用户管理
│   ├── (main)/cms/            # 受保护的 CMS 后台（dashboard / users / wechat-users / roles / models / knowledge）
│   ├── chat/                  # AI 对话工作站 (/chat)
│   └── mbti/                  # MBTI 页面
├── components/
│   ├── chat/                  # 消息列表、输入框、多轮工具 Trace 与知识库引用卡片
│   ├── data-table/            # TanStack Table 可复用数据表格
│   ├── sidebar/               # 后台侧边栏与主题控制
│   └── ui/                    # Shadcn UI 组件
├── config/
│   ├── agents.ts              # Agent 配置（Sapphire AI / 深度思考）
│   └── app-config.ts          # 站点配置
├── lib/
│   ├── ai-client.ts           # OpenAI 兼容模型客户端工厂
│   ├── ai-config.ts           # 环境变量模型兜底配置
│   ├── chat-intent.ts         # 问作者 / 通用 AI 意图识别
│   ├── supabase-admin.ts      # 绕过 RLS 的服务端管理员客户端
│   ├── auth.ts / crypto.ts    # SHA-256 + bcrypt 密码工具
│   └── jwt.ts                 # JWT 签发校验与 requireAuth()
├── middleware/auth-middleware.ts # 路由级鉴权与超管专属路由拦截
├── navigation/                # 侧边栏菜单配置
├── services/
│   ├── chatService.ts         # 手写 ReAct 循环 + SSE + 消息落库 + 自动标题
│   ├── agentReflection.ts     # 工具结果置信度反思
│   ├── aiProviderService.ts   # 聊天模型平台 CRUD 与运行时解析
│   ├── embeddingConfigService.ts # 1024 维 Embedding 配置与 DB/ENV 优先级解析
│   ├── knowledge.ts           # Markdown 切分、1024 维向量请求、一键重建与混合检索
│   ├── knowledge-storage.ts   # 知识库分片存储与 match_knowledge_chunks RPC
│   ├── author-answer.ts       # 问作者流式回答生成与访客固定回复
│   ├── conversationService.ts / messageService.ts / summaryService.ts
│   └── userService.ts / wechatUserService.ts / permissionService.ts
├── stores/
│   ├── chat/                  # Zustand 对话状态与 SSE 流消费器 (stream.ts)
│   └── preferences/           # 界面主题偏好
├── tools/                     # AI 工具集（webSearch / fetchWebPage / research 等）
└── types/                     # 全局与模块类型定义
```

## AI 对话与知识库检索

### 双通道流程

```text
浏览器 (chat-store.ts)
  ├─ 未登录访客 ──► POST /api/ask ──► 固定回复文案（零 DB / 零向量 / 零 LLM 调用）
  │
  └─ 登录用户 ────► POST /api/chat (SSE)
                      ├─ 问作者 (authorAnswer)
                      │    ├─ Embedding 1024 维向量化 ──► Supabase RPC: match_knowledge_chunks (HNSW)
                      │    ├─ 未配置或未同步时自动回退关键词重合度检索
                      │    └─ 推送 sources 原文片段 + streamText 生成带 [1] 引用回答
                      │
                      └─ 通用 AI (chatService)
                           ├─ 手写 ReAct 循环：streamText + 工具调用 + agentReflection 自检
                           ├─ SSE 事件流：text → tool-call → tool-result → reflection → done
                           └─ 后处理：保存消息与 trace → 自动标题 → 满 20 条触发历史摘要
```

### 已挂载联网工具

| 工具 | 数据源 | 说明 |
| --- | --- | --- |
| `webSearch` | Bing 主源 → DuckDuckGo 降级 | 免 API Key 联网搜索 |
| `fetchWebPage` | 任意公开网页 | `cheerio` 去噪提取网页正文 |
| `research` | 搜索 + 并行正文抓取 | 一次搜索并并发提取前 3 篇正文汇总 |

### SSE 事件类型

| 事件 | 方向 | 说明 |
| --- | --- | --- |
| `sources` | Server → Client | 问作者命中的知识库片段与检索模式（`semantic` / `keyword`） |
| `text` | Server → Client | 流式文本增量 |
| `tool-call` | Server → Client | 工具调用开始（含轮次 `step` 与思考 `thought`） |
| `tool-result` | Server → Client | 工具执行结果（含 `confidence` 与耗时 `latencyMs`） |
| `tool-error` | Server → Client | 工具调用失败 |
| `reflection` | Server → Client | 工具结果低置信度或报错时的自检提示 |
| `done` / `error` | Server → Client | 流正常结束 / 异常信息 |

## 技术栈

| 类别 | 技术 |
| --- | --- |
| 框架 | Next.js 16 (App Router + Turbopack) + React 19 |
| 语言 | TypeScript 5.7 |
| 数据库与向量 | Supabase (PostgreSQL + `pgvector` 1024 维 HNSW 索引) |
| UI | Shadcn UI + Radix UI + Tailwind CSS v4 |
| AI SDK | Vercel AI SDK v7 (`ai` + `@ai-sdk/openai`) |
| 状态管理 | Zustand v5 + TanStack React Query v5 |
| 表单与校验 | React Hook Form + Zod |
| 图表与 3D | Recharts + React Three Fiber / Three.js |
| 测试 | Jest + Playwright |

## 可用脚本

```bash
npm run dev                    # 启动开发服务器 (http://localhost:3000)
npm run build                  # 构建生产版本（交付前必跑）
npm run start                  # 启动生产服务器
npm run lint                   # 运行 ESLint
npm run format                 # 格式化代码 (Prettier)
npm run format:check           # 检查代码格式
npm run test:jest              # 运行 Jest 单元与接口测试
npm run test:playwright:smoke  # 运行 Playwright 前端冒烟测试 (@smoke)
npm run test:playwright:e2e    # 运行完整 Playwright E2E 测试
npm run test:all               # 运行全部测试（提交前必跑）
```

### 本地 Playwright 测试说明

运行 `npx playwright test --ui` 或 `npm run test:playwright:e2e` 时，默认自动启动独立的测试站点（`http://127.0.0.1:3100`）与只读 Supabase 模拟服务（端口 `3101`），可与 `3000` 端口的开发服务器并行运行，无需本地安装数据库。如需针对外部已启动站点测试，可显式设置 `PLAYWRIGHT_BASE_URL`。

## 开发规范

1. **数据库与密钥安全** — 服务端管理操作统一走 `services/` 层；`supabaseAdmin` 仅限服务端使用，所有平台密钥返回前端前必须脱敏，严禁写入源码、日志或测试快照。
2. **权限控制** — `/cms/models` 与 `/cms/knowledge` 仅限超级管理员（`user_type = 'admin'`）；修改用户或角色权限时须同时覆盖允许与拒绝测试。
3. **新增工具 / Agent** — 工具在 `src/tools/` 下按目录定义并导出至 `src/tools/index.ts`；Agent 在 `src/config/agents.ts` 中维护。
4. **交付验证** — 改动文件执行 `npx eslint`、`npx prettier --check` 与 `npm run build`，提交前确保 `npm run test:all` 全部通过（测试数据使用 `ghp_` 前缀）。

---

**Sapphire Studio** — AI 工作站 v2.0.0
