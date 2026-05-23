'use client'

import { useState } from 'react'

interface RetryResult {
  passes: boolean
  scores: { functional: number; data_correctness: number; ux: number; visual: number }
  reason: string
  plan: string
}

interface RetryButtonProps {
  projectId: number
  featureId: string
  onResult?: (result: RetryResult) => void
}

export default function RetryButton({ projectId, featureId, onResult }: RetryButtonProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RetryResult | null>(null)

  async function handleRetry() {
    setLoading(true)
    setError(null)
    setResult(null)

    try {
      const res = await fetch(`/api/projects/${projectId}/features/${featureId}/retry`, {
        method: 'POST',
      })
      const data = (await res.json()) as RetryResult & { error?: string }

      if (!res.ok) {
        throw new Error(data.error ?? '重试失败')
      }

      setResult(data)
      onResult?.(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : '重试失败')
    } finally {
      setLoading(false)
    }
  }

  if (result) {
    return (
      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
        result.passes ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
      }`}>
        {result.passes ? '重试通过 ✓' : '重试仍失败'}
      </span>
    )
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-600">{error}</span>}
      <button
        onClick={handleRetry}
        disabled={loading}
        className="text-xs px-2 py-1 bg-orange-100 text-orange-700 border border-orange-200 rounded-lg hover:bg-orange-200 disabled:opacity-60 transition-colors"
      >
        {loading ? (
          <span className="flex items-center gap-1">
            <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            重试中...
          </span>
        ) : '重试'}
      </button>
    </div>
  )
}
