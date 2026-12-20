# Sapphire Studio 项目指引

先读对应模块的实现和测试。依赖与脚本以 package.json 为准，使用 npm。安装、环境变量和数据库初始化见 [README.md](README.md)，架构与权限模型见 [CLAUDE.md](CLAUDE.md)。

- TypeScript 使用严格模式，`@/` 指向 `src/`。格式遵循 .prettierrc。
- Supabase 管理客户端仅用于服务端，接口返回的密钥须脱敏。

## 修改入口

- 聊天请求从 `src/app/api/chat/route.ts` 进入 `src/services/chatService.ts`。修改 SSE 事件时同步检查 `src/types/chat/` 和 `src/stores/chat/` 的消费逻辑。
- Agent 配置见 `src/config/agents.ts`，工具实现见 `src/tools/`。模型选择由 `src/services/aiProviderService.ts` 解析，优先使用 CMS 启用的平台。
- CMS 页面位于 `src/app/cms/`。更改访问权限时一并检查 `src/proxy.ts`、`src/middleware/auth-middleware.ts`、`src/navigation/` 和对应 API 的服务端校验。
- `users.user_type = 'admin'` 表示超级管理员。普通用户取已分配角色的权限并集。`role_super_admin` 不可分配。修改认证或权限相关功能时覆盖允许和拒绝两类测试。

## 验证

- 只读排查不运行会产生文件的命令。仅修改说明文档时检查内容和引用即可。
- 修改源码后对相关文件执行 `npx eslint <文件路径>` 和 `npx prettier --check <文件路径>`，运行相关 Jest 测试。前端关键流程还需运行 `npm run test:playwright:smoke`。
- 修改代码、依赖或工程配置后运行 `npm run build`，修复后重新构建，交付时说明结果。
- 提交前运行 `npm run test:all`。使用测试环境和带 `ghp_` 前缀的测试数据。

## 提交

明确调用 GCAP 时遵循 [.claude/commands/gcap.md](.claude/commands/gcap.md)。普通开发任务不自动提交或推送。
