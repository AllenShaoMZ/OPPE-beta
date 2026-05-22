import { auth } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import CopyLinkButton from './CopyLinkButton'

interface ToolPageProps {
  params: Promise<{ projectId: string }>
}

export default async function ToolPage({ params }: ToolPageProps) {
  const session = await auth()
  if (!session?.user) {
    redirect('/login')
  }

  const { projectId } = await params
  const projectIdNum = parseInt(projectId, 10)
  if (isNaN(projectIdNum)) {
    notFound()
  }

  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({
    where: { id: projectIdNum, userId },
    include: {
      features: {
        where: { passes: true },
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
          <CopyLinkButton />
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
              </div>
              <h1 className="text-xl font-bold text-gray-900 mb-2">{project.name}</h1>
              {project.description && (
                <p className="text-sm text-gray-600">{project.description}</p>
              )}
              <p className="text-xs text-gray-400 mt-2">
                创建于 {new Date(project.createdAt).toLocaleDateString('zh-CN')}
              </p>
            </div>
          </div>
        </div>

        {/* 功能列表 */}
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
      </main>
    </div>
  )
}
