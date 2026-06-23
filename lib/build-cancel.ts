/**
 * Build Cancel — 全局活跃构建 AbortController 注册表
 *
 * 在 Next.js 开发模式下，模块级别的 Map 在同一进程中共享，
 * 允许多个 API Route 实例访问同一构建的 AbortController。
 * 生产环境（Serverless）需依赖外部存储（如 Redis），当前仅用于本地开发。
 */

/** projectId → AbortController */
export const activeBuilds = new Map<number, AbortController>()
