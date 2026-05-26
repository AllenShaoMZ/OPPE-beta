# OPPE 架构决策记录

本文件记录 OPPE 项目中所有重要的技术选型决策及其理由。
Agent 在遇到技术问题时，应先查阅本文件，不要重复已经否定过的方案。

---

## ADR-001 全栈框架选型

**状态**：已采纳

### 背景

OPPE 需要同时支持前端 UI 渲染、后端 API、AI Agent 调度逻辑以及实时进度推送。项目初期由单人维护，需要尽量减少维护两套代码库的认知负担。同时，产品计划从本地运行起步，逐步扩展到面向公众上线，框架需要对部署复杂度友好。

### 考虑过的选项

**选项 A：Next.js 14（App Router，TypeScript）**
- 优点：前后端统一在一个仓库，API Routes / Server Actions 可直接处理后端逻辑；App Router 支持 React Server Components，减少客户端 JS 体积；Vercel 一键部署，后续上线成本低；TypeScript 全栈类型共享；生态成熟，shadcn/ui 等组件库无缝集成。
- 缺点：App Router 学习曲线较陡，Server Components 与 Client Components 边界需要仔细管理；长时间运行的 AI 任务需要借助 SSE 或外部队列绕开 Serverless 函数超时限制。

**选项 B：Python FastAPI（后端） + React（前端）分离架构**
- 优点：Python 生态在 AI/ML 领域更成熟；FastAPI 异步性能优秀；前后端职责清晰。
- 缺点：需要维护两个独立仓库（或 monorepo），跨语言调试成本高；单人团队下上下文切换频繁；类型系统割裂，前后端接口需要额外的类型同步工具（如 openapi-typescript）；本地开发需同时启动两个服务。

**选项 C：Remix + TypeScript**
- 优点：全栈 TypeScript，数据加载模型简洁。
- 缺点：社区规模小于 Next.js；部署选项不如 Next.js 丰富；团队对 Remix 熟悉度较低，学习成本额外增加。

### 最终决策

采用 **Next.js 14（App Router，TypeScript）**，原因是单人团队需要统一语言栈、最小化维护成本，且 Vercel 部署路径与项目"本地 → 上线"的扩展计划高度吻合。

### 后果

- 所有 API 逻辑写在 `app/api/` 下，避免引入独立后端服务。
- AI Agent 的长时任务通过 SSE 推送进度，规避 Serverless 超时（详见 ADR-004）。
- 前后端共享 TypeScript 类型定义，统一放在 `lib/types/` 目录。
- 不引入 Python 运行时，所有 AI 调用通过 TypeScript Anthropic SDK 完成（详见 ADR-006）。

---

## ADR-002 数据库选型

**状态**：已采纳

### 背景

OPPE 需要持久化用户信息、工具构建任务记录、Agent 执行日志等结构化数据。项目初期在本地运行，不依赖云服务；后续上线后需要平滑迁移到可托管的生产数据库，同时保持成本可控。

### 考虑过的选项

**选项 A：SQLite（开发）→ PostgreSQL（生产）**
- 优点：SQLite 零配置，本地开发无需启动额外服务；Prisma ORM 同时支持 SQLite 和 PostgreSQL，迁移只需修改 `DATABASE_URL`；PostgreSQL 在生产环境功能完整，支持并发、全文索引等。
- 缺点：本地与生产数据库引擎不同，存在小概率行为差异（如严格类型模式、JSON 函数语法）；需要在 CI 中额外配置 PostgreSQL 测试环境。

**选项 B：直接使用 Supabase**
- 优点：托管 PostgreSQL + 自带认证 + 实时订阅一体化；无需管理数据库基础设施。
- 缺点：本地开发依赖网络或需运行 Supabase CLI（Docker），增加本地启动复杂度；免费套餐有暂停机制（7 天不活跃后休眠），不适合个人项目早期阶段；与 Supabase 深度绑定，迁移成本高；认证方案与 NextAuth.js 存在职责重叠。

**选项 C：MySQL**
- 优点：广泛使用，托管方案丰富。
- 缺点：相较于 PostgreSQL，JSON 支持、窗口函数等现代特性较弱；Prisma 对 MySQL 的支持略逊于 PostgreSQL；生态在全栈 TypeScript 项目中不如 PostgreSQL 主流。

### 最终决策

采用 **SQLite（开发）/ PostgreSQL（生产）**，通过 Prisma ORM 统一数据访问层，本地零依赖启动，生产环境可托管于 Railway、Neon 等低成本平台。

