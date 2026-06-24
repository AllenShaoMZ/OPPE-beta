'use client'

import { useEffect, useRef, useState } from 'react'
import type { SSEMessage, BuilderSelfAssessment } from '@/types'
import RetryButton from './RetryButton'

interface BuildProgressProps {
  projectId: number
  totalFeatures: number
  outputDirectory?: string | null
  techStack?: string
  /** 每次 file_write 事件触发时回调，用于联动刷新预览 iframe */
  onFileWrite?: (path: string) => void
}

type QAStatus = 'pending' | 'building' | 'qa_checking' | 'retrying' | 'passed' | 'failed'

interface QAScores {
  functional: number
  data_correctness: number
  ux: number
  visual: number
}

export default function BuildProgress({ projectId, totalFeatures, outputDirectory, techStack, onFileWrite }: BuildProgressProps) {
  const [messages, setMessages] = useState<string[]>([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(true)
  const reconnectRef = useRef(0)
  const MAX_RECONNECT = 5
  const [reconnecting, setReconnecting] = useState(false)
  const [retryId, setRetryId] = useState(0)
  const [qaStatusMap, setQAStatusMap] = useState<Map<string, QAStatus>>(new Map())
  const [currentQADesc, setCurrentQADesc] = useState<string | null>(null)
  const [currentBuilderDesc, setCurrentBuilderDesc] = useState<string | null>(null)
  const [currentRound, setCurrentRound] = useState<number>(1)
  const [errorMessages, setErrorMessages] = useState<Record<string, string>>({})
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [builderReports, setBuilderReports] = useState<Record<string, string>>({})
  const [builderAssessments, setBuilderAssessments] = useState<Record<string, BuilderSelfAssessment>>({})
  const [qaScores, setQaScores] = useState<Record<string, QAScores>>({})
  const [retryRoundMap, setRetryRoundMap] = useState<Record<string, number>>({})
  const [failureCategories, setFailureCategories] = useState<Record<string, string>>({})
  const [failureSummaries, setFailureSummaries] = useState<Record<string, string>>({})
  const [elapsedSec, setElapsedSec] = useState<number | null>(null)
  const [outputFiles, setOutputFiles] = useState<string[]>([])
  const [cleanupDone, setCleanupDone] = useState(false)
  const startTimeRef = useRef<number>(0)

  // 浏览器通知：从 localStorage 读取是否勾选「完成后通知我」
  const [notifyEnabled, setNotifyEnabled] = useState(() => {
    if (typeof window === 'undefined') return true
    try {
      const saved = localStorage.getItem('oppe-build-notify')
      return saved !== null ? saved === 'true' : true
    } catch { return true }
  })

  function sendBuildNotification(title: string, body: string) {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission === 'granted') {
      const n = new Notification(title, { body, icon: '/favicon.ico' })
      n.onclick = () => { window.focus(); n.close() }
    } else if (Notification.permission === 'default') {
      Notification.requestPermission().then((perm) => {
        if (perm === 'granted') {
          const n = new Notification(title, { body, icon: '/favicon.ico' })
          n.onclick = () => { window.focus(); n.close() }
        }
        // denied → 静默失败
      })
    }
    // 'denied' → 静默失败
  }

  useEffect(() => {
    const es = new EventSource(`/api/projects/${projectId}/stream`)
    startTimeRef.current = Date.now()

    es.onmessage = (event: MessageEvent) => {
      setConnecting(false)
      try {
        const data = JSON.parse(event.data as string) as SSEMessage

        if (data.type === 'wave_plan') {
          setMessages((prev) => [...prev, `__WAVE_PLAN__${data.totalWaves}__${Math.max(...data.waves)}`])
        } else if (data.type === 'wave_start') {
          setMessages((prev) => [...prev, `__WAVE_START__${data.waveIndex}__${data.count}__${data.totalWaves}`])
        } else if (data.type === 'wave_done') {
          setMessages((prev) => [...prev, `__WAVE_DONE__${data.waveIndex}__${data.passed}__${data.failed}`])
        } else if (data.type === 'progress') {
          setMessages((prev) => [...prev, data.message])
        } else if (data.type === 'builder_start') {
          setQAStatusMap((prev) => {
            const next = new Map(prev)
            next.set(data.feature_id, data.round === 1 ? 'building' : 'building')
            return next
          })
          setCurrentBuilderDesc(data.description)
          setCurrentRound(data.round)
          // 只在第一轮加入消息列表（后续轮次不重复添加行）
          if (data.round === 1) {
            setMessages((prev) => [...prev, `正在实现：${data.description}`])
          }
        } else if (data.type === 'builder_result') {
          setBuilderReports((prev) => ({ ...prev, [data.feature_id]: data.report }))
          setBuilderAssessments((prev) => ({ ...prev, [data.feature_id]: data.selfAssessment }))
          setCurrentBuilderDesc(null)
        } else if (data.type === 'qa_start') {
          setQAStatusMap((prev) => {
            const next = new Map(prev)
            next.set(data.feature_id, 'qa_checking')
            return next
          })
          setCurrentQADesc(data.description)
          setCurrentRound(data.round)
        } else if (data.type === 'qa_fail_retry') {
          setQAStatusMap((prev) => {
            const next = new Map(prev)
            next.set(data.feature_id, 'retrying')
            return next
          })
          setRetryRoundMap((prev) => ({ ...prev, [data.feature_id]: data.round }))
          setCurrentQADesc(null)
        } else if (data.type === 'qa_result') {
          const newStatus: QAStatus = data.passes ? 'passed' : 'failed'
          setQAStatusMap((prev) => {
            const next = new Map(prev)
            next.set(data.feature_id, newStatus)
            return next
          })
          setCurrentQADesc(null)
          if (!data.passes && data.errorMessage) {
            setErrorMessages((prev) => ({ ...prev, [data.feature_id]: data.errorMessage as string }))
          }
          if (data.scores) {
            setQaScores((prev) => ({ ...prev, [data.feature_id]: data.scores as QAScores }))
          }
          if (!data.passes && data.failureCategory) {
            setFailureCategories((prev) => ({ ...prev, [data.feature_id]: data.failureCategory as string }))
          }
          if (!data.passes && data.failureSummary) {
            setFailureSummaries((prev) => ({ ...prev, [data.feature_id]: data.failureSummary as string }))
          }
        } else if (data.type === 'done') {
          setElapsedSec(Math.round((Date.now() - startTimeRef.current) / 1000))
          setDone(true)
          es.close()
        } else if (data.type === 'file_write') {
          setOutputFiles((prev) => prev.includes(data.path) ? prev : [...prev, data.path])
          onFileWrite?.(data.path)
        } else if (data.type === 'file_cleanup') {
          setCleanupDone(true)
        } else if (data.type === 'error') {
          setError(data.message)
          es.close()
        } else if (data.type === 'cancelled') {
          setDone(true)
          setError(data.message)
          es.close()
        }
      } catch {
        // 忽略无法解析的消息
      }
    }

    es.onerror = () => {
      es.close()
      reconnectRef.current += 1
      if (reconnectRef.current <= MAX_RECONNECT) {
        setReconnecting(true)
        setTimeout(() => {
          setRetryId((prev) => prev + 1)
        }, 3000)
      } else {
        setError('连接失败，已重试 5 次。请刷新页面重试。')
        setConnecting(false)
        setReconnecting(false)
      }
    }
    return () => {
      reconnectRef.current = MAX_RECONNECT + 1
      es.close()
    }
  }, [projectId, retryId])

  // 构建完成时发送浏览器通知
  useEffect(() => {
    if (!done || !notifyEnabled) return
    const p = Array.from(qaStatusMap.values()).filter((s) => s === 'passed').length
    const f = Array.from(qaStatusMap.values()).filter((s) => s === 'failed').length
    sendBuildNotification('OPPE 构建完成 🎉', `${p} 个功能通过验证，${f} 个失败`)
  }, [done, notifyEnabled, qaStatusMap])

  // 构建出错时发送浏览器通知
  useEffect(() => {
    if (!error || !notifyEnabled) return
    sendBuildNotification('OPPE 构建失败 ❌', error.slice(0, 100))
  }, [error, notifyEnabled])

  const completedCount = Array.from(qaStatusMap.values()).filter(
    (s) => s === 'passed' || s === 'failed'
  ).length
  const total = totalFeatures
  const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0
  const displayPercent = done ? 100 : percent

  function toggleExpand(featureId: string) {
    setExpandedIds((prev) => ({ ...prev, [featureId]: !prev[featureId] }))
  }

  const passedCount = Array.from(qaStatusMap.values()).filter((s) => s === 'passed').length
  const failedCount = Array.from(qaStatusMap.values()).filter((s) => s === 'failed').length

  const qaEntries = Array.from(qaStatusMap.entries())

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      <div className="px-6 py-4 border-b border-gray-100">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold text-gray-900">构建进度</h2>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyEnabled}
                onChange={(e) => {
                  setNotifyEnabled(e.target.checked)
                  try { localStorage.setItem('oppe-build-notify', String(e.target.checked)) } catch { /* ignore */ }
                }}
                className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-gray-500">🔔 完成后通知我</span>
            </label>
          </div>
          <span className="text-sm font-medium text-gray-600">{displayPercent}%</span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
          <div
            className="h-2 rounded-full transition-all duration-500"
            style={{ width: `${displayPercent}%`, backgroundColor: done ? '#16a34a' : '#2563eb' }}
          />
        </div>
        {total > 0 && (
          <p className="text-xs text-gray-400 mt-1">
            {done ? total : completedCount} / {total} 个功能已验证
          </p>
        )}
      </div>

      {/* Dashboard 汇总面板 */}
      {(done || failedCount > 0 || passedCount > 0) && (
        <div className="px-6 py-3 border-b border-gray-100 bg-gray-50/50">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="text-xs font-semibold text-gray-500">构建状态</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              done
                ? failedCount > 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                : 'bg-blue-100 text-blue-700'
            }`}>
              {done ? (failedCount > 0 ? `${failedCount} 个失败` : '全部通过 ✓') : '进行中...'}
            </span>

            {passedCount > 0 && (
              <span className="text-xs text-green-600 font-medium">
                ✓ {passedCount} 通过
              </span>
            )}
            {failedCount > 0 && (
              <span className="text-xs text-red-600 font-medium">
                ✗ {failedCount} 失败
              </span>
            )}

            {/* 一键重试所有失败（并行） */}
            {done && failedCount > 0 && (
              <button
                onClick={async () => {
                  const failedEntries = qaEntries.filter(([, s]) => s === 'failed')
                  await Promise.all(
                    failedEntries.map(async ([fid]) => {
                      try {
                        const res = await fetch(`/api/projects/${projectId}/features/${fid}/retry`, { method: 'POST' })
                        const data = await res.json() as { passes: boolean; scores: QAScores; reason: string }
                        setQAStatusMap((prev) => {
                          const next = new Map(prev)
                          next.set(fid, data.passes ? 'passed' : 'failed')
                          return next
                        })
                        if (data.passes) {
                          setErrorMessages((prev) => { const n = { ...prev }; delete n[fid]; return n })
                        } else {
                          setErrorMessages((prev) => ({ ...prev, [fid]: data.reason }))
                        }
                        if (data.scores) setQaScores((prev) => ({ ...prev, [fid]: data.scores }))
                      } catch { /* skip */ }
                    })
                  )
                }}
                className="text-xs px-3 py-1 bg-orange-100 text-orange-700 border border-orange-200 rounded-lg hover:bg-orange-200 transition-colors font-medium"
              >
                重试全部失败 ({failedCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Builder 正在实现 横幅 */}
      {currentBuilderDesc && (
        <div className="px-6 py-3 flex items-center gap-2 bg-blue-50 border-b border-blue-100">
          <svg className="animate-spin w-4 h-4 shrink-0 text-blue-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm text-blue-800 font-medium">
            Builder 正在实现{currentRound > 1 ? `（第 ${currentRound} 轮）` : ''}：{currentBuilderDesc}
          </span>
        </div>
      )}

      {/* QA 正在验证 横幅 */}
      {currentQADesc && (
        <div className="px-6 py-3 flex items-center gap-2 bg-yellow-50 border-b border-yellow-100">
          <span className="shrink-0 w-4 h-4 rounded-full bg-yellow-200 flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-yellow-500" />
          </span>
          <span className="text-sm text-yellow-800 font-medium">
            QA 正在验证{currentRound > 1 ? `（第 ${currentRound} 轮）` : ''}：{currentQADesc}
          </span>
        </div>
      )}

      {/* 进度列表 */}
      <ul className="divide-y divide-gray-50 max-h-[32rem] overflow-y-auto">
        {messages.map((msg, index) => {
          // 波次分隔线（wave_plan / wave_start / wave_done）
          if (msg.startsWith('__WAVE_PLAN__')) {
            const [, total, maxP] = msg.split('__')
            return (
              <li key={index} className="px-6 py-2.5 bg-indigo-50 border-b border-indigo-100">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-indigo-600">📋</span>
                  <span className="text-xs text-indigo-700">
                    {total} 个波次 · 最大并行 {maxP} 个功能
                  </span>
                </div>
              </li>
            )
          }
          if (msg.startsWith('__WAVE_START__')) {
            const [, wi, count, total] = msg.split('__')
            return (
              <li key={index} className="px-6 py-2 bg-gradient-to-r from-blue-50 to-white border-b border-blue-100">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                  <span className="text-xs font-semibold text-blue-700">
                    第 {Number(wi) + 1}/{total} 波 · {count} 个功能并行构建
                  </span>
                </div>
              </li>
            )
          }
          if (msg.startsWith('__WAVE_DONE__')) {
            const [, wi, passed, failed] = msg.split('__')
            return (
              <li key={index} className="px-6 py-2 bg-green-50/50 border-b border-green-100">
                <div className="flex items-center gap-2">
                  <span className="text-xs">✅</span>
                  <span className="text-xs text-green-700">
                    第 {Number(wi) + 1} 波完成 · {passed} 通过 · {failed} 失败
                  </span>
                </div>
              </li>
            )
          }

          const qaEntry = qaEntries[index]
          const featureId = qaEntry?.[0]
          const qaStatus: QAStatus | undefined = qaEntry?.[1]
          const scores = featureId ? qaScores[featureId] : undefined
          const builderPlan = featureId ? builderReports[featureId] : undefined
          const isExpanded = featureId ? expandedIds[featureId] : false

          return (
            <li key={index} className="px-6 py-3 text-sm text-gray-700">
              <div className="flex items-start gap-2">
                <span className="shrink-0 mt-0.5 w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                </span>
                <span className="flex-1">{msg}</span>

                {/* 状态标签 */}
                {qaStatus === 'building' && (
                  <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">
                    实现中...
                  </span>
                )}
                {qaStatus === 'qa_checking' && (
                  <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-yellow-100 text-yellow-700">
                    验证中...
                  </span>
                )}
                {qaStatus === 'retrying' && featureId && (
                  <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-orange-100 text-orange-700">
                    第 {retryRoundMap[featureId] ?? 1} 轮失败，重试中...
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
                      onClick={() => featureId && toggleExpand(featureId)}
                      className="text-xs text-red-500 hover:text-red-700 underline"
                    >
                      {isExpanded ? '收起' : '详情'}
                    </button>
                  </div>
                )}
                {/* 通过时也可展开查看分数 */}
                {qaStatus === 'passed' && scores && (
                  <button
                    onClick={() => featureId && toggleExpand(featureId)}
                    className="shrink-0 text-xs text-gray-400 hover:text-gray-600 underline ml-1"
                  >
                    {isExpanded ? '收起' : '分数'}
                  </button>
                )}
              </div>

              {/* 展开详情 */}
              {isExpanded && featureId && (
                <div className="mt-2 ml-6 space-y-2">
                  {/* QA 四维评分 */}
                  {scores && (
                    <div className="flex flex-wrap gap-2">
                      {[
                        { key: 'functional', label: '功能' },
                        { key: 'data_correctness', label: '数据' },
                        { key: 'ux', label: 'UX' },
                        { key: 'visual', label: '视觉' },
                      ].map(({ key, label }) => {
                        const score = scores[key as keyof QAScores]
                        const color = score >= 7 ? 'bg-green-100 text-green-700' : score >= 5 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                        return (
                          <span key={key} className={`text-xs px-2 py-0.5 rounded-full font-medium ${color}`}>
                            {label} {score}/10
                          </span>
                        )
                      })}
                    </div>
                  )}
                  {/* 失败原因 */}
                  {qaStatus === 'failed' && errorMessages[featureId] && (
                    <div className="px-3 py-2 bg-red-50 rounded-lg text-xs text-red-700 border border-red-100">
                      <span className="font-medium">QA 评估：</span>
                      {errorMessages[featureId]}
                    </div>
                  )}
                  {/* 失败分类 */}
                  {qaStatus === 'failed' && failureCategories[featureId] && (
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      failureCategories[featureId] === 'code_error' ? 'bg-red-100 text-red-700' :
                      failureCategories[featureId] === 'env_issue' ? 'bg-yellow-100 text-yellow-700' :
                      failureCategories[featureId] === 'qa_criteria' ? 'bg-orange-100 text-orange-700' :
                      failureCategories[featureId] === 'empty_output' ? 'bg-gray-100 text-gray-600' :
                      'bg-slate-100 text-slate-600'
                    }`}>
                      {failureCategories[featureId] === 'code_error' ? '🔴 代码错误' :
                       failureCategories[featureId] === 'env_issue' ? '🟡 环境问题' :
                       failureCategories[featureId] === 'qa_criteria' ? '🟠 QA 不达标' :
                       failureCategories[featureId] === 'empty_output' ? '⚪ 空输出' :
                       '⬜ 其他'}
                    </span>
                  )}
                  {/* 失败时显示重试按钮（构建过程中也可使用） */}
                  {qaStatus === 'failed' && (
                    <div className="flex justify-end">
                      <RetryButton
                        projectId={projectId}
                        featureId={featureId}
                        onResult={(r) => {
                          setQAStatusMap((prev) => {
                            const next = new Map(prev)
                            next.set(featureId, r.passes ? 'passed' : 'failed')
                            return next
                          })
                          if (r.passes) {
                            setErrorMessages((prev) => {
                              const next = { ...prev }
                              delete next[featureId]
                              return next
                            })
                          } else {
                            setErrorMessages((prev) => ({ ...prev, [featureId]: r.reason }))
                          }
                          if (r.scores) {
                            setQaScores((prev) => ({ ...prev, [featureId]: r.scores }))
                          }
                        }}
                      />
                    </div>
                  )}

                  {/* Builder 方案摘要 */}
                  {builderPlan && (
                    <div className="px-3 py-2 bg-gray-50 rounded-lg text-xs text-gray-600 border border-gray-100">
                      <span className="font-medium text-gray-500">Builder 方案：</span>
                      {builderPlan}
                    </div>
                  )}
                </div>
              )}
            </li>
          )
        })}

        {/* 重连提示 */}
        {reconnecting && (
          <li className="px-6 py-3 bg-yellow-50 border-b border-yellow-100">
            <div className="flex items-center gap-2">
              <svg className="animate-spin w-4 h-4 text-yellow-500" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              <span className="text-sm text-yellow-700">
                连接中断，正在重连（第 {reconnectRef.current}/{MAX_RECONNECT} 次）...
              </span>
            </div>
          </li>
        )}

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
            ) : '等待进度推送...'}
          </li>
        )}
      </ul>

      {/* 错误状态 */}
      {error && (
        <div className="px-6 py-4 bg-red-50 border-t border-red-200">
          <div className="flex items-start gap-2">
            <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-red-700">系统异常</p>
              <p className="text-sm text-red-600 mt-0.5">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* 完成状态 */}
      {done && (
        <div className="px-6 py-4 bg-green-50 border-t border-green-100">
          <div className="flex items-center gap-2 mb-1">
            <svg className="w-5 h-5 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span className="text-base font-semibold text-green-700">构建完成！🎉</span>
          </div>
          <p className="text-sm text-green-600 ml-7 mb-3">
            共构建 {total} 个功能，{failedCount > 0 ? `${passedCount} 个通过验证，${failedCount} 个失败` : '全部验证通过'}
            {elapsedSec !== null && <span className="ml-2 text-green-500">· 构建耗时 {elapsedSec} 秒</span>}
          </p>

          {/* 输出目录信息 */}
          {outputDirectory && (
            <div className="ml-7 mb-3 p-3 bg-white rounded-lg border border-green-200">
              <div className="flex items-start gap-2">
                <svg className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                </svg>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-600 mb-1">输出目录</p>
                  <p className="text-xs font-mono text-gray-800 break-all">{outputDirectory}</p>
                  {outputFiles.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {outputFiles.map((f) => (
                        <span key={f} className="text-xs font-mono px-2 py-0.5 bg-gray-100 text-gray-600 rounded">
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                  {cleanupDone && (
                    <p className="mt-2 text-xs text-green-600 flex items-center gap-1">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      构建产物已清理，项目目录干净
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          <a
            href={`/tools/${projectId}`}
            className="ml-7 inline-flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors"
          >
            访问工具
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>

          {/* 使用手册（简化版） */}
          {techStack && outputDirectory && (
            <div className="ml-7 mt-4 p-3 bg-blue-50 rounded-lg border border-blue-100">
              <p className="text-xs font-semibold text-blue-700 mb-2">
                📖 本地使用方式
                {techStack === 'vanilla'
                  ? ' — 进入输出目录，双击 index.html 即可使用'
                  : ` — 进入输出目录，执行 npm install && npm run dev`}
              </p>
              {techStack !== 'vanilla' && (
                <div className="mt-1 px-2 py-1.5 bg-gray-900 rounded">
                  <code className="text-xs text-green-300 font-mono">
                    cd {outputDirectory} && npm install && npm run dev
                  </code>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
