'use client'

import { useState } from 'react'

type FailureCategory = 'code_error' | 'env_issue' | 'qa_criteria' | 'empty_output' | 'unknown'

interface FailedFeature {
  id: number
  featureId: string
  description: string
  failureCategory: FailureCategory
  failureSummary: string
}

interface FailureSummaryProps {
  features: FailedFeature[]
}

const CATEGORY_CONFIG: Record<FailureCategory, { label: string; icon: string; color: string; bg: string; border: string }> = {
  code_error:    { label: '代码错误',   icon: '🔴', color: 'text-red-700',   bg: 'bg-red-50',   border: 'border-red-200' },
  env_issue:     { label: '环境问题',   icon: '🟡', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200' },
  qa_criteria:   { label: 'QA 不达标',  icon: '🟠', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
  empty_output:  { label: '空输出',     icon: '⚪', color: 'text-gray-600',   bg: 'bg-gray-50',   border: 'border-gray-200' },
  unknown:       { label: '其他',       icon: '⬜', color: 'text-slate-600',  bg: 'bg-slate-50',  border: 'border-slate-200' },
}

export default function FailureSummary({ features }: FailureSummaryProps) {
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({})

  if (features.length === 0) return null

  // 按 failureCategory 分组
  const groups = new Map<FailureCategory, FailedFeature[]>()
  for (const f of features) {
    const cat = f.failureCategory ?? 'unknown'
    if (!groups.has(cat)) groups.set(cat, [])
    groups.get(cat)!.push(f)
  }

  const totalFailed = features.length

  function toggle(cat: string) {
    setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }))
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      <div className="px-6 py-4 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <svg className="w-5 h-5 text-red-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h2 className="text-base font-semibold text-gray-900">失败原因分析</h2>
          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">
            {totalFailed} 个失败
          </span>
        </div>
        <p className="text-xs text-gray-400 mt-1">
          QA 验证未通过的功能已按失败原因自动分类，点击分组展开查看详情
        </p>
      </div>

      <div className="divide-y divide-gray-100">
        {Array.from(groups.entries()).map(([cat, items]) => {
          const cfg = CATEGORY_CONFIG[cat] ?? CATEGORY_CONFIG.unknown
          const isExpanded = expandedCategories[cat] ?? false
          return (
            <div key={cat} className={cfg.bg}>
              {/* 分组标题行 */}
              <button
                onClick={() => toggle(cat)}
                className={`w-full px-6 py-3 flex items-center gap-3 hover:opacity-80 transition-opacity text-left ${cfg.border} border-b`}
              >
                <span className="text-lg shrink-0">{cfg.icon}</span>
                <span className={`text-sm font-semibold ${cfg.color} flex-1`}>
                  {cfg.label}
                </span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color} border ${cfg.border}`}>
                  {items.length} 个
                </span>
                <svg
                  className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                  fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* 展开的功能列表 */}
              {isExpanded && (
                <div className="px-6 pb-3 space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white rounded-lg border border-gray-100 px-4 py-3 shadow-sm"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-mono text-gray-400">{item.featureId}</span>
                        <span className="text-sm text-gray-800 font-medium">{item.description}</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1 leading-relaxed line-clamp-2">
                        {item.failureSummary || '(无摘要)'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
