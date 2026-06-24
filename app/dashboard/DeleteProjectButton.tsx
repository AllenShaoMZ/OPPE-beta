'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/app/components/Toast'

interface DeleteProjectButtonProps {
  projectId: number
  projectName: string
}

// 删除项目按钮（Feature 020）
export default function DeleteProjectButton({ projectId, projectName }: DeleteProjectButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const { showToast } = useToast()

  async function handleDelete(e: React.MouseEvent) {
    // 阻止事件冒泡，防止触发 Link 跳转
    e.preventDefault()
    e.stopPropagation()

    // 弹出确认对话框
    const confirmed = window.confirm(
      `确定要删除项目「${projectName}」吗？\n此操作不可撤销，关联的功能列表和全部数据记录也会一并删除。`
    )

    if (!confirmed) return

    setLoading(true)

    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      })

      if (res.ok) {
        // 删除成功后刷新 Dashboard
        router.refresh()
      } else {
        const data = (await res.json()) as { error?: string }
        showToast({ type: 'error', message: data.error ?? '删除失败，请稍后重试' })
      }
    } catch {
      showToast({ type: 'error', message: '删除失败，请稍后重试' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      onClick={handleDelete}
      disabled={loading}
      title="删除项目"
      className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 disabled:opacity-60 transition-colors"
    >
      {loading ? (
        <svg
          className="w-4 h-4 animate-spin"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : (
        <svg
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
      )}
    </button>
  )
}
