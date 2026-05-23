'use client'

import { useEffect, useRef, useState } from 'react'
import type { SSEMessage } from '@/types'

interface BuildProgressProps {
  projectId: number
  totalFeatures: number
}

// 每条 feature 的 QA 状态类型
type QAStatus = 'pending' | 'qa_checking' | 'passed' | 'failed'

// 实时 SSE 进度组件（含 Builder 构建进度 + QA 验证状态）
export default function BuildProgress({ projectId, totalFeatures }: BuildProgressProps) {
  const [messages, setMessages] = useState<string[]>([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(true)
  const [qaStatusMap, setQAStatusMap] = useState<Map<string, QAStatus>>(new Map())
  const [currentQADesc, setCurrentQADesc] = useState<string | null>(null)
  const [errorMessages, setErrorMessages] = useState<Record<string, string>>({})
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  // Feature 040：客户端计时
  const [elapsedSec, setElapsedSec] = useState<number | null>(null)
  const startTimeRef = useRef<number>(0)

  useEffect(() => {
    // 建立 SSE 连接
    const es = new EventSource(`/api/projects/${projectId}/stream`)
    startTimeRef.current = Date.now()

    es.onmessage = (event: MessageEvent) => {
      // 收到第一条消息，连接已建立
      setConnecting(false)
      try {
        const data = JSON.parse(event.data as string) as SSEMessage

        if (data.type === 'progress') {
          // 普通构建进度消息：追加到消息列表
          setMessages((prev) => [...prev, data.message])
        } else if (data.type === 'qa_start') {
          // QA 开始验证：将该 feature 标记为 qa_checking，并显示当前验证功能
          setQAStatusMap((prev) => {
            const next = new Map(prev)
            next.set(data.feature_id, 'qa_checking')
            return next
          })
          setCurrentQADesc(data.description)
        } else if (data.type === 'qa_result') {
          // QA 验证完成：根据 passes 更新状态
          const newStatus: QAStatus = data.passes ? 'passed' : 'failed'
          setQAStatusMap((prev) => {
            const next = new Map(prev)
            next.set(data.feature_id, newStatus)
            return next
          })
          // 清除「正在验证」提示（等待下一条 qa_start 或结束）
          setCurrentQADesc(null)
          // Feature 023：存储失败原因
          if (!data.passes && data.errorMessage) {
            setErrorMessages((prev) => ({ ...prev, [data.feature_id]: data.errorMessage as string }))
          }
        } else if (data.type === 'done') {
          setElapsedSec(Math.round((Date.now() - startTimeRef.current) / 1000))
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

  // 计算已完成 QA 验证的功能数（passed 或 failed 均算验证完成）
  const completedCount = Array.from(qaStatusMap.values()).filter(
    (s) => s === 'passed' || s === 'failed'
  ).length
  const total = totalFeatures
  const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0
  const displayPercent = done ? 100 : percent

  // Feature 023：展开/收起单个 feature 的错误详情
  function toggleExpand(featureId: string) {
    setExpandedIds((prev) => ({ ...prev, [featureId]: !prev[featureId] }))
  }

  // Feature 040 completion summary
  const passedCount = Array.from(qaStatusMap.values()).filter((s) => s === 'passed').length
  const failedCount = Array.from(qaStatusMap.values()).filter((s) => s === 'failed').length

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      <div className="px-6 py-4 border-b border-gray-100">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-base font-semibold text-gray-900">构建进度</h2>
          <span className="text-sm font-medium text-gray-600">{displayPercent}%</span>
        </div>
        {/* 进度条 */}
        <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
          <div
            className="h-2 rounded-full transition-all duration-500"
            style={{
              width: `${displayPercent}%`,
              backgroundColor: done ? '#16a34a' : '#2563eb',
            }}
          />
        </div>
        {total > 0 && (
          <p className="text-xs text-gray-400 mt-1">
            {done ? total : completedCount} / {total} 个功能已验证
          </p>
        )}
      </div>

      {/* 「QA 正在验证」提示条（当有 qa_start 但 qa_result 还未到时显示） */}
      {currentQADesc && (
        <div className="px-6 py-3 flex items-center gap-2 bg-yellow-50 border-b border-yellow-100">
          <span className="shrink-0 w-4 h-4 rounded-full bg-yellow-200 flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-yellow-500" />
          </span>
          <span className="text-sm text-yellow-800 font-medium">
            QA 正在验证：{currentQADesc}
          </span>
        </div>
      )}

      {/* 进度消息列表（含每条 feature 的 QA 状态标签） */}
      <ul className="divide-y divide-gray-50 max-h-96 overflow-y-auto">
        {messages.map((msg, index) => {
          // 从进度消息中提取 featureId（消息格式：「正在实现：[description]」）
          // 通过 index 匹配对应 qa 状态不可靠，改为按消息列表顺序显示 QA 标签
          // 取当前消息对应的 QA 状态（qaStatusMap 的第 index 个 key）
          const qaEntries = Array.from(qaStatusMap.entries())
          const qaEntry = qaEntries[index]
          const qaStatus: QAStatus | undefined = qaEntry ? qaEntry[1] : undefined

          return (
            <li key={index} className="px-6 py-3 text-sm text-gray-700">
              <div className="flex items-start gap-2">
                <span className="shrink-0 mt-0.5 w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                </span>
                <span className="flex-1">{msg}</span>
                {/* QA 状态标签 */}
                {qaStatus === 'qa_checking' && (
                  <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-yellow-100 text-yellow-700">
                    验证中...
                  </span>
                )}
                {qaStatus === 'passed' && (
                  <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
                    已验证 ✓
                  </span>
                )}
                {qaStatus === 'failed' && (
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">
                      验证失败 ✗
                    </span>
                    <button
                      onClick={() => qaEntry && toggleExpand(qaEntry[0])}
                      className="text-xs text-red-500 hover:text-red-700 underline"
                    >
                      {qaEntry && expandedIds[qaEntry[0]] ? '收起' : '详情'}
                    </button>
                  </div>
                )}
              </div>
              {/* Feature 023：展开后显示具体错误信息 */}
              {qaStatus === 'failed' && qaEntry && expandedIds[qaEntry[0]] && (
                <div className="mt-2 ml-6 px-3 py-2 bg-red-50 rounded-lg text-xs text-red-700 border border-red-100">
                  <span className="font-medium">错误详情：</span>
                  {errorMessages[qaEntry[0]] ?? '构建过程中发生错误，请检查服务端日志以获取更多信息'}
                </div>
              )}
            </li>
          )
        })}
        {messages.length === 0 && !done && !error && (
          <li className="px-6 py-4 text-sm text-gray-400 text-center">
            {connecting ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="animate-spin w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                正在连接...
              </span>
            ) : (
              '等待进度推送...'
            )}
          </li>
        )}
      </ul>

      {/* 错误状态（Feature 023：展示具体失败原因） */}
      {error && (
        <div className="px-6 py-4 bg-red-50 border-t border-red-200">
          <div className="flex items-start gap-2">
            <svg
              className="w-5 h-5 text-red-500 shrink-0 mt-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-red-700">系统异常</p>
              <p className="text-sm text-red-600 mt-0.5">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* 完成状态（Feature 030：展示总结数据） */}
      {done && (
        <div className="px-6 py-4 bg-green-50 border-t border-green-100">
          <div className="flex items-center gap-2 mb-1">
            <svg
              className="w-5 h-5 text-green-600 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span className="text-base font-semibold text-green-700">构建完成！🎉</span>
          </div>
          <p className="text-sm text-green-600 ml-7 mb-3">
            共构建 {total} 个功能，{failedCount > 0 ? `${passedCount} 个通过验证，${failedCount} 个失败` : '全部验证通过'}
            {elapsedSec !== null && <span className="ml-2 text-green-500">· 构建耗时 {elapsedSec} 秒</span>}
          </p>
          <a
            href={`/tools/${projectId}`}
            className="ml-7 inline-flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors"
          >
            访问工具
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        </div>
      )}
    </div>
  )
}
