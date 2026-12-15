# Sapphire Studio 项目指引

本仓库包含 AI 聊天工作站和 CMS 后台。使用 Next.js 16 App Router、React 19、TypeScript、Supabase 和 Tailwind CSS 4。
先读对应模块的实现和测试。README.md 介绍本地配置，CLAUDE.md 详述聊天流程与权限模型。版本和脚本以 package.json 为准。

## 本地开发

- 按 README 使用 npm。缺少依赖时运行 `npm install`，已有依赖时直接运行 `npm run dev`。默认地址为 http://localhost:3000。
- 参照 `.env.example` 配置本地环境。不要将真实密钥写入源码、日志或测试快照。Supabase 管理客户端仅用于服务端。
- 数据库初始化 SQL 位于 `supabase/init.sql`，增量变更见 `supabase/migrations/`。当前没有 `npm run init-db` 脚本。
- TypeScript 开启严格模式，`@/` 指向 `src/`。遵循 .prettierrc 的双引号、分号、两空格缩进和 120 列行宽。

## 修改入口

- 聊天请求从 `src/app/api/chat/route.ts` 进入 `src/services/chatService.ts`。修改 SSE 事件时同步检查 `src/types/chat/` 和 `src/stores/chat/` 的消费逻辑。
- Agent 配置见 `src/config/agents.ts`，工具实现见 `src/tools/`。模型选择由 `src/services/aiProviderService.ts` 解析，优先使用 CMS 启用的平台。保持接口返回的密钥脱敏。
- CMS 页面位于 `src/app/cms/`。更改访问权限时一并检查 `src/proxy.ts`、`src/middleware/auth-middleware.ts`、`src/navigation/` 和对应 API 的服务端校验。
- `users.user_type = 'admin'` 表示超级管理员。普通用户取已分配角色的权限并集。`role_super_admin` 不可分配。修改用户或角色时覆盖允许和拒绝两类测试。

## 验证

- 单元测试运行 `npm run test:jest`。按文件验证可用 `npm run test:jest -- --coverage=false --runInBand --runTestsByPath src/__tests__/lib/fetch-with-timeout.test.ts`。
- 前端关键流程运行 `npm run test:playwright:smoke`。提交前按项目约定运行 `npm run test:all`，使用测试环境和带 `ghp_` 前缀的测试数据。
- 用 `npx eslint <文件路径>` 和 `npx prettier --check <文件路径>` 检查有改动的源码。每次完成工作后都运行一次 `npm run build`，检查类型和静态生成错误。修复后重新构建，并在交付时说明构建结果。
