'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import type { ToolSchema, ToolField, StatConfig, ChartConfig } from '@/types'

// ── Types ──────────────────────────────────────────────────────────────────────

interface ToolRecord {
  id: number
  data: string
  createdAt: string
}

interface ToolAppProps {
  schema: ToolSchema
  projectId: number
}

type SortDir = 'asc' | 'desc'
interface SortState { key: string; dir: SortDir }

// ── Color palette ─────────────────────────────────────────────────────────────

const CHART_COLORS = [
  '#60a5fa', // blue-400
  '#4ade80', // green-400
  '#c084fc', // purple-400
  '#fb923c', // orange-400
  '#f87171', // red-400
  '#f472b6', // pink-400
  '#facc15', // yellow-400
  '#2dd4bf', // teal-400
  '#a78bfa', // violet-400
  '#38bdf8', // sky-400
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseRecord(record: ToolRecord): Record<string, string> {
  try { return JSON.parse(record.data) as Record<string, string> } catch { return {} }
}

function buildEmptyForm(fields: ToolField[]): Record<string, string> {
  const init: Record<string, string> = {}
  for (const f of fields) {
    if (f.type === 'select' && f.options?.[0]) {
      init[f.key] = f.options[0].value
    } else {
      init[f.key] = ''
    }
  }
  return init
}

function formatValue(field: ToolField, raw: string): string {
  if (!raw) return '—'
  if (field.type === 'datetime') {
    try { return new Date(raw).toLocaleString('zh-CN') } catch { return raw }
  }
  if (field.type === 'date') {
    try { return new Date(raw).toLocaleDateString('zh-CN') } catch { return raw }
  }
  if (field.type === 'select') {
    return field.options?.find((o) => o.value === raw)?.label ?? raw
  }
  if (field.type === 'number' && field.unit) {
    return `${raw} ${field.unit}`
  }
  return raw
}

// ── useRecords hook ───────────────────────────────────────────────────────────

function useRecords(projectId: number) {
  const [records, setRecords] = useState<ToolRecord[]>([])
  const [loading, setLoading] = useState(true)

  const fetchRecords = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/records`)
      if (res.ok) {
        const json = await res.json() as { records: ToolRecord[] }
        setRecords(json.records)
      }
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => { void fetchRecords() }, [fetchRecords])

  async function handleAdd(data: Record<string, string>) {
    const res = await fetch(`/api/projects/${projectId}/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    })
    if (res.ok) await fetchRecords()
  }

  async function handleEdit(recordId: number, data: Record<string, string>) {
    const res = await fetch(`/api/projects/${projectId}/records/${recordId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    })
    if (res.ok) await fetchRecords()
  }

  async function handleDelete(recordId: number) {
    const res = await fetch(`/api/projects/${projectId}/records/${recordId}`, { method: 'DELETE' })
    if (res.ok) setRecords((prev) => prev.filter((r) => r.id !== recordId))
  }

  async function handleBatchDelete(ids: number[]) {
    const res = await fetch(`/api/projects/${projectId}/records`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
    if (res.ok) setRecords((prev) => prev.filter((r) => !ids.includes(r.id)))
  }

  return { records, loading, fetchRecords, handleAdd, handleEdit, handleDelete, handleBatchDelete }
}

// ── Dialog component ──────────────────────────────────────────────────────────

function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
}) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      {/* Panel */}
      <div className="relative bg-white rounded-xl border border-gray-200 shadow-lg w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition text-lg leading-none"
          >
            ✕
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

// ── FieldInput ────────────────────────────────────────────────────────────────

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: ToolField
  value: string
  onChange: (v: string) => void
}) {
  const base =
    'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent transition'

  if (field.type === 'select') {
    return (
      <select className={base} value={value} onChange={(e) => onChange(e.target.value)} required={field.required}>
        {field.options?.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    )
  }

  if (field.type === 'textarea') {
    return (
      <textarea
        className={`${base} resize-none`}
        rows={3}
        value={value}
        placeholder={field.placeholder}
        required={field.required}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  const typeMap: Record<string, string> = {
    text: 'text', number: 'number', date: 'date', datetime: 'datetime-local',
  }

  return (
    <div className="flex items-center gap-2">
      <input
        className={base}
        type={typeMap[field.type] ?? 'text'}
        value={value}
        placeholder={field.placeholder}
        required={field.required}
        onChange={(e) => onChange(e.target.value)}
      />
      {field.type === 'number' && field.unit && (
        <span className="text-sm text-gray-500 shrink-0">{field.unit}</span>
      )}
    </div>
  )
}

// ── RecordForm (used inside Dialog) ───────────────────────────────────────────

function RecordForm({
  fields,
  initialData,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  fields: ToolField[]
  initialData?: Record<string, string>
  onSubmit: (data: Record<string, string>) => Promise<void>
  onCancel: () => void
  submitLabel: string
}) {
  const [form, setForm] = useState<Record<string, string>>(() =>
    initialData ?? buildEmptyForm(fields)
  )
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      await onSubmit(form)
      onCancel()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {f.label}
              {f.required && <span className="text-red-400 ml-0.5">*</span>}
            </label>
            <FieldInput
              field={f}
              value={form[f.key] ?? ''}
              onChange={(v) => setForm((prev) => ({ ...prev, [f.key]: v }))}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-gray-100">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition"
        >
          {submitting ? '提交中...' : submitLabel}
        </button>
      </div>
    </form>
  )
}

// ── StatBar component ─────────────────────────────────────────────────────────

function StatBar({ stats, records }: { stats: StatConfig[]; records: ToolRecord[] }) {
  const parsedRecords = records.map(parseRecord)

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mb-6">
      {stats.map((stat, i) => {
        let value: number
        if (stat.type === 'count') {
          value = records.length
        } else {
          value = parsedRecords.reduce((acc, row) => {
            const v = parseFloat(row[stat.fieldKey ?? ''] ?? '0')
            return acc + (isNaN(v) ? 0 : v)
          }, 0)
        }
        return (
          <div key={i} className="bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
            <p className="text-xs text-gray-500 mb-1">{stat.label}</p>
            <p className="text-2xl font-bold text-gray-900">
              {stat.type === 'sum' ? value.toLocaleString('zh-CN') : value}
            </p>
          </div>
        )
      })}
    </div>
  )
}

// ── SVG Charts ────────────────────────────────────────────────────────────────

/** 简单饼图 — 纯 SVG */
function PieChart({
  data,
  title,
}: {
  data: { label: string; value: number }[]
  title?: string
}) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  const cx = 120
  const cy = 120
  const r = 90
  let startAngle = -Math.PI / 2

  const slices = data.map((d, i) => {
    const pct = d.value / total
    const angle = pct * 2 * Math.PI
    const endAngle = startAngle + angle

    const x1 = cx + r * Math.cos(startAngle)
    const y1 = cy + r * Math.sin(startAngle)
    const x2 = cx + r * Math.cos(endAngle)
    const y2 = cy + r * Math.sin(endAngle)

    const largeArc = angle > Math.PI ? 1 : 0

    const dAttr = [
      `M ${cx} ${cy}`,
      `L ${x1} ${y1}`,
      `A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`,
      'Z',
    ].join(' ')

    startAngle = endAngle
    return { dAttr, color: CHART_COLORS[i % CHART_COLORS.length], label: d.label, pct }
  })

  if (total <= 0 || data.length === 0) {
    return (
      <div className="text-center py-6 text-sm text-gray-400">
        {title && <p className="font-medium text-gray-600 mb-1">{title}</p>}
        暂无数据
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center">
      {title && <p className="text-sm font-semibold text-gray-700 mb-3">{title}</p>}
      <svg viewBox="0 0 240 240" className="w-48 h-48">
        {slices.map((s, i) => (
          <path key={i} d={s.dAttr} fill={s.color} stroke="#fff" strokeWidth={2} />
        ))}
        {/* center text */}
        <text x={cx} y={cy - 6} textAnchor="middle" className="text-xl font-bold" fill="#1f2937">
          {total.toLocaleString('zh-CN')}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" className="text-xs" fill="#9ca3af">
          总计
        </text>
      </svg>
      {/* legend */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-3">
        {slices.map((s, i) => (
          <div key={i} className="flex items-center gap-1.5 text-xs text-gray-600">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
            {s.label} {(s.pct * 100).toFixed(0)}%
          </div>
        ))}
      </div>
    </div>
  )
}

/** 简单柱状图 — 纯 SVG */
function BarChart({
  data,
  title,
}: {
  data: { label: string; value: number }[]
  title?: string
}) {
  const maxVal = Math.max(...data.map((d) => d.value), 1)
  const padding = { top: 10, right: 10, bottom: 30, left: 10 }
  const svgW = 400
  const svgH = 200
  const chartW = svgW - padding.left - padding.right
  const chartH = svgH - padding.top - padding.bottom
  const barCount = data.length
  const barGap = 8
  const barW = Math.max(4, (chartW - barGap * (barCount - 1)) / barCount)

  if (data.length === 0) {
    return (
      <div className="text-center py-6 text-sm text-gray-400">
        {title && <p className="font-medium text-gray-600 mb-1">{title}</p>}
        暂无数据
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center">
      {title && <p className="text-sm font-semibold text-gray-700 mb-3">{title}</p>}
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full max-w-md h-48">
        {/* grid lines */}
        {[0.25, 0.5, 0.75, 1].map((pct) => {
          const y = padding.top + chartH * (1 - pct)
          return (
            <g key={pct}>
              <line x1={padding.left} y1={y} x2={svgW - padding.right} y2={y} stroke="#f3f4f6" strokeWidth={1} />
              <text x={padding.left - 4} y={y + 3} textAnchor="end" className="text-[8px]" fill="#9ca3af">
                {Math.round(maxVal * pct)}
              </text>
            </g>
          )
        })}
        {/* bars */}
        {data.map((d, i) => {
          const h = Math.max(2, (d.value / maxVal) * chartH)
          const x = padding.left + i * (barW + barGap)
          const y = padding.top + chartH - h
          const color = CHART_COLORS[i % CHART_COLORS.length]
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={h} rx={2} fill={color} opacity={0.85}>
                <title>{d.label}: {d.value}</title>
              </rect>
              <text
                x={x + barW / 2}
                y={svgH - 4}
                textAnchor="middle"
                className="text-[8px]"
                fill="#9ca3af"
              >
                {d.label.length > 4 ? d.label.slice(0, 4) : d.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ── Empty state ───────────────────────────────────────────────────────────────

function EmptyState({
  emoji = '📭',
  message,
  actionLabel,
  onAction,
  className = '',
}: {
  emoji?: string
  message?: string
  actionLabel?: string
  onAction?: () => void
  className?: string
}) {
  return (
    <div className={`border-2 border-dashed border-gray-300 rounded-xl p-8 text-center ${className}`}>
      <div className="text-4xl mb-3">{emoji}</div>
      <p className="text-sm text-gray-400 mb-4">{message ?? '还没有记录，点击上方按钮添加第一条吧'}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition inline-flex items-center gap-1.5"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

// ── Confirm dialog ────────────────────────────────────────────────────────────

function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  message,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  message: string
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-xl border border-gray-200 shadow-lg w-full max-w-sm mx-4 p-5">
        <p className="text-sm text-gray-700 mb-4">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition"
          >
            取消
          </button>
          <button
            onClick={() => { onConfirm(); onClose() }}
            className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition"
          >
            确认删除
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Table mode (default) ──────────────────────────────────────────────────────

function TableView({
  records,
  fields,
  primaryField,
  onDelete,
  onBatchDelete,
  onEdit,
  onAddRequest,
}: {
  records: ToolRecord[]
  fields: ToolField[]
  primaryField: string
  onDelete: (id: number) => Promise<void>
  onBatchDelete: (ids: number[]) => Promise<void>
  onEdit: (id: number, data: Record<string, string>) => Promise<void>
  onAddRequest: () => void
}) {
  const [sort, setSort] = useState<SortState | null>(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [batchDeleting, setBatchDeleting] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editForm, setEditForm] = useState<Record<string, string>>({})
  const [editSaving, setEditSaving] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)

  function toggleSort(key: string) {
    setSort((prev) =>
      prev?.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    )
  }

  const filtered = search.trim()
    ? records.filter((r) => {
        const lower = search.toLowerCase()
        const data = parseRecord(r)
        return Object.values(data).some((v) => String(v).toLowerCase().includes(lower))
      })
    : records

  const sorted = sort
    ? [...filtered].sort((a, b) => {
        let va = '', vb = ''
        try { va = (JSON.parse(a.data) as Record<string, string>)[sort.key] ?? '' } catch {}
        try { vb = (JSON.parse(b.data) as Record<string, string>)[sort.key] ?? '' } catch {}
        const fieldDef = fields.find((f) => f.key === sort.key)
        let cmp: number
        if (fieldDef?.type === 'number') {
          cmp = parseFloat(va || '0') - parseFloat(vb || '0')
        } else if (fieldDef?.type === 'date' || fieldDef?.type === 'datetime') {
          cmp = new Date(va || 0).getTime() - new Date(vb || 0).getTime()
        } else {
          cmp = va.localeCompare(vb, 'zh-CN')
        }
        return sort.dir === 'asc' ? cmp : -cmp
      })
    : filtered

  const allSelected = sorted.length > 0 && sorted.every((r) => selected.has(r.id))

  function toggleSelectAll() {
    if (allSelected) setSelected(new Set())
    else setSelected(new Set(sorted.map((r) => r.id)))
  }

  function toggleOne(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  async function handleBatchDelete() {
    const ids = Array.from(selected)
    if (!window.confirm(`确定要删除选中的 ${ids.length} 条记录吗？`)) return
    setBatchDeleting(true)
    try { await onBatchDelete(ids); setSelected(new Set()) }
    finally { setBatchDeleting(false) }
  }

  function handleExportCSV() {
    const headers = [...fields.map((f) => f.label), '创建时间']
    const rows = records.map((r) => {
      const data = parseRecord(r)
      return [
        ...fields.map((f) => {
          const v = data[f.key] ?? ''
          return `"${v.replace(/"/g, '""')}"`
        }),
        `"${new Date(r.createdAt).toLocaleString('zh-CN')}"`,
      ].join(',')
    })
    const csv = [headers.map((h) => `"${h}"`).join(','), ...rows].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'records.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  function SortIcon({ fieldKey }: { fieldKey: string }) {
    if (sort?.key !== fieldKey) return <span className="ml-1 text-gray-300 select-none">↕</span>
    return <span className="ml-1 text-blue-500 select-none">{sort.dir === 'asc' ? '↑' : '↓'}</span>
  }

  if (records.length === 0) return <EmptyState emoji="📋" message="暂无记录，点击右上角「新增记录」开始使用" />

  return (
    <>
      <ConfirmDialog
        open={deleteConfirmId !== null}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => { if (deleteConfirmId !== null) void onDelete(deleteConfirmId) }}
        message="确定要删除这条记录吗？此操作不可撤销。"
      />

      <div>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索记录..."
            className="flex-1 min-w-[180px] rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          {selected.size > 0 && (
            <button
              onClick={() => void handleBatchDelete()}
              disabled={batchDeleting}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60 transition"
            >
              {batchDeleting ? '删除中...' : `批量删除 (${selected.size})`}
            </button>
          )}
          <button
            onClick={handleExportCSV}
            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 hover:bg-gray-50 transition"
          >
            导出 CSV
          </button>
        </div>

        {sorted.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-6 py-6 text-center text-sm text-gray-400">
            没有匹配「{search}」的记录
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-3 py-3 w-8">
                      <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="rounded border-gray-300" />
                    </th>
                    {fields.map((f) => (
                      <th
                        key={f.key}
                        onClick={() => toggleSort(f.key)}
                        className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap cursor-pointer hover:text-gray-700 select-none"
                      >
                        {f.label}<SortIcon fieldKey={f.key} />
                      </th>
                    ))}
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">创建时间</th>
                    <th className="px-4 py-3 w-16" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {sorted.map((record) => {
                    const data = parseRecord(record)
                    if (editingId === record.id) {
                      return (
                        <tr key={record.id} className="bg-blue-50">
                          <td className="px-3 py-2" />
                          {fields.map((f) => (
                            <td key={f.key} className="px-2 py-2">
                              <FieldInput
                                field={f}
                                value={editForm[f.key] ?? ''}
                                onChange={(v) => setEditForm((prev) => ({ ...prev, [f.key]: v }))}
                              />
                            </td>
                          ))}
                          <td className="px-2 py-2 text-xs text-gray-400 whitespace-nowrap">
                            {new Date(record.createdAt).toLocaleDateString('zh-CN')}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => { void (async () => { setEditSaving(true); try { await onEdit(editingId, editForm); setEditingId(null) } finally { setEditSaving(false) } })() }}
                                disabled={editSaving}
                                className="text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 transition"
                              >
                                {editSaving ? '保存...' : '保存'}
                              </button>
                              <button onClick={() => setEditingId(null)} className="text-xs text-gray-500 hover:text-gray-700 transition">取消</button>
                            </div>
                          </td>
                        </tr>
                      )
                    }
                    return (
                      <tr key={record.id} className={`hover:bg-gray-50 transition ${selected.has(record.id) ? 'bg-blue-50' : ''}`}>
                        <td className="px-3 py-3">
                          <input type="checkbox" checked={selected.has(record.id)} onChange={() => toggleOne(record.id)} className="rounded border-gray-300" />
                        </td>
                        {fields.map((f) => (
                          <td key={f.key} className={`px-4 py-3 text-gray-700 ${f.key === primaryField ? 'font-medium' : ''}`}>
                            {formatValue(f, data[f.key] ?? '')}
                          </td>
                        ))}
                        <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                          {new Date(record.createdAt).toLocaleDateString('zh-CN')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => { setEditForm(data); setEditingId(record.id) }}
                              className="text-xs text-blue-400 hover:text-blue-600 transition"
                            >
                              编辑
                            </button>
                            <button
                              onClick={() => setDeleteConfirmId(record.id)}
                              className="text-xs text-red-400 hover:text-red-600 transition"
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

// ── Cards mode ────────────────────────────────────────────────────────────────

function CardsView({
  records,
  fields,
  primaryField,
  onDelete,
  onEdit,
  onAddRequest,
}: {
  records: ToolRecord[]
  fields: ToolField[]
  primaryField: string
  onDelete: (id: number) => Promise<void>
  onEdit: (id: number, data: Record<string, string>) => Promise<void>
  onAddRequest: () => void
}) {
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const editDataRef = useRef<Record<string, string> | null>(null)

  const isEmpty = records.length === 0

  return (
    <>
      <ConfirmDialog
        open={deleteConfirmId !== null}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => { if (deleteConfirmId !== null) void onDelete(deleteConfirmId) }}
        message="确定要删除这条记录吗？此操作不可撤销。"
      />
      <Dialog
        open={editDialogOpen}
        onClose={() => { setEditDialogOpen(false); setEditingId(null) }}
        title="编辑记录"
      >
        {editingId !== null && editDataRef.current && (
          <RecordForm
            fields={fields}
            initialData={editDataRef.current}
            onSubmit={async (data) => { await onEdit(editingId, data); setEditingId(null) }}
            onCancel={() => { setEditDialogOpen(false); setEditingId(null) }}
            submitLabel="保存修改"
          />
        )}
      </Dialog>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {isEmpty ? (
          <div
            className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/30 transition"
            onClick={onAddRequest}
          >
            <div className="text-4xl mb-3">➕</div>
            <p className="text-sm text-gray-400">点击下方按钮添加第一条记录</p>
          </div>
        ) : 
          records.map((record) => {
            const data = parseRecord(record)
            return (
            <div key={record.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 hover:shadow-md transition-shadow">
              {/* primary field as title */}
              <h4 className="text-base font-semibold text-gray-900 mb-2 line-clamp-2">
                {formatValue(fields.find((f) => f.key === primaryField)!, data[primaryField] ?? '')}
              </h4>
              {/* other fields */}
              <div className="space-y-1 mb-3">
                {fields.filter((f) => f.key !== primaryField).slice(0, 4).map((f) => (
                  <div key={f.key} className="flex items-baseline gap-1.5 text-xs">
                    <span className="text-gray-400 shrink-0">{f.label}:</span>
                    <span className="text-gray-600 truncate">{formatValue(f, data[f.key] ?? '')}</span>
                  </div>
                ))}
              </div>
              {/* time + actions */}
              <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                <span className="text-xs text-gray-400">
                  {new Date(record.createdAt).toLocaleDateString('zh-CN')}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { editDataRef.current = data; setEditingId(record.id); setEditDialogOpen(true) }}
                    className="text-xs text-blue-400 hover:text-blue-600 transition"
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => setDeleteConfirmId(record.id)}
                    className="text-xs text-red-400 hover:text-red-600 transition"
                  >
                    删除
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

// ── Kanban mode ───────────────────────────────────────────────────────────────

function KanbanView({
  records,
  fields,
  primaryField,
  onDelete,
  onEdit,
  onAddRequest,
}: {
  records: ToolRecord[]
  fields: ToolField[]
  primaryField: string
  onDelete: (id: number) => Promise<void>
  onEdit: (id: number, data: Record<string, string>) => Promise<void>
  onAddRequest: () => void
}) {
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const editDataRef = useRef<Record<string, string> | null>(null)

  // Find the status field to group by
  const statusField = fields.find(
    (f) => f.type === 'select' && ['status', 'state', '状态', '阶段'].includes(f.key.toLowerCase())
  )

  if (!statusField || !statusField.options) {
    // Fallback to cards mode
    return (
      <CardsView records={records} fields={fields} primaryField={primaryField} onDelete={onDelete} onEdit={onEdit} onAddRequest={onAddRequest} />
    )
  }

  const statusOptions = statusField.options.map((o) => o.value)
  // Group records by status
  const columns = new Map<string, ToolRecord[]>()
  for (const opt of statusOptions) columns.set(opt, [])
  columns.set('_other', [])

  for (const record of records) {
    const data = parseRecord(record)
    const status = data[statusField.key] ?? ''
    if (columns.has(status)) {
      columns.get(status)!.push(record)
    } else {
      columns.get('_other')!.push(record)
    }
  }

  const COLUMN_LABELS: Record<string, string> = {
    'todo': '📋 待办', '待办': '📋 待办', '待处理': '📋 待处理',
    'in-progress': '🔄 进行中', 'doing': '🔄 进行中', '进行中': '🔄 进行中', '处理中': '🔄 处理中',
    'done': '✅ 已完成', '已完成': '✅ 已完成', '完成': '✅ 完成',
    'closed': '📁 已关闭', '关闭': '📁 已关闭', 'cancelled': '❌ 已取消', '取消': '❌ 已取消',
  }

  return (
    <>
      <ConfirmDialog
        open={deleteConfirmId !== null}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => { if (deleteConfirmId !== null) void onDelete(deleteConfirmId) }}
        message="确定要删除这条记录吗？此操作不可撤销。"
      />
      <Dialog
        open={editDialogOpen}
        onClose={() => { setEditDialogOpen(false); setEditingId(null) }}
        title="编辑记录"
      >
        {editingId !== null && editDataRef.current && (
          <RecordForm
            fields={fields}
            initialData={editDataRef.current}
            onSubmit={async (data) => { await onEdit(editingId, data); setEditingId(null) }}
            onCancel={() => { setEditDialogOpen(false); setEditingId(null) }}
            submitLabel="保存修改"
          />
        )}
      </Dialog>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 overflow-x-auto">
        {Array.from(columns.entries())
          .filter(([key]) => key !== '_other' || (columns.get('_other')?.length ?? 0) > 0)
          .map(([colKey, colRecords]) => (
            <div key={colKey} className="bg-gray-50 rounded-xl border border-gray-200 p-3 min-w-[220px]">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-gray-700">
                  {COLUMN_LABELS[colKey] ?? `📌 ${statusField.options?.find((o) => o.value === colKey)?.label ?? colKey}`}
                </h4>
                <span className="text-xs text-gray-400 bg-white px-2 py-0.5 rounded-full">{colRecords.length}</span>
              </div>
              <div className="space-y-2">
                {colRecords.map((record: ToolRecord) => {
                  const data = parseRecord(record)
                  return (
                    <div key={record.id} className="bg-white rounded-lg border border-gray-200 shadow-sm p-3">
                      <p className="text-sm font-medium text-gray-800 mb-1">
                        {formatValue(fields.find((f) => f.key === primaryField)!, data[primaryField] ?? '')}
                      </p>
                      {fields
                        .filter((f) => f.key !== primaryField && f.key !== statusField.key)
                        .slice(0, 3)
                        .map((f) => (
                          <p key={f.key} className="text-xs text-gray-500">
                            {f.label}: {formatValue(f, data[f.key] ?? '')}
                          </p>
                        ))}
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100">
                        <span className="text-[10px] text-gray-400">
                          {new Date(record.createdAt).toLocaleDateString('zh-CN')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => { editDataRef.current = data; setEditingId(record.id); setEditDialogOpen(true) }}
                            className="text-[10px] text-blue-400 hover:text-blue-600 transition"
                          >
                            编辑
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(record.id)}
                            className="text-[10px] text-red-400 hover:text-red-600 transition"
                          >
                            删除
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
                {colRecords.length === 0 && (
                  <p className="text-xs text-gray-400 text-center py-4">暂无记录</p>
                )}
              </div>
            </div>
          ))}
      </div>
    </>
  )
}

// ── Dashboard mode ────────────────────────────────────────────────────────────

function DashboardView({
  records,
  fields,
  primaryField,
  stats,
  chartConfig,
  onDelete,
  onEdit,
  onAddRequest,
}: {
  records: ToolRecord[]
  fields: ToolField[]
  primaryField: string
  stats: StatConfig[]
  chartConfig: ChartConfig
  onDelete: (id: number) => Promise<void>
  onEdit: (id: number, data: Record<string, string>) => Promise<void>
  onAddRequest: () => void
}) {
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const editDataRef = useRef<Record<string, string> | null>(null)

  // Prepare chart data
  const chartData = (() => {
    const groups = new Map<string, number>()
    for (const record of records) {
      const data = parseRecord(record)
      const groupKey = data[chartConfig.groupByField] ?? '(未分类)'
      const val = parseFloat(data[chartConfig.valueField] ?? '0')
      groups.set(groupKey, (groups.get(groupKey) ?? 0) + (isNaN(val) ? 0 : val))
    }
    return Array.from(groups.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
  })()
 
  const isEmpty = records.length === 0

  return (
    <>
      <ConfirmDialog
        open={deleteConfirmId !== null}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => { if (deleteConfirmId !== null) void onDelete(deleteConfirmId) }}
        message="确定要删除这条记录吗？此操作不可撤销。"
      />
      <Dialog
        open={editDialogOpen}
        onClose={() => { setEditDialogOpen(false); setEditingId(null) }}
        title="编辑记录"
      >
        {editingId !== null && editDataRef.current && (
          <RecordForm
            fields={fields}
            initialData={editDataRef.current}
            onSubmit={async (data) => { await onEdit(editingId, data); setEditingId(null) }}
            onCancel={() => { setEditDialogOpen(false); setEditingId(null) }}
            submitLabel="保存修改"
          />
        )}
      </Dialog>

      {/* Stats */}
      <StatBar stats={stats} records={records} />

      {/* Chart + quick stats row */}
      {isEmpty ? (
        <EmptyState
          emoji="📊"
          message="还没有任何记录"
          actionLabel="📝 添加第一条记录"
          onAction={onAddRequest}
          className="mb-6"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm p-5 flex items-center justify-center">
            {chartConfig.type === 'pie' ? (
              <PieChart data={chartData} title={chartConfig.title} />
            ) : chartConfig.type === 'bar' ? (
              <BarChart data={chartData} title={chartConfig.title} />
            ) : (
              <div className="text-sm text-gray-400">不支持的图表类型</div>
            )}
          </div>
          {/* Quick summary list */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h4 className="text-sm font-semibold text-gray-700 mb-3">📋 {chartConfig.title ?? '分类汇总'}</h4>
            {chartData.length === 0 ? (
              <p className="text-xs text-gray-400">暂无数据</p>
            ) : (
              <div className="space-y-2">
                {chartData.slice(0, 8).map((d, i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                      <span className="text-gray-600 truncate">{d.label}</span>
                    </div>
                    <span className="text-gray-800 font-medium shrink-0 ml-2">{d.value.toLocaleString('zh-CN')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Record table */}
      {!isEmpty && (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                {fields.map((f) => (
                  <th key={f.key} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">
                    {f.label}
                  </th>
                ))}
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">创建时间</th>
                <th className="px-4 py-3 w-16" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {records.slice(0, 20).map((record) => {
                const data = parseRecord(record)
                return (
                  <tr key={record.id} className="hover:bg-gray-50 transition">
                    {fields.map((f) => (
                      <td key={f.key} className={`px-4 py-3 text-gray-700 ${f.key === primaryField ? 'font-medium' : ''}`}>
                        {formatValue(f, data[f.key] ?? '')}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                      {new Date(record.createdAt).toLocaleDateString('zh-CN')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => { editDataRef.current = data; setEditingId(record.id); setEditDialogOpen(true) }}
                          className="text-xs text-blue-400 hover:text-blue-600 transition"
                        >
                          编辑
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(record.id)}
                          className="text-xs text-red-400 hover:text-red-600 transition"
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {records.length > 20 && (
          <div className="px-4 py-2 text-xs text-gray-400 text-center border-t border-gray-100">
            显示前 20 条，共 {records.length} 条记录
          </div>
        )}
      </div>
      )}
    </>
  )
}

// ── Main ToolApp ──────────────────────────────────────────────────────────────

export default function ToolApp({ schema, projectId }: ToolAppProps) {
  const { records, loading, handleAdd, handleEdit, handleDelete, handleBatchDelete } = useRecords(projectId)
  const [addDialogOpen, setAddDialogOpen] = useState(false)

  const displayMode = schema.displayMode ?? 'table'
  const hasChartConfig = displayMode === 'dashboard' && schema.chartConfig
  const isKanbanEmpty = displayMode === 'kanban' && records.length === 0 && !loading

  return (
    <div>
      {/* 工具说明 */}
      <div className="mb-4">
        <p className="text-sm text-gray-500">{schema.description}</p>
      </div>

      {/* 新增记录按钮（所有模式通用） */}
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs text-gray-400">
          {loading ? '加载中...' : `共 ${records.length} 条记录`}
        </span>
        <button
          onClick={() => setAddDialogOpen(true)}
          className={`px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition flex items-center gap-1.5 ${isKanbanEmpty ? 'animate-pulse' : ''}`}
        >
          <span className="text-base">+</span> 新增记录
        </button>
      </div>

      {/* Add dialog */}
      <Dialog
        open={addDialogOpen}
        onClose={() => setAddDialogOpen(false)}
        title="新增记录"
      >
        <RecordForm
          fields={schema.fields}
          onSubmit={handleAdd}
          onCancel={() => setAddDialogOpen(false)}
          submitLabel="添加记录"
        />
      </Dialog>

      {/* Main content based on display mode */}
      {loading ? (
        <div className="text-center py-8 text-sm text-gray-400">加载中...</div>
      ) : (
        <>
          {displayMode === 'dashboard' && hasChartConfig ? (
            <DashboardView
              records={records}
              fields={schema.fields}
              primaryField={schema.primaryField}
              stats={schema.stats}
              chartConfig={schema.chartConfig!}
              onDelete={handleDelete}
              onEdit={handleEdit}
              onAddRequest={() => setAddDialogOpen(true)}
            />
          ) : displayMode === 'cards' ? (
            <CardsView
              records={records}
              fields={schema.fields}
              primaryField={schema.primaryField}
              onDelete={handleDelete}
              onEdit={handleEdit}
              onAddRequest={() => setAddDialogOpen(true)}
            />
          ) : displayMode === 'kanban' ? (
            <KanbanView
              records={records}
              fields={schema.fields}
              primaryField={schema.primaryField}
              onDelete={handleDelete}
              onEdit={handleEdit}
              onAddRequest={() => setAddDialogOpen(true)}
            />
          ) : (
            <TableView
              records={records}
              fields={schema.fields}
              primaryField={schema.primaryField}
              onDelete={handleDelete}
              onBatchDelete={handleBatchDelete}
              onEdit={handleEdit}
              onAddRequest={() => setAddDialogOpen(true)}
            />
          )}
        </>
      )}
    </div>
  )
}