### 后果

- 使用 Prisma 作为 ORM，`schema.prisma` 是数据模型的唯一来源。
- 开发环境 `DATABASE_URL` 指向本地 `dev.db` 文件；生产环境通过环境变量注入 PostgreSQL 连接串。
- 禁止在业务代码中使用 SQLite 专有语法（如 `PRAGMA`），确保可移植性。
- 数据库 Schema 变更必须通过 `prisma migrate` 管理，不允许手动修改数据库结构。

---

## ADR-003 用户认证

**状态**：已采纳

### 背景

OPPE 需要用户认证来区分不同用户的工具和任务数据。初期本地运行时可能仅需单用户，但面向公众上线后需要支持多用户、OAuth 登录（如 GitHub）。认证方案需要与 Next.js App Router 深度集成，且长期维护成本低。

### 考虑过的选项

**选项 A：NextAuth.js（v5）**
- 优点：专为 Next.js 设计，与 App Router 原生集成；支持 GitHub、Google 等 OAuth Provider，配置简单；数据存储在自有数据库（通过 Prisma Adapter），数据主权掌握在自己手中；开源免费，无用户数量限制。
- 缺点：v5（Auth.js）仍处于 RC 阶段，文档和 Breaking Changes 较多；需要自己处理 Session 刷新、CSRF 等细节；UI 需要自行构建（登录页、错误提示等）。

**选项 B：Clerk**
- 优点：开箱即用的认证 UI 组件；内置 MFA、设备管理等高级功能；开发体验极佳。
- 缺点：用户数据存储在 Clerk 服务器，数据主权受限；超出免费套餐（10,000 月活）后按用户收费，成本不可控；与 Clerk 深度绑定，迁移代价高；成本敏感用户画像下不适合。

**选项 C：自己实现 JWT 认证**
- 优点：完全掌控，无外部依赖。
- 缺点：需要自行处理 Token 刷新、安全存储、CSRF 防护、OAuth 流程等大量安全细节；单人团队下维护成本极高；容易引入安全漏洞；投入产出比极低。

### 最终决策

采用 **NextAuth.js（v5）**，原因是它在保持数据主权的前提下，以最低的开发成本提供了与 Next.js App Router 原生集成的完整认证方案。

### 后果

- 认证配置集中在 `lib/auth.ts`，Session 策略使用 **JWT** 模式（非 database 模式）。
- 使用 **Credentials Provider**（邮箱 + bcryptjs 密码哈希），不使用 Prisma Adapter。
- User 表手动管理（`app/api/register/route.ts`），不依赖 NextAuth 自动建表。
- `middleware.ts` 使用 `next-auth/jwt` 的 `getToken()` 做路由保护，规避 bcryptjs 在 Edge Runtime 不可用的问题。
- 所有需要认证的 API 路由调用 `auth()` 获取 session，页面组件通过 Server Component 直接获取。
- 不引入 Clerk 或其他第三方认证 SaaS；OAuth Provider（GitHub 等）留作后续扩展。

---

## ADR-004 实时进度推送

**状态**：已采纳

### 背景

OPPE 的核心流程是 AI Agent（Planner → Builder → QA）自动执行构建任务，整个过程可能持续数十秒甚至数分钟。用户需要实时看到每个阶段的进度（如"正在分析需求…""正在生成代码…""测试通过"），而不是盯着空白页等待。因此需要一种服务端主动向客户端推送消息的机制。

### 考虑过的选项

**选项 A：SSE（Server-Sent Events）**
- 优点：基于标准 HTTP，无需额外协议；Next.js App Router 原生支持 `ReadableStream` 响应，实现简单；单向推送（服务端 → 客户端）完全满足进度通知场景；浏览器原生支持 `EventSource` API，无需额外客户端库；自动重连机制内置。
- 缺点：单向通信，客户端无法通过同一连接向服务端发送消息（但本场景不需要）；HTTP/1.1 下每个域名有 6 条连接限制（HTTP/2 无此限制）。

**选项 B：WebSocket**
- 优点：双向实时通信，适合聊天、协同编辑等需要双向交互的场景。
- 缺点：需要独立的 WebSocket 服务器（Next.js 不原生支持 WebSocket Server）；本场景只需单向推送，WebSocket 的双向能力完全浪费；部署复杂度高，Vercel 等 Serverless 平台对长连接支持有限；引入额外的依赖（如 `ws` 或 `socket.io`）。

