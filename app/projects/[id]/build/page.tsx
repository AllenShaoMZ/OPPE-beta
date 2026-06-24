import { auth } from '@/lib/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRoleByKey } from '@/lib/role-prompts'
import { getSkill } from '@/lib/skills'
import BuildView from './BuildView'
import RetryButton from './RetryButton'
import RebuildAllButton from './RebuildAllButton'
import CancelBuildButton from './CancelBuildButton'
import EditFeatureDialog from '../components/EditFeatureDialog'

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

// ── 使用手册卡片（按技术栈展示项目打开方式）─────────────────────────────

interface ManualCardProps {
  techStack: string
  outputDirectory: string | null | undefined
  projectName: string
}

function ManualCard({ techStack, outputDirectory, projectName }: ManualCardProps) {
  const dir = outputDirectory ?? '（未设置输出目录）'

  const steps: { title: string; command?: string; description: string }[] = []

  if (techStack === 'vanilla') {
    steps.push(
      { title: '打开输出目录', command: dir, description: '在文件管理器中进入此目录' },
      { title: '双击 index.html', description: '直接用浏览器打开即可使用，无需安装任何依赖' },
    )
  } else if (techStack === 'nextjs' || techStack === 'vite') {
    const port = techStack === 'nextjs' ? '3000' : '5173'
    steps.push(
      { title: '进入项目目录', command: `cd ${dir}`, description: '在终端中打开此目录' },
      { title: '安装依赖', command: 'npm install', description: '下载项目所需的所有依赖包' },
      { title: '启动开发服务器', command: 'npm run dev', description: `启动后在浏览器打开 http://localhost:${port}` },
    )
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
      <div className="px-6 py-4 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <svg className="w-5 h-5 text-blue-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
          <h2 className="text-base font-semibold text-gray-900">使用手册</h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">
            {techStack === 'vanilla' ? '单页工具' : techStack === 'nextjs' ? 'Next.js' : 'Vite + React'}
          </span>
        </div>
        <p className="text-xs text-gray-400 mt-1">项目「{projectName}」已在本地生成，按以下步骤打开</p>
      </div>
      <div className="px-6 py-4">
        <ol className="space-y-4">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-xs font-semibold text-blue-600">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-800">{step.title}</p>
                <p className="text-xs text-gray-500 mt-0.5">{step.description}</p>
                {step.command && (
                  <div className="mt-2 px-3 py-2 bg-gray-900 rounded-md group relative">
                    <code className="text-xs text-green-300 font-mono break-all">{step.command}</code>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>

        {/* 额外提示 */}
        <div className="mt-4 pt-4 border-t border-gray-100">
          <div className="flex items-start gap-2">
            <svg className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-xs text-gray-500">
              {techStack === 'vanilla'
                ? '也可以点击上方的「访问工具」按钮，通过 OPPE 在线使用（无需打开本地文件）。'
                : '也可以点击上方的「访问工具」按钮，通过 OPPE 内置工具页使用（基于生成的 Schema 渲染，不依赖本地开发服务器）。'}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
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

  const hasFailedFeatures = project.features.some((f) => !f.passes)
  const showRebuildAll = project.status === 'failed' || project.status === 'completed' || project.status === 'partial' || project.status === 'cancelled'

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between min-w-0">
          <div className="flex items-center min-w-0">
            <a
              href={`/projects/${projectId}`}
              className="text-sm text-gray-500 hover:text-gray-700 transition-colors mr-4 shrink-0"
            >
              ← 返回
            </a>
            <span className="text-gray-900 font-semibold truncate">OPPE</span>
            {(() => {
              let roles: string[] = []
              try { roles = JSON.parse((project as { engineerRoles?: string }).engineerRoles ?? '[]') as string[] } catch {}
              if (roles.length === 0) return null
              return (
                <div className="flex items-center gap-1 ml-4">
                  {roles.map((r) => {
                    const info = getRoleByKey(r)
                    return (
                      <span key={r} className="text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 font-medium">
                        {info?.label ?? r}
                      </span>
                    )
                  })}
                  {(() => {
                    let skills: string[] = []
                    try { skills = JSON.parse((project as { skills?: string }).skills ?? '[]') as string[] } catch {}
                    return skills.map((s) => {
                      const info = getSkill(s)
                      return (
                        <span key={s} className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-medium">
                          {info?.icon}
                        </span>
                      )
                    })
                  })()}
                </div>
              )
            })()}
          </div>
          {showRebuildAll && <RebuildAllButton projectId={projectId} />}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        {/* 构建状态横幅 */}
        <div className={`rounded-xl border shadow-sm p-6 mb-6 flex items-center gap-4 ${
          project.status === 'completed'
            ? 'bg-green-50 border-green-200'
            : project.status === 'failed'
            ? 'bg-red-50 border-red-200'
            : project.status === 'partial'
            ? 'bg-orange-50 border-orange-200'
            : project.status === 'cancelled'
            ? 'bg-gray-50 border-gray-300'
            : 'bg-white border-blue-200'
        }`}>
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
            ) : project.status === 'failed' ? (
              <svg
                className="h-8 w-8 text-red-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            ) : project.status === 'partial' ? (
              <svg
                className="h-8 w-8 text-orange-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            ) : project.status === 'cancelled' ? (
              <svg
                className="h-8 w-8 text-gray-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg
                className="h-8 w-8 text-green-600"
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
            <h1 className={`text-base font-semibold ${
              project.status === 'completed' ? 'text-green-800'
              : project.status === 'failed' ? 'text-red-700'
              : project.status === 'partial' ? 'text-orange-800'
              : project.status === 'cancelled' ? 'text-gray-600'
              : 'text-gray-900'
            }`}>
              {project.status === 'building'
                ? 'Builder Agent 正在构建功能...'
                : project.status === 'failed'
                ? '构建失败'
                : project.status === 'partial'
                ? '构建完成（部分功能未通过）'
                : project.status === 'cancelled'
                ? '构建已取消'
                : '构建完成！🎉'}
            </h1>
            <p className={`text-sm mt-0.5 ${
              project.status === 'completed' ? 'text-green-700'
              : project.status === 'failed' ? 'text-red-600'
              : project.status === 'partial' ? 'text-orange-700'
              : project.status === 'cancelled' ? 'text-gray-500'
              : 'text-gray-500'
            }`}>
              {project.status === 'completed'
                ? `共 ${project.features.length} 个功能，全部验证通过 · ${project.name}`
                : project.status === 'failed'
                ? `构建过程中发生系统异常 · ${project.name}`
                : project.status === 'partial'
                ? `共 ${project.features.length} 个功能，${project.features.filter(f => f.passes).length} 个通过 · ${project.name}`
                : project.status === 'cancelled'
                ? `构建已被手动中止 · ${project.name}`
                : project.name}
            </p>
          </div>
          {/* 构建中显示取消按钮 */}
          {project.status === 'building' && (
            <CancelBuildButton projectId={projectId} />
          )}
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
                    {/* 验证失败的功能显示「重试」按钮（completed 或 failed 状态均可重试） */}
                    {!feature.passes && (project.status === 'completed' || project.status === 'failed' || project.status === 'partial') && (
                      <RetryButton projectId={projectId} featureId={feature.featureId} />
                    )}
                    {/* 编辑按钮 — 所有状态均可编辑 */}
                    {(project.status === 'completed' || project.status === 'failed' || project.status === 'partial' || project.status === 'cancelled') && (
                      <EditFeatureDialog
                        projectId={projectId}
                        featureId={feature.featureId}
                        featureDescription={feature.description}
                        initialSteps={JSON.parse(feature.steps ?? '[]') as string[]}
                        initialCriteria={JSON.parse(feature.acceptanceCriteria ?? '[]') as string[]}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* SSE 实时进度 + 预览（仅 building 状态时渲染） */}
        {project.status === 'building' && (
          <BuildView
            projectId={projectId}
            totalFeatures={project.features.length}
            outputDirectory={(project as { outputDirectory?: string | null }).outputDirectory}
            techStack={project.techStack ?? 'vanilla'}
          />
        )}

    // 展示「访问工具」（completed 或 partial 都显示）
        {project.status === 'completed' && (
          <div className="space-y-4 mt-6">
            {/* 工具访问卡片 */}
            <div className="bg-green-50 rounded-xl border border-green-200 shadow-sm p-6">
              <div className="flex items-center gap-3 mb-4">
                <svg className="h-6 w-6 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                </svg>
                <h2 className="text-base font-semibold text-green-800">工具已就绪！</h2>
              </div>
              <p className="text-sm text-green-700 mb-4">
                所有功能已构建并通过验证，您的工具现在可以访问了。
              </p>
              <a href={`/tools/${projectId}`} className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors">
                访问工具
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            </div>

            {/* 使用手册 */}
            <ManualCard
              techStack={project.techStack ?? 'vanilla'}
              outputDirectory={(project as { outputDirectory?: string | null }).outputDirectory}
              projectName={project.name}
            />
          </div>
        )}

        {/* 「部分完成」状态：工具可访问但有功能未通过，显示警告 + 使用手册 */}
        {project.status === 'partial' && (
          <div className="space-y-4 mt-6">
            {/* 部分完成警告 */}
            <div className="bg-orange-50 rounded-xl border border-orange-200 shadow-sm p-6">
              <div className="flex items-center gap-3 mb-4">
                <svg className="h-6 w-6 text-orange-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h2 className="text-base font-semibold text-orange-800">部分功能未通过验证</h2>
              </div>
              <p className="text-sm text-orange-700 mb-4">
                共 {project.features.length} 个功能，其中 {project.features.filter(f => f.passes).length} 个通过，{project.features.filter(f => !f.passes).length} 个未通过。工具基础功能已可用，但部分功能可能需要重新构建。
              </p>
              <div className="flex items-center gap-3">
                <a href={`/tools/${projectId}`} className="inline-flex items-center gap-2 px-4 py-2 bg-orange-600 text-white text-sm font-medium rounded-lg hover:bg-orange-700 transition-colors">
                  访问工具
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              </div>
            </div>

            {/* 使用手册 */}
            <ManualCard
              techStack={project.techStack ?? 'vanilla'}
              outputDirectory={(project as { outputDirectory?: string | null }).outputDirectory}
              projectName={project.name}
            />
          </div>
        )}
      </main>
    </div>
  )
}
