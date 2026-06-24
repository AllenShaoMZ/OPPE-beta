import { auth } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRoleByKey } from '@/lib/role-prompts'
import { getSkill } from '@/lib/skills'
import PlannerSection from './components/PlannerSection'
import BuildHistory from './components/BuildHistory'
import BuildReport from './components/BuildReport'
import OutputFilesSection from './components/OutputFilesSection'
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

          {/* 输出目录（构建后显示） */}
          {(project as { outputDirectory?: string | null }).outputDirectory && (
            <div className="mt-2 flex items-center gap-2 text-xs text-gray-500">
              <span>📁</span>
              <code className="font-mono bg-gray-100 px-1.5 py-0.5 rounded text-gray-600">{(project as { outputDirectory?: string | null }).outputDirectory}</code>
            </div>
          )}

          {/* 显示 Planner 自动检测的技术栈 */}
          {project.techStack && project.techStack !== 'vanilla' && (
            <div className="mt-3 flex items-center gap-1.5">
              <span className="text-xs text-gray-400">类型：</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">
                {project.techStack === 'nextjs' ? 'Next.js 全栈' : project.techStack === 'vite' ? 'Vite + React' : '单页工具'}
              </span>
              <span className="text-xs text-gray-400 ml-1">🤖 自动判断</span>
            </div>
          )}

          {/* 显示 Planner 自动检测的工程师角色 */}
          {(() => {
            let roles: string[] = []
            try { roles = JSON.parse((project as { engineerRoles?: string }).engineerRoles ?? '[]') as string[] } catch {}
            if (roles.length === 0) return null
            return (
              <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-gray-400">角色：</span>
                {roles.map((r) => {
                  const info = getRoleByKey(r)
                  return (
                    <span key={r} className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
                      {info?.label ?? r}
                    </span>
                  )
                })}
              </div>
            )
          })()}

          {/* 显示检测到的工具技能 */}
          {(() => {
            let skills: string[] = []
            try { skills = JSON.parse((project as { skills?: string }).skills ?? '[]') as string[] } catch {}
            if (skills.length === 0) return null
            return (
              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-gray-400">技能：</span>
                {skills.map((s) => {
                  const info = getSkill(s)
                  return (
                    <span key={s} className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">
                      {info?.icon} {info?.label ?? s}
                    </span>
                  )
                })}
              </div>
            )
          })()}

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

        {/* 构建完成/失败/取消/部分完成时显示快捷入口 */}
        {(project.status === 'completed' || project.status === 'failed' || project.status === 'cancelled' || project.status === 'partial') && (
          <div className="mt-6 flex items-center gap-3 justify-center">
            <a
              href={`/projects/${project.id}/build`}
              className="px-4 py-2 bg-white border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
            >
              📋 查看构建详情
            </a>
            {(project.status === 'completed' || project.status === 'partial') && (project as { outputDirectory?: string | null }).outputDirectory && (
              <a
                href={`/api/projects/${project.id}/download`}
                className="px-4 py-2 bg-white border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
              >
                📦 下载项目文件
              </a>
            )}
            {project.status === 'completed' && (
              <a
                href={`/tools/${project.id}`}
                className="inline-flex items-center gap-2 px-5 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors"
              >
                访问工具 →
              </a>
            )}
          </div>
        )}

        {project.status === 'completed' && (
          <BuildReport projectId={project.id} features={project.features} />
        )}

        {/* 📁 生成文件 — 构建完成后可查看输出文件 */}
        {(project.status === 'completed' || project.status === 'partial' || project.status === 'failed') &&
          (project as { outputDirectory?: string | null }).outputDirectory && (
          <OutputFilesSection projectId={project.id} />
        )}

        {/* Feature 017：构建历史折叠区域 */}
        <BuildHistory buildLogs={project.buildLogs} />
      </main>
    </div>
  )
}
