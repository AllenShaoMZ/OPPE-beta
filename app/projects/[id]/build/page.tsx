import { auth } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import BuildProgress from './BuildProgress'

interface BuildPageProps {
  params: Promise<{ id: string }>
}

// 每条功能的构建状态标签
function BuildStatusBadge({ passes }: { passes: boolean }) {
  if (passes) {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
        已完成
      </span>
    )
  }
  return (
    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-500">
      待构建
    </span>
  )
}

const categoryLabel: Record<string, string> = {
  core: '核心',
  enhancement: '增强',
  ux: '体验',
}

const categoryColor: Record<string, string> = {
  core: 'bg-blue-100 text-blue-700',
  enhancement: 'bg-purple-100 text-purple-700',
  ux: 'bg-green-100 text-green-700',
}

export default async function BuildPage({ params }: BuildPageProps) {
  // session 保护
  const session = await auth()
  if (!session?.user) {
    redirect('/login')
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    notFound()
  }

  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: {
      features: {
        orderBy: { priority: 'asc' },
      },
    },
  })

  if (!project) {
    notFound()
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center">
          <a
            href={`/projects/${projectId}`}
            className="text-sm text-gray-500 hover:text-gray-700 transition-colors mr-4"
          >
            ← 返回
          </a>
          <span className="text-gray-900 font-semibold">OPPE</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        {/* 构建状态横幅 */}
        <div className="bg-white rounded-xl border border-blue-200 shadow-sm p-6 mb-6 flex items-center gap-4">
          <div className="shrink-0">
            {project.status === 'building' ? (
              <svg
                className="animate-spin h-8 w-8 text-blue-600"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
            ) : (
              <svg
                className="h-8 w-8 text-green-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            )}
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900">
              {project.status === 'building'
                ? 'Builder Agent 正在构建功能...'
                : 'Builder Agent 构建完成'}
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {project.name}
            </p>
          </div>
        </div>

        {/* 功能列表 */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">
              功能列表
              <span className="ml-2 text-sm font-normal text-gray-400">
                共 {project.features.length} 条
              </span>
            </h2>
          </div>
          {project.features.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-gray-400">
              暂无功能条目
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {project.features.map((feature) => (
                <li key={feature.id} className="px-6 py-4">
                  <div className="flex items-start gap-3">
                    <span className="shrink-0 w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-semibold text-gray-500">
                      {feature.priority}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-xs font-mono text-gray-400">{feature.featureId}</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            categoryColor[feature.category] ?? 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {categoryLabel[feature.category] ?? feature.category}
                        </span>
                        <BuildStatusBadge passes={feature.passes} />
                      </div>
                      <p className="text-sm text-gray-800 leading-relaxed">
                        {feature.description}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* SSE 实时进度（仅 building 状态时渲染） */}
        {project.status === 'building' && (
          <BuildProgress projectId={projectId} />
        )}
      </main>
    </div>
  )
}
