'use client'

import { useState } from 'react'

interface RebuildAllButtonProps {
  projectId: number
}

export default function RebuildAllButton({ projectId }: RebuildAllButtonProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRebuild() {
    const confirmed = window.confirm('重新构建会重置所有功能的验证状态并重新执行完整构建流程。确定继续吗？')
    if (!confirmed) return

    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/rebuild`, { method: 'POST' })
      if (res.ok) {
        window.location.reload()
      } else {
        const data = await res.json().catch(() => ({ error: '服务器响应异常' }))
        const msg = (data as { error?: string }).error ?? '操作失败，请稍后重试'
        setError(msg)
      }
    } catch (err) {
      console.error('[RebuildAll]', err)
      setError('网络请求失败，请检查网络连接后重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        onClick={handleRebuild}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {loading ? (
          <>
            <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            处理中...
          </>
        ) : (
          <>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            重新构建全部
          </>
        )}
      </button>
      {error && (
        <span className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
          {error}
        </span>
      )}
    </div>
  )
}
