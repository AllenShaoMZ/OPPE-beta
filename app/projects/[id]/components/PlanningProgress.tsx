'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

interface PlanningProgressProps {
  projectId: number
  onRetry: () => void
}

export default function PlanningProgress({ projectId, onRetry }: PlanningProgressProps) {
  const router = useRouter()
  const [elapsed, setElapsed] = useState(0)
  const [stuck, setStuck] = useState(false)      // > 2 分钟
  const [reallyStuck, setReallyStuck] = useState(false)  // > 5 分钟
  const [resetLoading, setResetLoading] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // 每秒递增计时器
  useEffect(() => {
    intervalRef.current = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1
        if (next > 120 && !stuck) setStuck(true)
        if (next > 300 && !reallyStuck) setReallyStuck(true)
        return next
      })
    }, 1000)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [stuck, reallyStuck])

  // 每 10 秒轮询一次项目状态，检测 planning 是否已结束
  useEffect(() => {
    const poll = setInterval(async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`)
        if (res.ok) {
          const data = await res.json() as { status?: string }
          // 如果状态不再是 planning，刷新页面
          if (data.status && data.status !== 'planning') {
            router.refresh()
          }
        }
      } catch {
        // 网络错误忽略，继续轮询
      }
    }, 10_000)

    return () => clearInterval(poll)
  }, [projectId, router])

  async function handleResetToPending() {
    setResetLoading(true)
    try {
      await fetch(`/api/projects/${projectId}/reset-planning`, { method: 'POST' })
    } catch {
      // ignore
    }
    router.refresh()
  }

  const minutes = Math.floor(elapsed / 60)
  const seconds = elapsed % 60
  const timeDisplay = minutes > 0 ? `${minutes} 分 ${seconds} 秒` : `${seconds} 秒`

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
      {/* 旋转图标 */}
      <div className="flex justify-center mb-4">
        <svg
          className="animate-spin h-8 w-8 text-blue-600"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>

      <p className="text-sm text-gray-600 font-medium">
        Planner 正在生成功能列表...
      </p>
      <p className="text-xs text-gray-400 mt-1">
        已等待 {timeDisplay}（通常需要 10–60 秒）
      </p>

      {/* 超过 2 分钟：提示可能卡住 */}
      {stuck && !reallyStuck && (
        <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-left">
          <p className="text-xs text-amber-700 font-medium mb-1">⏳ 比预期更久</p>
          <p className="text-xs text-amber-600">
            Planner 可能正在处理较长的响应。LLM 生成 10-20 条功能的 JSON 输出可能需要 1-3 分钟。
            页面会自动检测完成状态，请继续等待或点击下方按钮重试。
          </p>
          <button
            onClick={onRetry}
            className="mt-2 text-xs text-amber-700 underline hover:text-amber-900"
          >
            取消本次规划并重试 →
          </button>
        </div>
      )}

      {/* 超过 5 分钟：几乎确定卡住了 */}
      {reallyStuck && (
        <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-left">
          <p className="text-xs text-red-700 font-medium mb-1">🚨 规划超时</p>
          <p className="text-xs text-red-600 mb-2">
            已等待超过 5 分钟仍未完成。可能原因：
            <br />• LLM API 响应超时（模型繁忙或网络问题）
            <br />• JSON 解析失败导致回滚（检查浏览器控制台错误）
          </p>
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={onRetry}
              className="px-3 py-1.5 bg-red-600 text-white text-xs font-medium rounded-lg hover:bg-red-700 transition-colors"
            >
              重试规划
            </button>
            <button
              onClick={handleResetToPending}
              disabled={resetLoading}
              className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 text-xs font-medium rounded-lg hover:bg-gray-50 disabled:opacity-60 transition-colors"
            >
              {resetLoading ? '重置中...' : '放弃并回到初始状态'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
