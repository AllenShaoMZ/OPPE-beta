'use client'

import { useEffect, useState, useCallback } from 'react'
import type { ToolSchema, ToolField, StatConfig } from '@/types'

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

function StatBar({ stats, records }: { stats: StatConfig[]; records: ToolRecord[] }) {
  const parsedRecords = records.map((r) => {
    try { return JSON.parse(r.data) as Record<string, string> } catch { return {} }
  })

  return (
    <div className="flex flex-wrap gap-3 mb-6">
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
          <div key={i} className="flex-1 min-w-[120px] bg-white rounded-xl border border-gray-200 shadow-sm px-5 py-4">
            <p className="text-xs text-gray-500 mb-1">{stat.label}</p>
            <p className="text-2xl font-bold text-gray-900">{stat.type === 'sum' ? value.toLocaleString('zh-CN') : value}</p>
          </div>
        )
      })}
    </div>
  )
}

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
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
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
    text: 'text',
    number: 'number',
    date: 'date',
    datetime: 'datetime-local',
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

function RecordForm({
  fields,
  onAdd,
}: {
  fields: ToolField[]
  onAdd: (data: Record<string, string>) => Promise<void>
}) {
  const [form, setForm] = useState(() => buildEmptyForm(fields))
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      await onAdd(form)
      setForm(buildEmptyForm(fields))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-6">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">新增记录</h3>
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
      <button
        type="submit"
        disabled={submitting}
        className="mt-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition"
      >
        {submitting ? '提交中...' : '添加记录'}
      </button>
    </form>
  )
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

