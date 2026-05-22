'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Feature {
  id: number
  projectId: number
  featureId: string
  category: string
  priority: number
  description: string
  steps: string
  passes: boolean
  createdAt: Date
  updatedAt: Date
}

interface PlannerSectionProps {
  projectId: number
  status: string
  features: Feature[]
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

export default function PlannerSection({ projectId, status, features }: PlannerSectionProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleStartPlanning() {
    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`/api/projects/${projectId}/plan`, {
        method: 'POST',
      })

      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        throw new Error(data.error ?? '规划失败，请重试')
      }

      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '规划失败，请重试')
    } finally {
      setLoading(false)
    }
  }

  // Status: pending — show "开始规划" button
  if (status === 'pending') {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
        <p className="text-sm text-gray-500 mb-4">
          点击下方按钮，Planner Agent 将根据你的描述生成功能列表
        </p>
        {error && (
          <p className="text-sm text-red-600 mb-4 bg-red-50 rounded-lg px-4 py-2">
            {error}
          </p>
        )}
        <button
          onClick={handleStartPlanning}
          disabled={loading}
          className="px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
        >
          {loading ? '规划中...' : '开始规划'}
        </button>
      </div>
    )
  }

  // Status: planning — show loading animation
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

  // Status: planned — show feature list
  if (status === 'planned' && features.length > 0) {
    return (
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
                  </div>
                  <p className="text-sm text-gray-800 leading-relaxed">{feature.description}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  // Fallback: planned but no features (shouldn't normally happen)
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
      <p className="text-sm text-gray-500">
        Planner Agent 将为你生成功能列表，请稍候...
      </p>
    </div>
  )
}
