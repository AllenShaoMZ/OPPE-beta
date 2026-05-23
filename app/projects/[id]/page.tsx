import { auth } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import PlannerSection from './components/PlannerSection'
import BuildHistory from './components/BuildHistory'
import BuildReport from './components/BuildReport'
import EditableTitle from './components/EditableTitle'

interface ProjectPageProps {
  params: Promise<{ id: string }>
}

export default async function ProjectPage({ params }: ProjectPageProps) {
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
      buildLogs: {
        orderBy: { createdAt: 'desc' },
      },
    },
  })

  if (!project) {
    notFound()
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center min-w-0">
          <a
            href="/dashboard"
            className="text-sm text-gray-500 hover:text-gray-700 transition-colors mr-4 shrink-0"
          >
            ← 返回
          </a>
          <span className="text-gray-900 font-semibold truncate">OPPE</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
          {/* Feature 021：内联编辑项目名称 */}
          <EditableTitle projectId={project.id} initialName={project.name} />
          {project.description && (
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap mt-3">
              {project.description}
            </p>
          )}
          <p className="mt-3 text-xs text-gray-400">
            创建于 {new Date(project.createdAt).toLocaleDateString('zh-CN')}
          </p>
        </div>

        <PlannerSection
          projectId={project.id}
          status={project.status}
          features={project.features}
          description={project.description ?? ''}
        />

        {project.status === 'completed' && (
          <BuildReport projectId={project.id} features={project.features} />
        )}

        {/* Feature 017：构建历史折叠区域 */}
        <BuildHistory buildLogs={project.buildLogs} />
      </main>
    </div>
  )
}