**选项 C：轮询（Polling）**
- 优点：实现最简单，客户端定时请求 API 即可。
- 缺点：存在明显延迟（取决于轮询间隔）；频繁请求浪费服务器资源和带宽；用户体验差，进度更新不流畅；间隔设短则浪费资源，设长则响应迟钝。

### 最终决策

采用 **SSE（Server-Sent Events）**，原因是 Agent 进度推送是典型的单向服务端推送场景，SSE 在 Next.js 中零额外依赖即可实现，且对 Serverless 部署友好。

### 后果

- Agent 执行 API（`/api/agent/run`）返回 `text/event-stream` 格式响应。
- 客户端使用浏览器原生 `EventSource` 或 `fetch` + `ReadableStream` 消费事件流。
- 每个 Agent 阶段（Planner / Builder / QA）通过独立的事件类型（`event: planner_start` 等）区分。
- 不引入 WebSocket 库（`socket.io`、`ws` 等）。
- 若未来需要用户中途取消任务，通过独立的 HTTP DELETE 请求实现，不需要升级为 WebSocket。

---

## ADR-005 UI 组件库

**状态**：已采纳

### 背景

OPPE 的前端需要一套风格统一、可定制的 UI 组件库，满足表单、对话框、进度条、代码块展示等常见场景。同时，产品面向个人开发者，UI 风格需要偏向简洁、现代，而非企业风格。组件需要易于根据品牌风格深度定制，且与 Next.js + TypeScript 集成顺畅。

### 考虑过的选项

**选项 A：shadcn/ui + Tailwind CSS**
- 优点：组件代码直接复制到项目中（非黑盒 npm 包），完全可控可修改；基于 Radix UI 原语，无障碍访问（a11y）开箱即用；Tailwind CSS 实现样式，与 Next.js 完美集成；风格现代简洁，适合开发者工具产品；按需引入，不打包未使用的组件；社区活跃，持续更新。
- 缺点：不是传统意义上的"组件库"，无法通过 npm 更新所有组件；需要手动将每个组件添加到项目；Tailwind 的大量 class 名可能让 JSX 显得冗长。

**选项 B：Material UI（MUI）**
- 优点：组件覆盖极全，文档完善；Google Material Design 风格成熟。
- 缺点：Material Design 风格偏企业/Google 产品，与 OPPE 目标的简洁开发者工具风格不符；深度定制主题需要覆盖大量 MUI 内部变量，成本高；打包体积较大；CSS-in-JS 方案与 Next.js App Router 的 Server Components 存在兼容性问题。

**选项 C：Ant Design**
- 优点：组件最丰富，适合复杂中后台系统；中文文档完善。
- 缺点：风格偏传统企业后台，不适合面向个人用户的现代工具产品；默认主题定制困难；打包体积大；对 Next.js App Router + Server Components 的支持不如 shadcn/ui 成熟。

### 最终决策

采用 **shadcn/ui + Tailwind CSS**，原因是其"代码即组件"的模式赋予完全的定制自由度，Radix UI 原语保障无障碍访问，简洁风格与 OPPE 面向开发者的产品定位高度契合。

### 后果

- 使用 `npx shadcn@latest add <component>` 按需添加组件，组件源码位于 `components/ui/`。
- 禁止引入 MUI、Ant Design 等其他组件库，避免样式冲突。
- 全局样式和主题 Token 在 `app/globals.css` 中通过 CSS 变量定义。
- 自定义业务组件放在 `components/` 目录，与 `components/ui/` 的基础组件分开管理。
- 响应式布局和间距统一使用 Tailwind 工具类，不手写内联 style。

---

## ADR-006 AI SDK 语言选型

**状态**：已采纳

### 背景

OPPE 的核心功能是调用 Anthropic Claude API 实现 Agent 逻辑（Planner → Builder → QA）。需要选择调用 AI API 的语言和 SDK。由于项目已选定 Next.js（TypeScript）作为全栈框架（ADR-001），这一决策本质上是确认是否引入 Python 运行时来获取 Python SDK 的优势。

### 考虑过的选项

**选项 A：TypeScript Anthropic SDK（`@anthropic-ai/sdk`）**
- 优点：与 Next.js 项目同语言，无需额外运行时；类型定义完整，与项目 TypeScript 类型系统无缝集成；支持 Streaming 响应（`stream()` 方法），天然配合 SSE 推送；Anthropic 官方维护，持续更新；部署到 Node.js 环境无额外配置。
- 缺点：相较于 Python SDK，社区中的 AI/ML 示例代码多为 Python，需要自行翻译；LangChain 等高层框架在 TypeScript 版本功能略少于 Python 版本。

