'use client'

import { useEffect, useState } from 'react'
import type { SSEMessage } from '@/types'

interface BuildProgressProps {
  projectId: number
}

// 实时 SSE 进度组件
export default function BuildProgress({ projectId }: BuildProgressProps) {
  const [messages, setMessages] = useState<string[]>([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // 建立 SSE 连接
    const es = new EventSource(`/api/projects/${projectId}/stream`)

    es.onmessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data as string) as SSEMessage

        if (data.type === 'progress') {
          setMessages((prev) => [...prev, data.message])
        } else if (data.type === 'done') {
          setDone(true)
          es.close()
        } else if (data.type === 'error') {
          setError(data.message)
          es.close()
        }
      } catch {
        // 忽略无法解析的消息
      }
    }

    es.onerror = () => {
      // SSE 连接关闭（done 后 server 关闭连接，浏览器会触发 onerror，此处忽略）
      es.close()
    }

    return () => {
      es.close()
    }
  }, [projectId])

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      <div className="px-6 py-4 border-b border-gray-100">
        <h2 className="text-base font-semibold text-gray-900">构建进度</h2>
      </div>

      {/* 进度消息列表 */}
      <ul className="divide-y divide-gray-50 max-h-96 overflow-y-auto">
        {messages.map((msg, index) => (
          <li key={index} className="px-6 py-3 text-sm text-gray-700 flex items-start gap-2">
            <span className="shrink-0 mt-0.5 w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            </span>
            {msg}
          </li>
        ))}
        {messages.length === 0 && !done && !error && (
          <li className="px-6 py-4 text-sm text-gray-400 text-center">
            等待进度推送...
          </li>
        )}
      </ul>

      {/* 错误状态 */}
      {error && (
        <div className="px-6 py-4 text-sm text-red-600 bg-red-50 border-t border-red-100">
          构建出错：{error}
        </div>
      )}

      {/* 完成状态 */}
      {done && (
        <div className="px-6 py-4 text-sm font-semibold text-green-700 bg-green-50 border-t border-green-100 flex items-center gap-2">
          <svg
            className="w-4 h-4 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          构建完成！
        </div>
      )}
    </div>
  )
}
