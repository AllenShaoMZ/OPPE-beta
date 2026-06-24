import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import LogoutButton from './LogoutButton'
import NewProjectButton from './NewProjectButton'
import WelcomeGuide from './WelcomeGuide'
import ProjectList from './ProjectList'

const statusLabel: Record<string, string> = {
  pending: '待规划',
  planning: '规划中',
  planned: '已规划',
  building: '构建中',
  completed: '已完成',
  partial: '部分完成',
  failed: '构建失败',
  cancelled: '已取消',
}

const statusColor: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-500',
  planning: 'bg-blue-100 text-blue-600',
  planned: 'bg-indigo-100 text-indigo-600',
  building: 'bg-yellow-100 text-yellow-700',
  completed: 'bg-green-100 text-green-700',
  partial: 'bg-orange-100 text-orange-700',
  failed: 'bg-red-100 text-red-700',
  cancelled: 'bg-gray-200 text-gray-500',
}

export default async function DashboardPage() {
  const session = await auth()

  if (!session?.user) {
    redirect('/login')
  }

  const userId = parseInt(session.user.id as string, 10)
  const projects = await prisma.project.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { toolRecords: true } },
    },
  })

  const projectIds = projects.map((p) => p.id)

  // 统计数据（并行查询）
  const [totalRecords, totalFeaturesWithQA, passedFeatures] = await Promise.all([
    projectIds.length
      ? prisma.toolRecord.count({ where: { projectId: { in: projectIds } } })
      : Promise.resolve(0),
    projectIds.length
      ? prisma.feature.count({ where: { projectId: { in: projectIds }, qaReport: { not: null } } })
      : Promise.resolve(0),
    projectIds.length
      ? prisma.feature.count({ where: { projectId: { in: projectIds }, passes: true } })
      : Promise.resolve(0),
  ])

  const completedProjects = projects.filter((p) => p.status === 'completed').length
  const partialProjects = projects.filter((p) => p.status === 'partial').length
  const qaPassRate = totalFeaturesWithQA > 0
    ? Math.round((passedFeatures / totalFeaturesWithQA) * 100)
    : null

  const stats = [
    { label: '总项目', value: projects.length, unit: '个' },
    { label: '已完成工具', value: completedProjects, unit: '个', highlight: completedProjects > 0 },
    { label: '部分完成', value: partialProjects, unit: '个', highlight: false, warn: partialProjects > 0 },
    { label: '数据记录', value: totalRecords, unit: '条' },
    { label: 'QA 通过率', value: qaPassRate !== null ? `${qaPassRate}%` : '—', unit: '' },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <span className="text-gray-900 font-semibold">OPPE</span>
          <div className="flex items-center min-w-0">
            <span className="text-sm text-gray-700 truncate max-w-[140px] sm:max-w-none">
              {session.user.email}
            </span>
            <a
              href="/settings"
              className="text-sm text-gray-500 hover:text-gray-700 border border-gray-200 rounded-lg px-3 py-1.5 ml-2 hover:bg-gray-50 transition-colors"
            >
              设置
            </a>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* 统计面板 */}
        {projects.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            {stats.map((s) => (
              <div key={s.label} className="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
                <p className="text-xs text-gray-500 mb-1">{s.label}</p>
                <p className={`text-2xl font-bold ${s.highlight ? 'text-green-600' : s.warn ? 'text-orange-600' : 'text-gray-900'}`}>
                  {s.value}
                  {s.unit && <span className="text-sm font-normal text-gray-400 ml-1">{s.unit}</span>}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-semibold text-gray-900">我的项目</h1>
          <NewProjectButton />
        </div>

        {projects.length === 0 ? (
          <WelcomeGuide />
        ) : (
          <ProjectList
            projects={projects}
            statusLabel={statusLabel}
            statusColor={statusColor}
          />
        )}
      </main>
    </div>
  )
}