function RecordList({
  records,
  fields,
  primaryField,
  onDelete,
  onBatchDelete,
  onEdit,
}: {
  records: ToolRecord[]
  fields: ToolField[]
  primaryField: string
  onDelete: (id: number) => Promise<void>
  onBatchDelete: (ids: number[]) => Promise<void>
  onEdit: (id: number, data: Record<string, string>) => Promise<void>
}) {
  const [sort, setSort] = useState<SortState | null>(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [batchDeleting, setBatchDeleting] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editForm, setEditForm] = useState<Record<string, string>>({})
  const [editSaving, setEditSaving] = useState(false)

  function toggleSort(key: string) {
    setSort((prev) =>
      prev?.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    )
  }

  function startEdit(record: ToolRecord) {
    let data: Record<string, string> = {}
    try { data = JSON.parse(record.data) as Record<string, string> } catch {}
    setEditForm(data)
    setEditingId(record.id)
  }

  function cancelEdit() {
    setEditingId(null)
    setEditForm({})
  }

  async function saveEdit() {
    if (editingId === null) return
    setEditSaving(true)
    try {
      await onEdit(editingId, editForm)
      setEditingId(null)
    } finally {
      setEditSaving(false)
    }
  }

  // Apply search filter
  const filtered = search.trim()
    ? records.filter((r) => {
        const lower = search.toLowerCase()
        try {
          const data = JSON.parse(r.data) as Record<string, string>
          return Object.values(data).some((v) => String(v).toLowerCase().includes(lower))
        } catch { return false }
      })
    : records

  // Apply sort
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
    if (allSelected) {
      setSelected(new Set())
    } else {
      setSelected(new Set(sorted.map((r) => r.id)))
    }
  }

  function toggleOne(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleBatchDelete() {
    const ids = Array.from(selected)
    if (!window.confirm(`确定要删除选中的 ${ids.length} 条记录吗？`)) return
    setBatchDeleting(true)
    try {
      await onBatchDelete(ids)
      setSelected(new Set())
    } finally {
      setBatchDeleting(false)
    }
  }

  // CSV export
  function handleExportCSV() {
    const headers = [...fields.map((f) => f.label), '创建时间']
    const rows = records.map((r) => {
      let data: Record<string, string> = {}
      try { data = JSON.parse(r.data) } catch {}
      return [
        ...fields.map((f) => {
          const v = data[f.key] ?? ''
          return `"${v.replace(/"/g, '""')}"`
        }),
        `"${new Date(r.createdAt).toLocaleString('zh-CN')}"`,
      ].join(',')
    })
    const csv = [headers.map((h) => `"${h}"`).join(','), ...rows].join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'records.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  function SortIcon({ fieldKey }: { fieldKey: string }) {
    if (sort?.key !== fieldKey) {
      return <span className="ml-1 text-gray-300 select-none">↕</span>
    }
    return <span className="ml-1 text-blue-500 select-none">{sort.dir === 'asc' ? '↑' : '↓'}</span>
  }

  return (
    <div>
      {/* Toolbar: search + export + batch delete */}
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

      {sorted.length === 0 && records.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-6 py-10 text-center text-sm text-gray-400">
          还没有记录，填写上方表单添加第一条吧
        </div>
      ) : sorted.length === 0 ? (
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
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-gray-300"
                    />
                  </th>
                  {fields.map((f) => (
                    <th
                      key={f.key}
                      onClick={() => toggleSort(f.key)}
                      className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap cursor-pointer hover:text-gray-700 select-none"
                    >
                      {f.label}
                      <SortIcon fieldKey={f.key} />
                    </th>
                  ))}
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">创建时间</th>
                  <th className="px-4 py-3 w-16" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {sorted.map((record) => {
                  let data: Record<string, string> = {}
                  try { data = JSON.parse(record.data) } catch {}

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
                              onClick={() => void saveEdit()}
                              disabled={editSaving}
                              className="text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 transition"
                            >
                              {editSaving ? '保存...' : '保存'}
                            </button>
                            <button
                              onClick={cancelEdit}
                              className="text-xs text-gray-500 hover:text-gray-700 transition"
                            >
                              取消
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  }

                  return (
                    <tr key={record.id} className={`hover:bg-gray-50 transition ${selected.has(record.id) ? 'bg-blue-50' : ''}`}>
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selected.has(record.id)}
                          onChange={() => toggleOne(record.id)}
                          className="rounded border-gray-300"
                        />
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
                            onClick={() => startEdit(record)}
                            className="text-xs text-blue-400 hover:text-blue-600 transition"
                          >
                            编辑
                          </button>
                          <button
                            onClick={() => void onDelete(record.id)}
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
  )
}

export default function ToolApp({ schema, projectId }: ToolAppProps) {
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

  useEffect(() => {
    void fetchRecords()
  }, [fetchRecords])

  async function handleAdd(data: Record<string, string>) {
    const res = await fetch(`/api/projects/${projectId}/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    })
    if (res.ok) {
      await fetchRecords()
    }
  }

  async function handleEdit(recordId: number, data: Record<string, string>) {
    const res = await fetch(`/api/projects/${projectId}/records/${recordId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    })
    if (res.ok) {
      await fetchRecords()
    }
  }

  async function handleDelete(recordId: number) {
    const res = await fetch(`/api/projects/${projectId}/records/${recordId}`, {
      method: 'DELETE',
    })
    if (res.ok) {
      setRecords((prev) => prev.filter((r) => r.id !== recordId))
    }
  }

  async function handleBatchDelete(ids: number[]) {
    const res = await fetch(`/api/projects/${projectId}/records`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
    if (res.ok) {
      setRecords((prev) => prev.filter((r) => !ids.includes(r.id)))
    }
  }

  return (
    <div>
      {/* 工具说明 */}
      <div className="mb-4">
        <p className="text-sm text-gray-500">{schema.description}</p>
      </div>

      {/* 统计栏 */}
      {schema.stats.length > 0 && (
        <StatBar stats={schema.stats} records={records} />
      )}

      {/* 新增表单 */}
      <RecordForm fields={schema.fields} onAdd={handleAdd} />

      {/* 记录列表 */}
      {loading ? (
        <div className="text-center py-8 text-sm text-gray-400">加载中...</div>
      ) : (
        <RecordList
          records={records}
          fields={schema.fields}
          primaryField={schema.primaryField}
          onDelete={handleDelete}
          onBatchDelete={handleBatchDelete}
          onEdit={handleEdit}
        />
      )}
    </div>
  )
}
