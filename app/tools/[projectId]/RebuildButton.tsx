'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface RebuildButtonProps {
  projectId: number
}

export default function RebuildButton({ projectId }: RebuildButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function handleRebuild() {
    const confirmed = window.confirm(
      '重新构建会重置所有功能的验证状态，并重新执行完整构建流程。\n确定要继续吗？'
    )
    if (!confirmed) return

    setLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/rebuild`, { method: 'POST' })
      if (res.ok) {
        router.push(`/projects/${projectId}/build`)
      } else {
        const data = (await res.json()) as { error?: string }
        alert(data.error ?? '操作失败，请稍后重试')
      }
    } catch {
      alert('操作失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      onClick={handleRebuild}
      disabled={loading}
      className="px-3 py-1.5 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
    >
      {loading ? '处理中...' : '重新构建'}
    </button>
  )
}
