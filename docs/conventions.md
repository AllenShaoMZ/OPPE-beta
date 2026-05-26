# OPPE 开发约定

本文件是 Builder Agent 写代码时的"法律文本"。所有代码必须遵守这里的约定，不得自行发明新规则。

---

## 一、目录结构

```
oppe/
├── AGENTS.md                    # Agent 行为指南（人类维护）
├── init.sh                      # 启动脚本（Initializer 生成）
├── feature_list.json            # 功能列表（Planner 填写）
├── sprint_contract.json         # 当前功能验收标准（Builder 每次覆盖）
├── progress.txt                 # 进度交接文件（Builder/QA 写入）
│
├── docs/                        # 人类维护的文档
│   ├── conventions.md           # 本文件
│   ├── decisions.md             # 架构决策记录
│   └── qa-rubric.md             # QA 评分标准
│
├── app/                         # Next.js App Router
│   ├── (auth)/                  # 路由组：认证相关页面
│   │   ├── login/page.tsx
│   │   └── register/page.tsx
│   ├── dashboard/               # 用户主页
│   │   ├── page.tsx
│   │   └── components/          # 仅 dashboard 页面用的组件
│   ├── builder/                 # 构建流程
│   │   ├── [projectId]/
│   │   │   ├── page.tsx
│   │   │   └── components/
│   │   └── new/page.tsx
│   ├── qa/                      # QA 报告
│   │   └── [projectId]/
│   │       ├── page.tsx
│   │       └── components/
│   └── api/                     # API 路由
│       ├── auth/[...nextauth]/route.ts
│       ├── projects/route.ts
│       ├── projects/[id]/route.ts
│       ├── builder/route.ts
│       ├── planner/route.ts
│       └── qa/route.ts
│
├── components/                  # 跨页面的共享组件
│   └── ui/                      # shadcn/ui 自动生成，不要手改
│
├── lib/                         # 工具函数和客户端实例
│   ├── prisma.ts                # Prisma 客户端单例
│   ├── auth.ts                  # NextAuth 配置
│   └── anthropic.ts             # Anthropic SDK 客户端
│
├── prisma/
│   ├── schema.prisma            # 数据模型定义
│   └── migrations/              # Prisma 自动管理的迁移文件
│
├── db/
│   └── dev.db                   # SQLite 数据库文件（已在 .gitignore 中）
│
├── types/
│   └── index.ts                 # 全局 TypeScript 类型
│
└── public/                      # 静态资源
```

**规则：**
- 每个功能模块自己管自己的组件，放在 `app/[module]/components/` 下
- 只有两个及以上模块共用的组件才放 `components/`
- 不要在 `app/` 以外创建页面级文件

---

## 二、命名约定

### 文件命名

| 类型 | 规则 | 示例 |
|---|---|---|
| Next.js 页面 | Next.js 强制约定 | `page.tsx`, `layout.tsx`, `route.ts` |
| React 组件 | PascalCase | `BuilderPanel.tsx` |
| Hooks | camelCase，`use` 前缀 | `useBuilder.ts` |
| 工具函数 | kebab-case | `format-date.ts` |
| 类型定义 | kebab-case | `project-types.ts` |
| 迁移文件 | `YYYYMMDD_HHMMSS_描述.sql` | `20260522_143000_add_projects.sql` |

### 代码内命名

| 类型 | 规则 | 示例 |
|---|---|---|
| 变量、函数 | camelCase | `projectId`, `fetchProject()` |
| React 组件 | PascalCase | `BuilderPanel` |
| TypeScript 类型 / 接口 | PascalCase | `Project`, `FeatureItem` |
| 常量 | SCREAMING_SNAKE_CASE | `MAX_FEATURES`, `API_TIMEOUT` |
| 数据库表名 | snake_case（小写下划线） | `projects`, `feature_items` |
| 数据库字段名 | snake_case | `created_at`, `project_id` |
| 环境变量 | SCREAMING_SNAKE_CASE，项目前缀 | `OPPE_DB_PATH`, `NEXTAUTH_SECRET` |

### 注释语言

- **代码**（变量名、函数名、类型名）：英文
- **注释**（解释为什么这样做）：中文
- **文档**（本 docs/ 目录下所有文件）：中文

---

## 三、允许使用的技术栈

以下是已确认可以使用的依赖。使用此列表以外的任何包，必须停下来等人类确认。

