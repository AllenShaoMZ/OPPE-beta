'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function NewProjectPage() {
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleSubmit = async () => {
    const trimmed = description.trim()
    if (!trimmed) {
      setError('请描述你想要的工具')
      return
    }

    setLoading(true)
    setError('')

    // 使用描述前 20 个字符作为项目名称
    const name = trimmed.length > 20 ? trimmed.slice(0, 20) + '...' : trimmed

    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: trimmed }),
      })

      if (!res.ok) {
        const data = await res.json() as { error?: string }
        setError(data.error ?? '创建失败，请重试')
        return
      }

      const project = await res.json() as { id: number }
      router.push(`/projects/${project.id}`)
    } catch {
      setError('网络错误，请重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2 text-center">
          描述你想要的工具
        </h1>
        <p className="text-sm text-gray-500 mb-6 text-center">
          用自然语言告诉我们你需要什么，AI 将为你生成功能列表
        </p>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <label
            htmlFor="description"
            className="block text-sm font-medium text-gray-700 mb-2"
          >
            工具需求描述
          </label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              if (error) setError('')
            }}
            placeholder="描述你想要的工具，例如：帮我做一个管理读书笔记的工具"
            rows={6}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
          />
          {error && (
            <p className="mt-1.5 text-sm text-red-600">{error}</p>
          )}

          <div className="mt-4 flex justify-end">
            <button
              onClick={handleSubmit}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? '提交中...' : '开始构建'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
