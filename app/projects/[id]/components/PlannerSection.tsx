'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog } from '@base-ui/react/dialog'

interface Feature {
  id: number
  projectId: number
  featureId: string
  category: string
  priority: number
  description: string
  steps: string
  acceptanceCriteria: string | null
  passes: boolean
  createdAt: Date
  updatedAt: Date
}

function AcceptanceCriteriaList({ raw }: { raw: string | null }) {
  if (!raw) return null
  let criteria: string[]
  try {
    criteria = JSON.parse(raw) as string[]
  } catch {
    return null
  }
  if (!criteria.length) return null
  return (
    <ul className="mt-2 space-y-1">
      {criteria.map((c, i) => (
        <li key={i} className="flex items-start gap-1.5 text-xs text-gray-500">
          <span className="shrink-0 mt-0.5">○</span>
          <span>{c}</span>
        </li>
      ))}
    </ul>
  )
}

function StepsList({ raw }: { raw: string }) {
  let steps: string[]
  try {
    steps = JSON.parse(raw) as string[]
  } catch {
    return null
  }
  if (!steps.length) return null
  return (
    <ul className="mt-2 space-y-1">
      {steps.map((s, i) => (
        <li key={i} className="flex items-start gap-1.5 text-xs text-gray-400">
          <span className="shrink-0 w-4 h-4 rounded-full bg-gray-100 flex items-center justify-center text-[10px] font-semibold text-gray-500 mt-0.5">
            {i + 1}
          </span>
          <span className="font-mono">{s}</span>
        </li>
      ))}
    </ul>
  )
}

interface PlannerSectionProps {
  projectId: number
  status: string
  features: Feature[]
  description?: string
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

/** 从 description 中提取原始描述和 assumptions */
function parseDescription(fullDescription: string): {
  baseDescription: string
  assumptions: string[]
} {
  const sepIdx = fullDescription.indexOf('\n\n<!-- OPPE_ASSUMPTIONS -->')
  if (sepIdx < 0) {
    return { baseDescription: fullDescription, assumptions: [] }
  }
  const baseDescription = fullDescription.slice(0, sepIdx)
  const jsonPart = fullDescription.slice(sepIdx + '\n\n<!-- OPPE_ASSUMPTIONS -->\n'.length).trim()
  let assumptions: string[] = []
  try {
    assumptions = JSON.parse(jsonPart) as string[]
  } catch {
    // ignore parse errors
  }
  return { baseDescription, assumptions }
}

export default function PlannerSection({ projectId, status, features, description = '' }: PlannerSectionProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [buildLoading, setBuildLoading] = useState(false)
  const [buildError, setBuildError] = useState<string | null>(null)

  // 目录选择 Dialog 相关状态
  const [dirDialogOpen, setDirDialogOpen] = useState(false)
  const [outputDirectory, setOutputDirectory] = useState('')
  const [dirError, setDirError] = useState<string | null>(null)

  // 重新规划 Dialog 相关状态
  const [replanOpen, setReplanOpen] = useState(false)
  const [replanDesc, setReplanDesc] = useState(description)
  const [replanLoading, setReplanLoading] = useState(false)
  const [replanError, setReplanError] = useState<string | null>(null)

  // Feature 018：追加功能 Dialog 相关状态
  const [appendOpen, setAppendOpen] = useState(false)
  const [appendDesc, setAppendDesc] = useState('')
  const [appendLoading, setAppendLoading] = useState(false)
  const [appendError, setAppendError] = useState<string | null>(null)

  // === 新增：用户确认环节状态 ===
  // 解析 assumptions
  const { baseDescription, assumptions: parsedAssumptions } = useMemo(
    () => parseDescription(description),
    [description]
  )
  // 选中的功能 featureId 列表（默认全选）
  const [selectedFeatureIds, setSelectedFeatureIds] = useState<Set<string>>(
    () => new Set(features.map((f) => f.featureId))
  )
  // 用户编辑的 assumptions 文本（多行，每行一条）
  const [assumptionsText, setAssumptionsText] = useState<string>(
    () => parsedAssumptions.join('\n')
  )
  // 展开的功能 featureId 集合
  const [expandedFeatureIds, setExpandedFeatureIds] = useState<Set<string>>(new Set())
  // 确认中状态
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)

