'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import ElicitorFlow from './components/ElicitorFlow'

export default function NewProjectPage() {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleComplete(structuredRequirements: string, projectName: string, techStack: string) {
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: projectName, description: structuredRequirements, techStack }),
      })
      if (!res.ok) {
        const data = await res.json() as { error?: string }
        throw new Error(data.error ?? '创建失败，请重试')
      }
      const project = await res.json() as { id: number }
      router.push(`/projects/${project.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败，请重试')
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2 text-center">
          告诉我你想要什么工具
        </h1>
        <p className="text-sm text-gray-500 mb-6 text-center">
          通过几个简短问题，Agent 会帮你把想法变成完整需求
        </p>

        {error && (
          <p className="mb-4 text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2 text-center">
            {error}
          </p>
        )}

        <ElicitorFlow onComplete={handleComplete} />
      </div>

      {/* Full-screen overlay while creating project */}
      {submitting && (
        <div className="fixed inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="text-center">
            <svg className="animate-spin h-8 w-8 text-blue-600 mx-auto mb-3" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <p className="text-sm text-gray-600 font-medium">正在创建项目...</p>
          </div>
        </div>
      )}
    </div>
  )
}
