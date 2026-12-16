# 个人知识库问答（Supabase pgvector · 1024 维）

按 README 配置 Supabase、登录和聊天模型，运行 `npm run dev`。所有超级管理员共同管理一个知识库。

1. 以超级管理员登录，进入 [个人知识库](http://localhost:3000/cms/knowledge)。
2. （可选）在顶部「向量模型配置（pgvector · 1024 维）」中配置 Embedding 平台（支持智谱 `embedding-3`、硅基流动 `BAAI/bge-m3`、阿里云百炼 `text-embedding-v3`、OpenAI `text-embedding-3-small` 及自定义兼容接口），点击「测试连接」验证 1024 维向量输出。
3. 上传 UTF-8 编码的 Markdown（`.md`）文档，或填写标题并粘贴 Markdown 正文。单篇最多 3 万字，保存后默认为草稿。
4. 确认内容适合公开后点击「发布」。登录用户可查看命中的标题和原文片段；撤下后新查询不再检索该资料。
5. 登录后打开 [问答](http://localhost:3000/chat)，选择「问作者」即可体验语义检索问答。

可以用下面的虚构资料试问「你的项目用了哪些技术？」或「你平时有什么业余运动？（同义检索羽毛球）」。

> 我的项目是一个读书笔记站，使用的技术包括 React 和 TypeScript。我的兴趣爱好是摄影和羽毛球。

## 检索、向量配置优先级与索引重建

- **配置优先级与密钥脱敏**：优先使用 `/cms/knowledge` 数据库中启用的 Embedding 配置（`embedding_configs` 表，接口返回密钥一律保留末 4 位脱敏展示，编辑留空则保留原密钥）；停用或清空数据库配置后，自动回退读取 `.env` 中的 `RAG_EMBEDDING_BASE_URL`、`RAG_EMBEDDING_MODEL`、`RAG_EMBEDDING_API_KEY` 与 `RAG_MIN_SCORE`；两者均未配置时使用中文相邻双字与英文单词重合度检索。
- **固定 1024 维与 `pgvector` HNSW 检索**：`knowledge_chunks.embedding` 固定为 `extensions.vector(1024)` 并建立 `HNSW` 余弦距离索引。调用 `POST {baseURL}/embeddings` 时默认携带 `dimensions: 1024`（若原生 1024 维模型网关不接受 `dimensions` 字段返回 400，会自动无参重试一次并严格校验返回向量长度为 1024 且归一化）。检索在数据库端通过 `match_knowledge_chunks` RPC 完成 Top-K 余弦相似度匹配，不再将向量拉回 Node.js 内存。
- **Markdown 友好切分与一键重建向量**：每段最多 600 个 UTF-16 单元，优先按 Markdown 标题（`\n#`）、空行段落（`\n\n`）、换行与中文句末标点切分，并在 `knowledge_chunks.metadata` 记录章节信息（预留后期扩展 PDF 页码/章节字段）。更换或首次启用向量模型后，存量文档无需重新上传，直接在 `/cms/knowledge` 点击 **「一键重建向量索引」**（或单篇点击「重建向量」）即可批量补齐向量；存在未同步的已发布文档或向量接口临时异常时，自动平滑回退关键词检索。
- **访客隔离**：访客问作者时直接返回 `src/services/author-answer.ts` 中的固定文案，不查询数据库，也不调用向量或聊天模型。每个服务进程所有访客共享每分钟 30 次提问限额。

## 存储和部署

- **全新安装**：在 Supabase SQL Editor 执行 `supabase/init.sql`（已包含 `extensions.vector`、`knowledge_documents`、`embedding_configs`、`knowledge_chunks` HNSW 索引与 `match_knowledge_chunks` RPC）。
- **存量升级**：先确保已执行 `supabase/migrations/20261215_create_knowledge_documents.sql`，再执行 `supabase/migrations/20261216_add_pgvector_and_embedding_configs.sql`。迁移脚本会自动将存量 `chunks` 回填至 `knowledge_chunks` 并移除旧 `vectors jsonb` 列，升级后在 `/cms/knowledge` 点击「一键重建向量索引」即可切换至 `pgvector` 检索。
- 所有知识库与密钥表均启用 RLS 并锁定仅服务端 `service_role` 可读写，`match_knowledge_chunks` 采用 `SECURITY INVOKER` 且仅授予 `service_role` 执行权限。
