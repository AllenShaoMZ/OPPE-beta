import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import LogoutButton from './LogoutButton'
import NewProjectButton from './NewProjectButton'
import DeleteProjectButton from './DeleteProjectButton'
import RenameProjectButton from './RenameProjectButton'

const statusLabel: Record<string, string> = {
  pending: '待规划',
  planning: '规划中',
  planned: '已规划',
  building: '构建中',
  completed: '已完成',
  failed: '构建失败',
}

const statusColor: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-500',
  planning: 'bg-blue-100 text-blue-600',
  planned: 'bg-indigo-100 text-indigo-600',
  building: 'bg-yellow-100 text-yellow-700',
  completed: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-700',
}

export default async function DashboardPage() {
  const session = await auth()

  // 未登录则跳转到登录页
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
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-semibold text-gray-900">我的项目</h1>
          <NewProjectButton />
        </div>

        {projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <p className="text-gray-500 text-sm">暂无项目，点击「新建项目」开始</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((project) => (
              <div key={project.id} className="relative group">
                <Link
                  href={project.status === 'failed' ? `/projects/${project.id}/build` : `/projects/${project.id}`}
                  className={`rounded-xl border bg-white p-5 shadow-sm hover:shadow-md transition-shadow block ${
                    project.status === 'failed' ? 'border-red-300' : 'border-gray-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h2 className="text-base font-semibold text-gray-900 truncate flex-1">
                      {project.name}
                    </h2>
                    <span
                      className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                        statusColor[project.status] ?? 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {statusLabel[project.status] ?? project.status}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">
                    {new Date(project.createdAt).toLocaleDateString('zh-CN')}
                  </p>
                  {project._count.toolRecords > 0 && (
                    <p className="text-xs text-gray-400 mt-1">
                      {project._count.toolRecords} 条记录
                    </p>
                  )}
                </Link>
                {/* 管理操作（悬浮时显示在卡片右上角） */}
                <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <RenameProjectButton projectId={project.id} currentName={project.name} />
                  <DeleteProjectButton projectId={project.id} projectName={project.name} />
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
