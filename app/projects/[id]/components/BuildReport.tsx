'use client'

import { useState } from 'react'
import RetryButton from '../build/RetryButton'
import FailureSummary from './FailureSummary'

interface QAScores {
  functional: number
  data_correctness: number
  ux: number
  visual: number
}

interface QAOutput {
  criteria_results: Array<{ criterion: string; result: string; reason: string }>
  scores: QAScores
  passes: boolean
  reason: string
  failureCategory?: string
  failureSummary?: string
}

interface BuilderOutput {
  plan: string
  selfAssessment: {
    criteria_results: Array<{ criterion: string; result: string; note?: string }>
    notes: string
  }
}

interface FeatureWithReports {
  id: number
  featureId: string
  description: string
  passes: boolean
  qaReport: string | null
  buildReport: string | null
}

interface BuildReportProps {
  projectId: number
  features: FeatureWithReports[]
}

function scoreColor(s: number) {
  if (s >= 7) return 'bg-green-100 text-green-700'
  if (s >= 5) return 'bg-yellow-100 text-yellow-700'
  return 'bg-red-100 text-red-700'
}

const SCORE_LABELS: Record<keyof QAScores, string> = {
  functional: '功能',
  data_correctness: '数据',
  ux: 'UX',
  visual: '视觉',
}

function avg(nums: number[]) {
  if (!nums.length) return 0
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
}

export default function BuildReport({ projectId, features }: BuildReportProps) {
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({})
  const [collapsed, setCollapsed] = useState(false)
  const [retryPassed, setRetryPassed] = useState<Record<string, boolean>>({})

  const withQA = features.filter((f) => f.qaReport)
  if (withQA.length === 0) return null

  const parsed = withQA.map((f) => {
    let qa: QAOutput | null = null
    let builder: BuilderOutput | null = null
    try { qa = JSON.parse(f.qaReport!) as QAOutput } catch {}
    try { builder = JSON.parse(f.buildReport!) as BuilderOutput } catch {}
    const passes = retryPassed[f.featureId] ?? f.passes
    return { ...f, qa, builder, passes }
  })

  // 构建失败功能列表（供 FailureSummary 使用）
  const failedFeatures = parsed
    .filter((f) => !f.passes && f.qa?.failureCategory)
    .map((f) => ({
      id: f.id,
      featureId: f.featureId,
      description: f.description,
      failureCategory: (f.qa?.failureCategory ?? 'unknown') as 'code_error' | 'env_issue' | 'qa_criteria' | 'empty_output' | 'unknown',
      failureSummary: f.qa?.failureSummary ?? f.qa?.reason ?? '',
    }))

  const passedCount = parsed.filter((f) => f.passes).length
  const dims = (['functional', 'data_correctness', 'ux', 'visual'] as (keyof QAScores)[])
  const dimAvgs = Object.fromEntries(
    dims.map((d) => [
      d,
      avg(parsed.map((f) => f.qa?.scores?.[d] ?? 0).filter((n) => n > 0)),
    ])
  ) as Record<keyof QAScores, number>

  function toggle(id: number) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      {/* 标题行 */}
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-semibold text-gray-900">构建报告</h2>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            passedCount === parsed.length ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
          }`}>
            {passedCount}/{parsed.length} 通过
          </span>
        </div>
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
        >
          {collapsed ? '展开 ▾' : '收起 ▴'}
        </button>
      </div>

      {!collapsed && (
        <>
          {/* 失败原因分析（仅在有失败功能时展示） */}
          {failedFeatures.length > 0 && (
            <FailureSummary features={failedFeatures} />
          )}

          {/* 均分汇总 */}
          <div className="px-6 py-3 border-b border-gray-50 flex flex-wrap gap-3">
            {dims.map((d) => (
              <div key={d} className="flex items-center gap-1.5">
                <span className="text-xs text-gray-400">{SCORE_LABELS[d]}</span>
                <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${scoreColor(dimAvgs[d])}`}>
                  {dimAvgs[d] > 0 ? dimAvgs[d] : '—'}
                </span>
              </div>
            ))}
          </div>

          {/* 功能列表 */}
          <ul className="divide-y divide-gray-50">
            {parsed.map(({ id, featureId, description, passes, qa, builder }) => {
              const isExpanded = expandedIds[id]
              return (
                <li key={id} className="px-6 py-4">
                  <div className="flex items-start gap-3">
                    {/* 通过/失败图标 */}
                    <span className={`shrink-0 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                      passes ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-500'
                    }`}>
                      {passes ? '✓' : '✗'}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-xs font-mono text-gray-400">{featureId}</span>
                        <span className="text-sm text-gray-800">{description}</span>
                      </div>

                      {/* QA 分数行 + 重试按钮 */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {qa?.scores && dims.map((d) => {
                          const s = qa.scores[d]
                          return (
                            <span key={d} className={`text-xs px-1.5 py-0.5 rounded font-medium ${scoreColor(s)}`}>
                              {SCORE_LABELS[d]} {s}
                            </span>
                          )
                        })}
                        {qa?.scores && (
                          <button
                            onClick={() => toggle(id)}
                            className="text-xs text-gray-400 hover:text-gray-600 underline ml-1"
                          >
                            {isExpanded ? '收起' : '详情'}
                          </button>
                        )}
                        {!passes && (
                          <RetryButton
                            projectId={projectId}
                            featureId={featureId}
                            onResult={(r) => {
                              if (r.passes) setRetryPassed((prev) => ({ ...prev, [featureId]: true }))
                            }}
                          />
                        )}
                      </div>

                      {/* 展开详情 */}
                      {isExpanded && (
                        <div className="mt-3 space-y-2">
                          {/* 失败原因 */}
                          {!passes && qa?.reason && (
                            <div className="px-3 py-2 bg-red-50 rounded-lg border border-red-100">
                              <p className="text-xs text-red-700">
                                <span className="font-medium">QA 评估：</span>{qa.reason}
                              </p>
                            </div>
                          )}

                          {/* 逐条验收结果 */}
                          {qa?.criteria_results && qa.criteria_results.length > 0 && (
                            <div className="space-y-1">
                              {qa.criteria_results.map((cr, i) => (
                                <div key={i} className="flex items-start gap-2 text-xs text-gray-600">
                                  <span className={`shrink-0 font-medium mt-0.5 ${
                                    cr.result === 'pass' ? 'text-green-600' : cr.result === 'partial' ? 'text-yellow-600' : 'text-red-500'
                                  }`}>
                                    {cr.result === 'pass' ? '✓' : cr.result === 'partial' ? '△' : '✗'}
                                  </span>
                                  <span className="text-gray-500">{cr.criterion}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Builder 方案摘要 */}
                          {builder?.plan && (
                            <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100">
                              <p className="text-xs text-gray-500">
                                <span className="font-medium text-gray-600">Builder 方案：</span>
                                {builder.plan}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
