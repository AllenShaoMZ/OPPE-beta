'use client'

import { useEffect, useState } from 'react'

interface AnalyticsData {
  totalRecords: number
  recordsToday: number
  recordsThisWeek: number
  dailyCounts: { date: string; count: number }[]
  lastRecordAt: string | null
  avgPerDay: number
}

/** 将 ISO 时间字符串转换为相对时间表述 */
function relativeTime(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffMs = now - then
  const diffMin = Math.floor(diffMs / 60000)
  const diffHour = Math.floor(diffMs / 3600000)
  const diffDay = Math.floor(diffMs / 86400000)

  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin} 分钟前`
  if (diffHour < 24) return `${diffHour} 小时前`
  if (diffDay < 30) return `${diffDay} 天前`
  if (diffDay < 365) return `${Math.floor(diffDay / 30)} 个月前`
  return `${Math.floor(diffDay / 365)} 年前`
}

/** 单个统计卡片 */
function StatCard({
  icon,
  label,
  value,
}: {
  icon: string
  label: string
  value: string
}) {
  return (
    <div className="bg-gray-50 rounded-lg px-4 py-3 text-center">
      <div className="text-lg mb-1">{icon}</div>
      <div className="text-xl font-bold text-gray-900">{value}</div>
      <div className="text-xs text-gray-500 mt-0.5">{label}</div>
    </div>
  )
}

/** 骨架屏 */
function Skeleton() {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6 animate-pulse">
      <div className="h-4 w-24 bg-gray-200 rounded mb-4" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="bg-gray-100 rounded-lg h-20" />
        ))}
      </div>
      <div className="h-3 w-24 bg-gray-200 rounded mb-3" />
      <div className="flex items-end gap-1.5 h-32">
        {[...Array(7)].map((_, i) => (
          <div
            key={i}
            className="flex-1 bg-gray-200 rounded-t"
            style={{ height: `${20 + Math.random() * 60}%` }}
          />
        ))}
      </div>
    </div>
  )
}

interface AnalyticsPanelProps {
  projectId: number
}

export default function AnalyticsPanel({ projectId }: AnalyticsPanelProps) {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function fetchData() {
      try {
        const res = await fetch(`/api/projects/${projectId}/analytics`)
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            error?: string
          }
          throw new Error(body.error || '加载失败')
        }
        const json = (await res.json()) as AnalyticsData
        if (!cancelled) setData(json)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : '加载失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void fetchData()
    return () => {
      cancelled = true
    }
  }, [projectId])

  if (loading) return <Skeleton />

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6 text-center">
        <span className="text-sm text-gray-400">⚠️ 统计数据加载失败：{error}</span>
      </div>
    )
  }

  if (!data) return null

  const maxCount = Math.max(...data.dailyCounts.map((d) => d.count), 1)

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
      <h2 className="text-sm font-semibold text-gray-900 mb-4">📊 使用统计</h2>

      {/* 统计卡片 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        <StatCard
          icon="📊"
          label="总记录数"
          value={data.totalRecords.toLocaleString('zh-CN')}
        />
        <StatCard icon="📅" label="今日" value={String(data.recordsToday)} />
        <StatCard icon="📆" label="本周" value={String(data.recordsThisWeek)} />
        <StatCard
          icon="⏱️"
          label="最后使用"
          value={data.lastRecordAt ? relativeTime(data.lastRecordAt) : '暂无'}
        />
        <StatCard icon="📈" label="日均" value={String(data.avgPerDay)} />
      </div>

      {/* 7 天趋势图 */}
      <div>
        <h3 className="text-xs font-medium text-gray-500 mb-3">
          最近 7 天趋势
        </h3>
        {data.totalRecords === 0 ? (
          <div className="text-center py-8 text-sm text-gray-400">
            暂无数据
          </div>
        ) : (
          <div className="flex items-end gap-1.5 h-32">
            {data.dailyCounts.map((day) => (
              <div
                key={day.date}
                className="flex-1 flex flex-col items-center gap-1 group min-w-0"
              >
                {/* hover 数值提示 */}
                <span className="text-xs font-medium text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity select-none">
                  {day.count}
                </span>
                {/* 柱子 */}
                <div
                  className="w-full rounded-t bg-gradient-to-t from-blue-500 to-blue-400 hover:from-blue-600 hover:to-blue-500 transition-colors cursor-default"
                  style={{
                    height: `${Math.max((day.count / maxCount) * 100, day.count > 0 ? 4 : 0)}%`,
                  }}
                  title={`${day.date}: ${day.count} 条记录`}
                />
                {/* 日期标签 */}
                <span className="text-[10px] text-gray-400 mt-1 select-none whitespace-nowrap">
                  {day.date.slice(5)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