| 分类 | 包名 | 用途 |
|---|---|---|
| 框架 | `next` (v14) | 全栈框架 |
| 语言 | `typescript` | 类型系统 |
| UI | `tailwindcss` | 样式 |
| UI | `tw-animate-css` | Tailwind 动画工具类 |
| UI | `shadcn/ui` 系列组件 | UI 组件库（`shadcn`、`class-variance-authority`、`clsx`、`tailwind-merge`） |
| UI | `@base-ui/react` | 无障碍原语组件（Dialog 等） |
| UI | `lucide-react` | 图标库 |
| 数据库 | `prisma` | Prisma CLI（schema 定义和迁移管理） |
| 数据库 | `@prisma/client` | Prisma 客户端（数据库查询） |
| 认证 | `next-auth` (v5) | 用户认证 |
| 认证 | `bcryptjs` + `@types/bcryptjs` | 密码哈希（Credentials Provider 必需，纯 JS 实现无 native addon） |
| 认证 | `@auth/prisma-adapter` | NextAuth Prisma 适配器（当前备用，实际使用 JWT 模式） |
| AI | `@anthropic-ai/sdk` | Anthropic API |
| AI | `openai` | OpenAI 兼容协议（用于 DeepSeek、Moonshot、Groq 等） |
| 测试 | `@playwright/test` | 端到端测试 |
| 工具 | `zod` | 数据验证 |
| 工具 | `date-fns` | 日期处理 |

---

## 四、API 路由约定

- 使用 REST 风格，名词复数
- 动作通过 HTTP 方法区分（GET 查询，POST 创建，PATCH 更新，DELETE 删除）

```
GET    /api/projects          # 获取所有项目
POST   /api/projects          # 创建项目
GET    /api/projects/:id      # 获取单个项目
PATCH  /api/projects/:id      # 更新项目
DELETE /api/projects/:id      # 删除项目

POST   /api/planner           # 触发 Planner Agent
POST   /api/builder           # 触发 Builder Agent（SSE 流式响应）
POST   /api/qa                # 触发 QA Agent
```

SSE 端点必须返回 `Content-Type: text/event-stream`，每条消息格式：

```
data: {"type": "progress", "message": "正在实现登录功能..."}\n\n
data: {"type": "done", "feature_id": "003"}\n\n
```

---

## 五、数据库约定

- 开发环境使用 SQLite，文件路径：`./db/dev.db`（已加入 .gitignore，不提交）
- 生产环境通过环境变量 `DATABASE_URL` 注入 PostgreSQL 连接串
- 数据模型的唯一来源：`prisma/schema.prisma`
- 所有表必须有 `id`（Int @id @default(autoincrement())）、`createdAt`、`updatedAt` 字段

**禁止手动修改数据库结构**，所有 Schema 变更必须通过以下流程：

```bash
# 1. 修改 prisma/schema.prisma
# 2. 生成迁移文件
npx prisma migrate dev --name 描述变更内容
# 3. 提交 prisma/migrations/ 下新生成的文件
```

Prisma Client 以单例形式在 `lib/prisma.ts` 中初始化：

```typescript
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
```

Schema 示例（`prisma/schema.prisma`）：

```prisma
model Project {
  id          Int      @id @default(autoincrement())
  userId      Int
  name        String
  status      String   @default("pending")
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  user        User     @relation(fields: [userId], references: [id])
}
```

禁止在业务代码中使用 SQLite 专有语法（如 `PRAGMA`），确保可移植性。

---

## 六、组件编写约定

- 每个组件文件只导出一个组件，且文件名与组件名一致
- Props 类型用 `interface` 定义，命名为 `[组件名]Props`
- 不允许使用 `any` 类型，如果真的需要，必须在注释里说明原因

```typescript
// 正确示例
interface BuilderPanelProps {
  projectId: string
  onComplete: (featureId: string) => void
}

export function BuilderPanel({ projectId, onComplete }: BuilderPanelProps) {
  // ...
}
```

---

## 七、环境变量

必须在项目根目录维护 `.env.example`，列出所有必需的环境变量（值留空或填示例值）。
`.env.local` 存放实际值，已在 `.gitignore` 中排除，不得提交。

```bash
# .env.example
NEXTAUTH_SECRET=
NEXTAUTH_URL=http://localhost:3000
DATABASE_URL="file:./db/dev.db"
ANTHROPIC_API_KEY=
```

---

## 八、progress.txt 格式

每次 Builder 或 QA 结束会话，必须在 `progress.txt` 顶部**追加**（不是覆盖）以下格式的记录：

```
[YYYY-MM-DD HH:MM]
角色：Builder / QA
完成功能：[功能描述]（feature_id: XXX）
技术细节：[用了什么库/接口/数据结构]
遇到问题：[遇到了什么，怎么解决的]
下一步建议：[下一个 Agent 应该做什么]（feature_id: XXX）
当前可运行状态：✅ 正常 / ❌ 有问题 / 🚧 WIP 存档
---
```

如果有 BLOCKED 情况，格式为：

```
[YYYY-MM-DD HH:MM]
角色：Builder
[BLOCKED] feature_id: XXX
原因：[具体描述]
已尝试：
  1. [方案1] → [结果]
  2. [方案2] → [结果]
等待人类决策：[需要人类回答什么问题]
---
```

---

*版本：v1.1 | 日期：2026-05-22 | 由人类维护，Agent 不得修改*
