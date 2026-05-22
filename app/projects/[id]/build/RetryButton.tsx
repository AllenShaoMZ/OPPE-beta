'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface RetryButtonProps {
  projectId: number
  featureDbId: number
}

// 重试构建按钮（Feature 019）
export default function RetryButton({ projectId, featureDbId }: RetryButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRetry() {
    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`/api/projects/${projectId}/features/${featureDbId}/retry`, {
        method: 'POST',
      })

      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        throw new Error(data.error ?? '重试失败，请稍后重试')
      }

      // 重试成功后刷新页面以更新功能状态
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '重试失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      {error && (
        <span className="text-xs text-red-600">{error}</span>
      )}
      <button
        onClick={handleRetry}
        disabled={loading}
        className="shrink-0 text-xs px-2 py-1 bg-orange-100 text-orange-700 border border-orange-200 rounded-lg hover:bg-orange-200 disabled:opacity-60 transition-colors"
      >
        {loading ? '重试中...' : '重试'}
      </button>
    </div>
  )
}
