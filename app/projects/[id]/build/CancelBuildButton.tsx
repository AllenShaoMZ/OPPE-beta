'use client'

import { useState } from 'react'
import { useToast } from '@/app/components/Toast'

interface CancelBuildButtonProps {
  projectId: number
}

export default function CancelBuildButton({ projectId }: CancelBuildButtonProps) {
  const [loading, setLoading] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const { showToast } = useToast()

  async function handleCancel() {
    if (!confirmed) {
      setConfirmed(true)
      return
    }

    setLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/cancel`, { method: 'POST' })
      const data = await res.json() as { success?: boolean; error?: string }

      if (!res.ok) {
        throw new Error(data.error ?? '取消失败')
      }

      // 刷新页面以反映取消状态
      window.location.reload()
    } catch (err) {
      showToast({ type: 'error', message: err instanceof Error ? err.message : '取消失败' })
      setLoading(false)
      setConfirmed(false)
    }
  }

  return (
    <button
      onClick={handleCancel}
      disabled={loading}
      className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors border ${
        confirmed
          ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
          : 'bg-white text-red-600 border-red-300 hover:bg-red-50'
      } disabled:opacity-60`}
    >
      {loading ? (
        <span className="flex items-center gap-1.5">
          <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          取消中...
        </span>
      ) : confirmed ? (
        '确认取消构建？'
      ) : (
        '取消构建'
      )}
    </button>
  )
}
