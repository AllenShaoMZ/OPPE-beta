import { auth } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import CopyLinkButton from './CopyLinkButton'
import ToolApp from './ToolApp'
import RebuildButton from './RebuildButton'
import VisibilityToggle from './VisibilityToggle'
import RegenerateSchemaButton from './RegenerateSchemaButton'
import AnalyticsPanel from './AnalyticsPanel'
import type { ToolSchema } from '@/types'

interface ToolPageProps {
  params: Promise<{ projectId: string }>
}

export default async function ToolPage({ params }: ToolPageProps) {
  const { projectId } = await params
  const projectIdNum = parseInt(projectId, 10)
  if (isNaN(projectIdNum)) {
    notFound()
  }

  // Fetch project without userId filter to support public access
  const project = await prisma.project.findFirst({
    where: { id: projectIdNum },
    include: {
      features: {
        where: { passes: true },
        orderBy: { priority: 'asc' },
      },
      toolSchema: {
        include: { _count: { select: { toolRecords: true } } },
      },
    },
  })

  if (!project) {
    notFound()
  }

  // Auth check: private tools require login as owner
  const session = await auth()
  const sessionUserId = session?.user ? parseInt(session.user.id as string, 10) : null
  const isOwner = sessionUserId !== null && project.userId === sessionUserId

  if (!project.isPublic && !isOwner) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/tools/${projectIdNum}`)}`)
  }

  // Failure count for rebuild summary
  const failedCount = await prisma.feature.count({ where: { projectId: projectIdNum, passes: false } })

  let parsedSchema: ToolSchema | null = null
  if (project.toolSchema) {
    try { parsedSchema = JSON.parse(project.toolSchema.schema) as ToolSchema } catch {}
  }
  const recordCount = project.toolSchema?._count?.toolRecords ?? 0

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <a
              href="/dashboard"
              className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              ← 返回 Dashboard
            </a>
            <span className="text-gray-900 font-semibold">OPPE</span>
          </div>
          <div className="flex items-center gap-2">
            {isOwner && (
              <>
                {failedCount > 0 && (
                  <span className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                    上次构建：{failedCount} 个功能失败
                  </span>
                )}
                <RegenerateSchemaButton projectId={projectIdNum} />
                <RebuildButton projectId={projectIdNum} />
              </>
            )}
            <CopyLinkButton />
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        {/* 工具标题区 */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                  已就绪
                </span>
                {/* Feature 051: 公开/私有状态徽标（Feature 048: 切换开关） */}
                <VisibilityToggle
                  projectId={projectIdNum}
                  initialIsPublic={project.isPublic}
                  isOwner={isOwner}
                />
              </div>
              <h1 className="text-xl font-bold text-gray-900 mb-2">
                {parsedSchema?.title ?? project.name}
              </h1>
              {project.description && !parsedSchema && (
                <p className="text-sm text-gray-600">{project.description}</p>
              )}
              <p className="text-xs text-gray-400 mt-2">
                创建于 {new Date(project.createdAt).toLocaleDateString('zh-CN')}
              </p>
              {/* Feature 033：元信息行 */}
              <div className="flex flex-wrap gap-4 mt-3 text-xs text-gray-500">
                <span>功能数量：<strong className="text-gray-700">{project.features.length}</strong></span>
                <span>数据记录：<strong className="text-gray-700">{recordCount}</strong> 条</span>
              </div>
            </div>
          </div>
        </div>

        {/* 使用统计面板（仅 owner 可见） */}
        {isOwner && <AnalyticsPanel projectId={projectIdNum} />}

        {/* 主内容区：动态工具界面 or 降级功能列表 */}
        {parsedSchema ? (
          <ToolApp schema={parsedSchema} projectId={projectIdNum} />
        ) : (
          <>
            {/* 工具界面生成中提示 */}
            <div className="flex items-center gap-3 px-4 py-3 mb-4 bg-yellow-50 border border-yellow-100 rounded-xl text-sm text-yellow-800">
              <svg className="w-4 h-4 text-yellow-500 shrink-0 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              工具界面生成中，请稍后刷新页面
            </div>

            {/* 输出路径 + 功能列表（降级展示） */}
            {project.outputDirectory && (
              <div className="flex items-center gap-2 px-4 py-3 mb-4 bg-blue-50 border border-blue-100 rounded-xl text-sm">
                <span className="text-blue-600 font-medium">📁 输出目录：</span>
                <code className="text-xs text-blue-800 font-mono bg-blue-100 px-2 py-0.5 rounded">{project.outputDirectory}</code>
                <span className="text-xs text-blue-500 ml-auto">README.md 已生成</span>
              </div>
            )}

            <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
              <div className="px-6 py-4 border-b border-gray-100">
                <h2 className="text-base font-semibold text-gray-900">
                  已实现的功能
                  <span className="ml-2 text-sm font-normal text-gray-400">
                    共 {project.features.length} 项
                  </span>
                </h2>
              </div>
              {project.features.length === 0 ? (
                <div className="px-6 py-8 text-center text-sm text-gray-400">
                  暂无已验证的功能
                </div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {project.features.map((feature, index) => (
                    <li key={feature.id} className="px-6 py-4">
                      <div className="flex items-start gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-green-100 flex items-center justify-center text-xs font-semibold text-green-700">
                          {index + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-gray-800 leading-relaxed">
                            {feature.description}
                          </p>
                          {feature.featureId && (
                            <span className="text-xs font-mono text-gray-400 mt-0.5 block">
                              {feature.featureId}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
                          已验证 ✓
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
