'use client'

import { useState } from 'react'

interface CriteriaEditorProps {
  projectId: number
  featureId: string
  featureDescription: string
  initialCriteria: string[]
  onSaved: () => void
}

export default function CriteriaEditor({
  projectId,
  featureId,
  featureDescription,
  initialCriteria,
  onSaved,
}: CriteriaEditorProps) {
  const [open, setOpen] = useState(false)
  const [criteria, setCriteria] = useState<string[]>(initialCriteria)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function addCriterion() {
    setCriteria((prev) => [...prev, ''])
  }

  function remove(i: number) {
    setCriteria((prev) => prev.filter((_, idx) => idx !== i))
  }

  function update(i: number, val: string) {
    setCriteria((prev) => prev.map((c, idx) => (idx === i ? val : c)))
  }

  async function handleSave() {
    const filtered = criteria.map((c) => c.trim()).filter(Boolean)
    if (!filtered.length) {
      setError('至少保留一条验收标准')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await fetch(`/api/projects/${projectId}/features/${featureId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptanceCriteria: filtered }),
      })
      if (!res.ok) {
        const data = (await res.json()) as { error?: string }
        setError(data.error ?? '保存失败')
        return
      }
      setCriteria(filtered)
      setOpen(false)
      onSaved()
    } catch {
      setError('保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-2 ml-6">
      {!open ? (
        <ul className="space-y-1">
          {criteria.map((c, i) => (
            <li key={i} className="flex items-start gap-1.5 text-xs text-gray-400">
              <span className="shrink-0 mt-0.5">○</span>
              <span className="flex-1">{c}</span>
            </li>
          ))}
          <li>
            <button
              onClick={() => setOpen(true)}
              className="mt-1 text-xs text-blue-500 hover:text-blue-700 underline"
            >
              编辑验收标准
            </button>
          </li>
        </ul>
      ) : (
        <div className="border border-blue-200 rounded-lg p-3 bg-blue-50">
          <p className="text-xs text-blue-700 font-medium mb-2">编辑验收标准 — {featureDescription}</p>
          <div className="space-y-1.5">
            {criteria.map((c, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={c}
                  onChange={(e) => update(i, e.target.value)}
                  placeholder="输入验收标准..."
                  className="flex-1 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
                />
                <button
                  onClick={() => remove(i)}
                  disabled={criteria.length <= 1}
                  className="text-gray-300 hover:text-red-400 disabled:opacity-30 transition-colors"
                  title="删除"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={addCriterion}
            disabled={criteria.length >= 6}
            className="mt-2 text-xs text-blue-600 hover:text-blue-800 underline disabled:opacity-40"
          >
            + 添加一条
          </button>
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
          <div className="flex gap-2 mt-3">
            <button
              onClick={() => { setCriteria(initialCriteria); setOpen(false); setError('') }}
              className="text-xs text-gray-500 hover:text-gray-700"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
