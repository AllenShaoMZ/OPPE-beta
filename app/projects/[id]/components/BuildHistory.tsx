'use client'

import { useState } from 'react'

interface BuildLog {
  id: number
  featuresCount: number
  status: string
  notes: string
  createdAt: Date | string
}

interface BuildHistoryProps {
  buildLogs: BuildLog[]
}

// 构建历史折叠面板组件
export default function BuildHistory({ buildLogs }: BuildHistoryProps) {
  const [open, setOpen] = useState(false)
  // 每条 log 的展开状态
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set())

  function toggleLog(id: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const statusLabel: Record<string, string> = {
    building: '构建中',
    completed: '已完成',
    failed: '失败',
  }

  const statusColor: Record<string, string> = {
    building: 'bg-yellow-100 text-yellow-700',
    completed: 'bg-green-100 text-green-700',
    failed: 'bg-red-100 text-red-700',
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      {/* 折叠标头 */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-gray-50 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2">
          <svg
            className="w-4 h-4 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="text-base font-semibold text-gray-900">构建历史</span>
          {buildLogs.length > 0 && (
            <span className="text-sm font-normal text-gray-400">共 {buildLogs.length} 条</span>
          )}
        </div>
        <svg
          className={`w-4 h-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* 折叠内容 */}
      {open && (
        <div className="border-t border-gray-100">
          {buildLogs.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-gray-400">
              暂无构建记录
            </div>
          ) : (
            <ul className="divide-y divide-gray-50">
              {buildLogs.map((log) => (
                <li key={log.id} className="px-6 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {/* 状态标签 */}
                      <span
                        className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                          statusColor[log.status] ?? 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {statusLabel[log.status] ?? log.status}
                      </span>
                      {/* 时间 */}
                      <span className="text-sm text-gray-700">
                        {new Date(log.createdAt).toLocaleString('zh-CN')}
                      </span>
                      {/* 功能数量 */}
                      <span className="text-xs text-gray-400">
                        {log.featuresCount} 个功能
                      </span>
                    </div>
                    {/* 展开详情按钮 */}
                    {log.notes && (
                      <button
                        onClick={() => toggleLog(log.id)}
                        className="shrink-0 text-xs text-blue-600 hover:text-blue-700 transition-colors"
                      >
                        {expandedIds.has(log.id) ? '收起' : '查看详情'}
                      </button>
                    )}
                  </div>
                  {/* 展开的 notes 详情 */}
                  {expandedIds.has(log.id) && log.notes && (
                    <div className="mt-2 ml-1 pl-3 border-l-2 border-gray-200">
                      <p className="text-sm text-gray-600 leading-relaxed">{log.notes}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