**选项 B：Python SDK（`anthropic`）+ 独立微服务**
- 优点：Python AI 生态更丰富（LangChain、LlamaIndex、向量数据库客户端等）；大量 AI 示例代码直接可用。
- 缺点：需要引入独立 Python 微服务，增加部署和维护复杂度（与 ADR-001 的决策相悖）；跨语言服务调用引入网络延迟和故障点；单人团队需维护两套运行时环境（Node.js + Python）；本地开发需要 `pip`、虚拟环境等额外工具链。

**选项 C：通过 REST API 直接调用（不使用 SDK）**
- 优点：无 SDK 依赖，完全控制请求细节。
- 缺点：需要手动处理 Streaming、错误重试、类型定义等 SDK 已封装的功能；维护成本高；实际上是在重复造 SDK 的轮子。

### 最终决策

采用 **TypeScript Anthropic SDK（`@anthropic-ai/sdk`）**，原因是保持技术栈统一（单一 Node.js 运行时），与 SSE 推送机制天然配合，避免引入 Python 微服务带来的额外复杂度。

### 后果

- AI 调用逻辑封装在 `lib/ai.ts`，通过 `callLLM()` 统一入口支持 Anthropic 和 OpenAI 兼容协议。
- 不使用 SDK 流式接口，统一使用非流式调用后通过 SSE 推送进度事件。
- 不引入 Python 运行时，不使用 LangChain Python 版。
- **API Key 存储方式（已更新）**：用户可在 `/settings` 页面添加多组 LLM 配置，Key 保存在数据库 `LLMConfig` 表；环境变量方式仍作为兼容保留，但推荐使用设置页配置。支持的 Provider 包括 Anthropic、OpenAI 兼容协议（DeepSeek、Moonshot、Groq、豆包、Gemini 等）。
- Agent 提示词（System Prompt）以 TypeScript 常量形式管理，位于 `lib/prompts.ts`。

---

## ADR-007 端到端测试框架

**状态**：已采纳

### 背景

OPPE 的核心用户流程（提交需求 → Agent 执行 → 查看结果）涉及多个页面跳转和异步操作，需要端到端（E2E）测试来保证关键路径的稳定性。需要选择一个与 Next.js 集成良好、能处理异步 UI 交互的 E2E 测试框架。

### 考虑过的选项

**选项 A：Playwright**
- 优点：微软开发和维护，活跃度高；原生支持多浏览器（Chromium、Firefox、WebKit）；对异步操作（等待元素、网络请求）的处理机制（Auto-waiting）更智能，减少手动 `waitFor` 调用；支持 API 测试（可直接测试 Next.js API Routes）；内置 `codegen` 工具可录制操作生成测试代码；与 Next.js 官方文档推荐一致；TypeScript 支持一流。
- 缺点：初次运行需要下载浏览器二进制文件（约 200MB），CI 首次配置稍繁琐；相较于 Cypress，社区历史积累的示例代码略少。

**选项 B：Cypress**
- 优点：社区成熟，文档和示例丰富；交互式测试运行器（Cypress App）调试体验好；成立时间早，生态稳定。
- 缺点：免费版仅支持 Chromium 系浏览器，跨浏览器测试需付费；架构上运行在浏览器内部，某些场景（如多 Tab、文件下载）处理较繁琐；对 SSE / ReadableStream 等现代 Web API 的支持不如 Playwright；近年来在 Next.js 社区中的地位逐渐被 Playwright 取代。

**选项 C：Vitest + Testing Library（集成测试，非 E2E）**
- 优点：运行速度极快，适合组件和单元测试。
- 缺点：无法模拟真实浏览器行为，不适合测试完整的用户交互流程；不是 E2E 测试框架，不在本决策讨论范围内（可作为补充，但不替代 E2E）。

### 最终决策

采用 **Playwright**，原因是其 Auto-waiting 机制和多浏览器支持更适合 OPPE 包含异步 AI 任务进度展示的复杂交互场景，且与 Next.js 官方推荐对齐。

### 后果

- E2E 测试文件放在 `tests/` 目录（非 `e2e/`），使用 `.spec.ts` 后缀。
- Playwright 配置文件为项目根目录的 `playwright.config.ts`，默认测试 Chromium；`webServer` 当前未配置，需手动先启动 `npm run dev`。
- 不引入 Cypress；组件级测试若有需要，使用 Vitest + Testing Library 补充（独立于 E2E）。
- 测试中涉及 AI API 调用时，通过 Playwright 的网络拦截（`page.route()`）Mock 响应，避免 E2E 测试产生真实 API 费用。
- CI 流水线中 E2E 测试在 `next build && next start` 后执行，而非开发服务器。

