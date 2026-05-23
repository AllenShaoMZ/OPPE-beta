'use client'

import { useState } from 'react'

interface RegenerateSchemaButtonProps {
  projectId: number
}

export default function RegenerateSchemaButton({ projectId }: RegenerateSchemaButtonProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRegenerate() {
    if (!confirm('重新生成 Schema 会覆盖当前表单结构，已有数据记录不受影响。确认继续？')) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/schema`, { method: 'POST' })
      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        throw new Error(data.error ?? '生成失败')
      }
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败')
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-600">{error}</span>}
      <button
        onClick={() => void handleRegenerate()}
        disabled={loading}
        className="text-xs px-3 py-1.5 border border-gray-200 bg-white text-gray-600 rounded-lg hover:bg-gray-50 disabled:opacity-60 transition-colors"
      >
        {loading ? (
          <span className="flex items-center gap-1.5">
            <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            生成中...
          </span>
        ) : '重新生成 Schema'}
      </button>
    </div>
  )
}