  function toggleFeature(featureId: string) {
    setSelectedFeatureIds((prev) => {
      const next = new Set(prev)
      if (next.has(featureId)) {
        next.delete(featureId)
      } else {
        next.add(featureId)
      }
      return next
    })
  }

  function toggleSelectAll() {
    if (selectedFeatureIds.size === features.length) {
      // 全部取消
      setSelectedFeatureIds(new Set())
    } else {
      // 全选
      setSelectedFeatureIds(new Set(features.map((f) => f.featureId)))
    }
  }

  function toggleExpand(featureId: string) {
    setExpandedFeatureIds((prev) => {
      const next = new Set(prev)
      if (next.has(featureId)) {
        next.delete(featureId)
      } else {
        next.add(featureId)
      }
      return next
    })
  }

  async function handleStartPlanning() {
    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`/api/projects/${projectId}/plan`, {
        method: 'POST',
      })

      if (!res.ok) {
        throw new Error('规划失败，请稍后重试')
      }

      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '规划失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  // === 新增：确认功能选择 ===
  async function handleConfirm() {
    if (selectedFeatureIds.size === 0) {
      setConfirmError('请至少选择一个功能')
      return
    }

    setConfirmLoading(true)
    setConfirmError(null)

    try {
      const res = await fetch(`/api/projects/${projectId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedFeatureIds: Array.from(selectedFeatureIds),
          assumptions: assumptionsText,
        }),
      })

      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        throw new Error(data.error ?? '确认失败，请稍后重试')
      }

      // 确认成功 → 打开目录选择 Dialog
      setDirDialogOpen(true)
      setOutputDirectory('')
      setDirError(null)
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : '确认失败，请稍后重试')
    } finally {
      setConfirmLoading(false)
    }
  }

  // 确认目录后启动构建
  async function handleStartBuilding() {
    if (!outputDirectory.trim()) {
      setDirError('请填写输出目录路径')
      return
    }

    setBuildLoading(true)
    setBuildError(null)
    setDirError(null)

    try {
      const res = await fetch(`/api/projects/${projectId}/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outputDirectory: outputDirectory.trim() }),
      })

      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        throw new Error(data.error ?? '启动构建失败，请稍后重试')
      }

      router.push(`/projects/${projectId}/build`)
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : '启动构建失败，请稍后重试')
      setBuildLoading(false)
    }
  }

  // 提交「重新规划」：先 PATCH 更新描述，再 POST 触发 Planner 重新生成
  async function handleReplan() {
    // 客户端校验：描述不能为空
    if (!replanDesc.trim()) {
      setReplanError('项目描述不能为空')
      return
    }

    setReplanLoading(true)
    setReplanError(null)

    try {
      // 第一步：更新描述，status 重置为 pending
      const patchRes = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: replanDesc.trim() }),
      })

      if (!patchRes.ok) {
        const data = (await patchRes.json()) as { error?: string }
        throw new Error(data.error ?? '更新描述失败，请稍后重试')
      }

      // 第二步：调用 Planner 重新生成功能列表
      const planRes = await fetch(`/api/projects/${projectId}/plan`, {
        method: 'POST',
      })

      if (!planRes.ok) {
        throw new Error('重新规划失败，请稍后重试')
      }

      // 成功后关闭 Dialog，刷新页面展示新功能列表
      setReplanOpen(false)
      router.refresh()
    } catch (err) {
      setReplanError(err instanceof Error ? err.message : '重新规划失败，请稍后重试')
    } finally {
      setReplanLoading(false)
    }
  }

  // Feature 018：提交「追加功能」，调用 POST /api/projects/[id]/append，再调用 plan
  async function handleAppend() {
    if (!appendDesc.trim()) {
      setAppendError('追加需求描述不能为空')
      return
    }

    setAppendLoading(true)
    setAppendError(null)

    try {
      // 第一步：追加描述，status 重置为 pending
      const appendRes = await fetch(`/api/projects/${projectId}/append`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appendDescription: appendDesc.trim() }),
      })

      if (!appendRes.ok) {
        const data = (await appendRes.json()) as { error?: string }
        throw new Error(data.error ?? '追加功能失败，请稍后重试')
      }

      // 第二步：调用 Planner 重新生成功能列表（含追加需求）
      const planRes = await fetch(`/api/projects/${projectId}/plan`, {
        method: 'POST',
      })

      if (!planRes.ok) {
        throw new Error('重新规划失败，请稍后重试')
      }

      // 成功后关闭 Dialog，刷新页面展示新功能列表
      setAppendOpen(false)
      setAppendDesc('')
      router.refresh()
    } catch (err) {
      setAppendError(err instanceof Error ? err.message : '追加功能失败，请稍后重试')
    } finally {
      setAppendLoading(false)
    }
  }

  // 状态：pending — 显示「开始规划」按钮
  if (status === 'pending') {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
        <p className="text-sm text-gray-500 mb-4">
          点击下方按钮，Planner Agent 将根据你的描述生成功能列表
        </p>
        {error && (
          <div className="text-sm text-red-600 mb-4 bg-red-50 rounded-lg px-4 py-2 text-left">
            <p>{error}</p>
            {(error.toLowerCase().includes('cli') || error.toLowerCase().includes('oauth') || error.toLowerCase().includes('api key')) && (
              <p className="mt-1 text-red-500">
                提示：请确认已在{' '}
                <a href="/settings" className="underline font-medium">设置</a>
                {' '}中填写正确的 API Key（需从 console.anthropic.com 获取，而非 Claude Code CLI 会话令牌）。
              </p>
            )}
          </div>
        )}
        <button
          onClick={handleStartPlanning}
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
        >
          {loading && (
            <svg className="animate-spin w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          )}
          {loading ? '规划中...' : '开始规划'}
        </button>
      </div>
    )
  }

  // 状态：planning — 显示加载动画
  if (status === 'planning') {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <div className="flex justify-center mb-4">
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
        </div>
        <p className="text-sm text-gray-600 font-medium">Planner 正在生成功能列表...</p>
        <p className="text-xs text-gray-400 mt-1">通常需要 10–30 秒，请耐心等待</p>
      </div>
    )
  }

  // 状态：completed — 展示功能列表，显示「追加功能」按钮（Feature 018）
  if (status === 'completed' && features.length > 0) {
    return (
      <div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">
              功能列表
              <span className="ml-2 text-sm font-normal text-gray-400">
                共 {features.length} 条
              </span>
            </h2>
          </div>
          <ul className="divide-y divide-gray-100">
            {features.map((feature) => (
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
                      {feature.passes && (
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
                          已验证 ✓
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-800 leading-relaxed">{feature.description}</p>
                    <AcceptanceCriteriaList raw={feature.acceptanceCriteria} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Feature 018：「追加功能」按钮 */}
        <div className="mt-6 flex justify-center">
          <button
            onClick={() => {
              setAppendDesc('')
              setAppendError(null)
              setAppendOpen(true)
            }}
            className="px-5 py-2.5 bg-white border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
          >
            + 追加功能
          </button>
        </div>

        {/* 追加功能 Dialog */}
        <Dialog.Root open={appendOpen} onOpenChange={setAppendOpen}>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 bg-black/40 z-40" />
            <Dialog.Popup className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-lg bg-white rounded-xl shadow-xl p-6">
              <Dialog.Title className="text-lg font-semibold text-gray-900 mb-2">
                追加功能需求
              </Dialog.Title>
              <Dialog.Description className="text-sm text-gray-500 mb-4">
                描述你想要追加的新功能，Planner 将重新生成包含新需求的功能列表。
              </Dialog.Description>

              <textarea
                value={appendDesc}
                onChange={(e) => setAppendDesc(e.target.value)}
                rows={4}
                placeholder="例如：再加一个数据导出 CSV 的功能"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />

              {appendError && (
                <p className="mt-2 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {appendError}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-3">
                <Dialog.Close
                  disabled={appendLoading}
                  className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60 transition-colors"
                >
                  取消
                </Dialog.Close>
                <button
                  onClick={handleAppend}
                  disabled={appendLoading}
                  className="px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  {appendLoading ? '处理中...' : '确认追加'}
                </button>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    )
  }

  // ============================================================
  // 状态：planned — 用户确认环节（新）
  // ============================================================
  if (status === 'planned' && features.length > 0) {
    return (
      <div>
        {/* Planner 假设区域 */}
        <div className="bg-amber-50 rounded-xl border border-amber-200 shadow-sm p-6 mb-6">
          <div className="flex items-start gap-2 mb-3">
            <span className="text-lg shrink-0">💡</span>
            <div>
              <h3 className="text-sm font-semibold text-amber-800">Planner 做了哪些假设？</h3>
              <p className="text-xs text-amber-600 mt-0.5">
                Planner 在分析你的需求时做了以下假设，你可以修改或补充。修正后点击下方「确认并开始构建」。
              </p>
            </div>
          </div>
          <textarea
            value={assumptionsText}
            onChange={(e) => setAssumptionsText(e.target.value)}
            rows={5}
            placeholder="每行一条假设，例如：&#10;假设用户使用桌面端浏览器&#10;假设数据存储在本地 localStorage&#10;假设不需要用户登录"
            className="w-full border border-amber-300 rounded-lg px-3 py-2 text-sm text-gray-800 resize-none focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent bg-white"
          />
        </div>

        {/* 功能列表 */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-gray-900">
                功能选择
                <span className="ml-2 text-sm font-normal text-gray-400">
                  {selectedFeatureIds.size}/{features.length} 条已选
                </span>
              </h2>
              <button
                onClick={toggleSelectAll}
                className="text-xs text-blue-600 hover:text-blue-700 font-medium transition-colors"
              >
                {selectedFeatureIds.size === features.length ? '全部取消' : '全选'}
              </button>
            </div>
          </div>
          <ul className="divide-y divide-gray-100">
            {features.map((feature) => {
              const isExpanded = expandedFeatureIds.has(feature.featureId)
              const isSelected = selectedFeatureIds.has(feature.featureId)

              return (
                <li key={feature.id} className="px-6 py-4">
                  <div className="flex items-start gap-3">
                    {/* 复选框 */}
                    <label className="shrink-0 pt-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleFeature(feature.featureId)}
                        className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </label>

                    {/* 序号 */}
                    <span className="shrink-0 w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-semibold text-gray-500">
                      {feature.priority}
                    </span>

                    {/* 内容区 */}
                    <div className="flex-1 min-w-0">
                      {/* 头部：可点击展开 */}
                      <button
                        onClick={() => toggleExpand(feature.featureId)}
                        className="w-full text-left group"
                      >
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="text-xs font-mono text-gray-400">{feature.featureId}</span>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              categoryColor[feature.category] ?? 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {categoryLabel[feature.category] ?? feature.category}
                          </span>
                          {feature.passes && (
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
                              已验证 ✓
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <p className={`text-sm leading-relaxed ${isSelected ? 'text-gray-800' : 'text-gray-400 line-through'}`}>
                            {feature.description}
                          </p>
                          <svg
                            className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </button>

                      {/* 展开详情：验收标准 + 执行步骤 */}
                      {isExpanded && (
                        <div className="mt-3 pl-0 space-y-3">
                          {/* 验收标准 */}
                          {feature.acceptanceCriteria && (() => {
                            let criteria: string[] = []
                            try { criteria = JSON.parse(feature.acceptanceCriteria) as string[] } catch {}
                            if (!criteria.length) return null
                            return (
                              <div className="bg-green-50 rounded-lg px-3 py-2 border border-green-100">
                                <h4 className="text-xs font-semibold text-green-700 mb-1.5">✅ 验收标准</h4>
                                <ul className="space-y-1">
                                  {criteria.map((c, i) => (
                                    <li key={i} className="flex items-start gap-1.5 text-xs text-green-800">
                                      <span className="shrink-0 mt-0.5">✓</span>
                                      <span>{c}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )
                          })()}

                          {/* 执行步骤 */}
                          {(() => {
                            let steps: string[] = []
                            try { steps = JSON.parse(feature.steps) as string[] } catch {}
                            if (!steps.length) return null
                            return (
                              <div className="bg-blue-50 rounded-lg px-3 py-2 border border-blue-100">
                                <h4 className="text-xs font-semibold text-blue-700 mb-1.5">📋 执行步骤</h4>
                                <ul className="space-y-1">
                                  {steps.map((s, i) => (
                                    <li key={i} className="flex items-start gap-1.5 text-xs text-blue-800">
                                      <span className="shrink-0 w-4 h-4 rounded-full bg-blue-200 flex items-center justify-center text-[10px] font-semibold text-blue-700 mt-0.5">
                                        {i + 1}
                                      </span>
                                      <span className="font-mono">{s}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        {/* 按钮区域 */}
        <div className="mt-6 flex flex-col items-center gap-3">
          {confirmError && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2 w-full text-center">
              {confirmError}
            </p>
          )}
          {buildError && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2 w-full text-center">
              {buildError}
            </p>
          )}
          <div className="flex items-center gap-3">
            {/* 「重新规划」按钮 */}
            <button
              onClick={() => {
                setReplanDesc(baseDescription)
                setReplanError(null)
                setReplanOpen(true)
              }}
              disabled={confirmLoading || buildLoading}
              className="px-5 py-2.5 bg-white border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 disabled:opacity-60 transition-colors"
            >
              重新规划
            </button>

            {/* 「确认并开始构建」按钮 */}
            <button
              onClick={handleConfirm}
              disabled={confirmLoading || buildLoading || selectedFeatureIds.size === 0}
              className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {confirmLoading && (
                <svg className="animate-spin w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {confirmLoading ? '确认中...' : '确认并开始构建'}
            </button>
          </div>
        </div>

        {/* 目录选择 Dialog */}
        <Dialog.Root open={dirDialogOpen} onOpenChange={setDirDialogOpen}>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 bg-black/40 z-40" />
            <Dialog.Popup className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-lg bg-white rounded-xl shadow-xl p-6">
              <Dialog.Title className="text-lg font-semibold text-gray-900 mb-2">
                选择输出目录
              </Dialog.Title>
              <Dialog.Description className="text-sm text-gray-500 mb-4">
                Builder 将把生成的代码文件写入此本地目录。目录不存在时会自动创建。
              </Dialog.Description>

              <label className="block text-xs font-medium text-gray-600 mb-1">
                本地目录路径
              </label>
              <input
                type="text"
                value={outputDirectory}
                onChange={(e) => setOutputDirectory(e.target.value)}
                placeholder={`例如：C:\\Users\\yourname\\Desktop\\${projectId}-tool`}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <p className="mt-1.5 text-xs text-gray-400">
                构建完成后 .oppe-build/ 临时目录将自动删除，只保留干净的代码文件。
              </p>

              {dirError && (
                <p className="mt-2 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {dirError}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-3">
                <Dialog.Close
                  disabled={buildLoading}
                  className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60 transition-colors"
                >
                  取消
                </Dialog.Close>
                <button
                  onClick={handleStartBuilding}
                  disabled={buildLoading}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  {buildLoading && (
                    <svg className="animate-spin w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  )}
                  {buildLoading ? '启动中...' : '确认并开始构建'}
                </button>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>

        {/* 重新规划 Dialog */}
        <Dialog.Root open={replanOpen} onOpenChange={setReplanOpen}>
          <Dialog.Portal>
            {/* 遮罩层 */}
            <Dialog.Backdrop className="fixed inset-0 bg-black/40 z-40" />

            {/* Dialog 内容 */}
            <Dialog.Popup className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-lg bg-white rounded-xl shadow-xl p-6">
              <Dialog.Title className="text-lg font-semibold text-gray-900 mb-2">
                修改需求描述
              </Dialog.Title>
              <Dialog.Description className="text-sm text-gray-500 mb-4">
                修改描述后，Planner 将重新生成功能列表，旧功能列表将被替换。
              </Dialog.Description>

              <textarea
                value={replanDesc}
                onChange={(e) => setReplanDesc(e.target.value)}
                rows={6}
                placeholder="描述你想要的工具，例如：帮我做一个管理读书笔记的工具"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />

              {replanError && (
                <p className="mt-2 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {replanError}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-3">
                <Dialog.Close
                  disabled={replanLoading}
                  className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60 transition-colors"
                >
                  取消
                </Dialog.Close>
                <button
                  onClick={handleReplan}
                  disabled={replanLoading}
                  className="px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  {replanLoading ? '生成中...' : '重新生成'}
                </button>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    )
  }

  // 兜底情况：planned 状态但无功能（正常情况不应出现）
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
      <p className="text-sm text-gray-500">
        Planner Agent 将为你生成功能列表，请稍候...
      </p>
    </div>
  )
}