---

## ADR-008 Agent 编排架构

**状态**：已采纳

### 背景

OPPE 的核心流程是三个 Agent 依次执行：Planner（需求分析）→ Builder（功能实现）→ QA（验证）。需要决定这三个 Agent 如何在 Next.js 代码中被触发、如何传递上下文、以及如何向前端实时推送进度。核心挑战是：Agent 执行时间可能长达数分钟，不能阻塞 HTTP 请求，且前端需要实时看到每个阶段的状态。

### 考虑过的选项

**选项 A：同步串联（单个 API Route 依次调用三个 Agent）**
- 优点：逻辑最简单，不需要额外的状态存储。
- 缺点：整个流水线可能耗时数分钟，单个 HTTP 请求无法维持这么长时间（Serverless 超时、用户刷新页面即中断）；无法在执行过程中向前端推送中间状态。

**选项 B：SSE + 数据库状态机（本方案）**
- 优点：前端通过 SSE 连接实时接收进度事件；Agent 执行状态持久化在数据库，前端断开重连后可恢复进度；每个 Agent 阶段独立，易于错误隔离和重试。
- 缺点：需要维护一套状态机逻辑；数据库写入频率较高（每次进度更新都写入）。

**选项 C：外部队列（BullMQ、Inngest 等）**
- 优点：专业的任务队列，支持重试、延迟、并发控制。
- 缺点：引入额外的依赖和基础设施（Redis 或外部服务）；对于 MVP 阶段过于复杂；成本增加。

### 最终决策

采用 **SSE + 数据库状态机** 方案，在 Next.js API Routes 内实现 Agent 编排，通过数据库持久化每个阶段的状态，通过 SSE 向前端推送实时进度。

### 实现细节

**数据库状态字段（Project 模型）：**
```
status: "pending" | "planning" | "building" | "qa" | "completed" | "failed"
currentFeatureId: String?   // Builder 当前在做哪个功能
progressPercent: Int        // 0-100
```

**API 路由结构：**
```
POST /api/projects/[id]/run   → 启动流水线（触发 Planner）
GET  /api/projects/[id]/stream → SSE 端点，客户端订阅进度
POST /api/projects/[id]/confirm → 用户确认 Planner 输出，触发 Builder
```

**Agent 执行流程：**
```
1. POST /run 触发 Planner Agent
   → 调用 Anthropic API（stream 模式）
   → 将生成的 feature_list 写入数据库
   → 通过 SSE 推送 { type: "planner_done", features: [...] }
   → 更新 Project.status = "planning"

2. 用户确认后 POST /confirm 触发 Builder
   → 从数据库读取 feature_list，找第一个 passes: false 的 core 功能
   → 调用 Anthropic API 实现该功能（此处模拟：记录日志，实际为 Claude Code SDK）
   → 每个功能完成后写入数据库并推送 SSE 进度
   → 触发 QA Agent 验证该功能
   → 循环直到所有功能 passes: true

3. QA Agent 在每个功能后自动触发
   → 读取 sprint_contract，用 Playwright 验证
   → 验证结果写入数据库
   → 通过 SSE 推送 { type: "qa_result", featureId, passed, score }
```

**SSE 消息类型定义（`types/sse.ts`）：**
```typescript
type SSEMessage =
  | { type: "planner_start" }
  | { type: "planner_done"; features: FeatureItem[] }
  | { type: "builder_start"; featureId: string; description: string }
  | { type: "builder_done"; featureId: string }
  | { type: "qa_start"; featureId: string }
  | { type: "qa_result"; featureId: string; passed: boolean; scores: QAScores }
  | { type: "pipeline_complete"; toolUrl: string }
  | { type: "pipeline_error"; message: string }
```

### 后果

- 所有 Agent 触发逻辑集中在 `lib/ai/pipeline.ts`，不散落在各 API Route 中。
- 前端通过 `useSSE(projectId)` 自定义 Hook 订阅进度，连接断开时自动重连。
- MVP 阶段 Builder 的"实现功能"步骤用日志模拟，待 Claude Code SDK 接入后替换。
- 不引入 BullMQ、Inngest 等外部队列（成本和复杂度约束，见 ADR-001）。

---

*版本：v1.1 | 日期：2026-05-22 | 由人类维护，Agent 不得修改*
