# 依赖审批记录

本文件记录项目中每个第三方依赖的引入原因和审批状态。新增依赖前须在此登记。

## 运行时依赖

| 包名 | 版本 | 引入原因 | 审批人 | 日期 |
|------|------|----------|--------|------|
| `next` | ^14.2.35 | 全栈框架，App Router SSR + API Routes | AllenShao | 2025 |
| `react` / `react-dom` | ^18 | UI 框架 | AllenShao | 2025 |
| `next-auth` | ^5.0.0-beta.25 | JWT 会话认证（Credentials Provider） | AllenShao | 2025 |
| `@auth/prisma-adapter` | ^2.11.2 | NextAuth v5 与 Prisma 的适配器（目前会话为 JWT，适配器备用） | AllenShao | 2025 |
| `@prisma/client` | ^5.22.0 | 数据库 ORM 客户端 | AllenShao | 2025 |
| `prisma` | ^5.22.0 | Prisma CLI（migrate、generate） | AllenShao | 2025 |
| `@anthropic-ai/sdk` | ^0.98.0 | Anthropic Claude API 调用 | AllenShao | 2025 |
| `openai` | ^6.39.0 | OpenAI 兼容接口调用（DeepSeek、自定义 Provider） | AllenShao | 2026-05 |
| `bcryptjs` | ^3.0.3 | 密码哈希（纯 JS，兼容 Edge Runtime） | AllenShao | 2025 |
| `@types/bcryptjs` | ^2.4.6 | bcryptjs 类型声明 | AllenShao | 2025 |
| `zod` | ^4.4.3 | API 路由输入校验 | AllenShao | 2025 |
| `@base-ui/react` | ^1.5.0 | 无障碍原语组件（Dialog、Tooltip 等） | AllenShao | 2025 |
| `lucide-react` | ^1.16.0 | SVG 图标库 | AllenShao | 2025 |
| `shadcn` | ^4.8.0 | UI 组件脚手架（生成到 `components/ui/`） | AllenShao | 2025 |
| `class-variance-authority` | ^0.7.1 | shadcn/ui 内部依赖，variant 样式管理 | AllenShao | 2025 |
| `clsx` | ^2.1.1 | 条件 className 拼接工具 | AllenShao | 2025 |
| `tailwind-merge` | ^3.6.0 | Tailwind 类名去重合并 | AllenShao | 2025 |
| `tw-animate-css` | ^1.4.0 | Tailwind 动画插件 | AllenShao | 2025 |
| `date-fns` | ^4.2.1 | 日期格式化工具 | AllenShao | 2025 |

## 开发依赖

| 包名 | 版本 | 引入原因 | 审批人 | 日期 |
|------|------|----------|--------|------|
| `typescript` | ^5 | 类型系统 | AllenShao | 2025 |
| `@types/node` | ^20 | Node.js 类型声明 | AllenShao | 2025 |
| `@types/react` / `@types/react-dom` | ^18 | React 类型声明 | AllenShao | 2025 |
| `eslint` | ^8 | 静态代码检查 | AllenShao | 2025 |
| `eslint-config-next` | 14.2.35 | Next.js ESLint 规则集 | AllenShao | 2025 |
| `tailwindcss` | ^3.4.1 | CSS 框架 | AllenShao | 2025 |
| `postcss` | ^8 | Tailwind CSS 处理器 | AllenShao | 2025 |
| `@playwright/test` | ^1.60.0 | E2E 测试框架 | AllenShao | 2025 |
| `ts-node` | ^10.9.2 | TypeScript 脚本直接执行（`scripts/run-planner.ts`） | AllenShao | 2025 |

## 新增依赖流程

1. 在此表格中添加记录（包名、版本、原因）
2. 更新 `docs/conventions.md` 的依赖白名单
3. `npm install <package>`
4. `npx tsc --noEmit` 确认无类型错误
