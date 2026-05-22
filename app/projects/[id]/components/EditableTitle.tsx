'use client'

import { useState, useRef } from 'react'

interface EditableTitleProps {
  projectId: number
  initialName: string
}

// 内联编辑项目名称组件（Feature 021）
export default function EditableTitle({ projectId, initialName }: EditableTitleProps) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(initialName)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // 进入编辑模式
  function startEdit() {
    setEditing(true)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  // 保存名称：调用 PATCH /api/projects/[id]
  async function saveName() {
    const trimmed = name.trim()
    if (!trimmed || trimmed === initialName) {
      setName(initialName)
      setEditing(false)
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })

      if (res.ok) {
        // 更新本地显示名称
        setName(trimmed)
      } else {
        // 保存失败，恢复原名称
        setName(initialName)
      }
    } catch {
      setName(initialName)
    } finally {
      setSaving(false)
      setEditing(false)
    }
  }

  // 按键处理：Enter 保存，Escape 取消
  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      void saveName()
    } else if (e.key === 'Escape') {
      setName(initialName)
      setEditing(false)
    }
  }

  if (editing) {
    return (
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={handleKeyDown}
          disabled={saving}
          maxLength={100}
          className="flex-1 text-xl font-semibold text-gray-900 border border-blue-400 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
        />
        {saving && (
          <span className="text-xs text-gray-400">保存中...</span>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 group">
      <h1 className="text-xl font-semibold text-gray-900">
        {name}
      </h1>
      {/* 铅笔编辑图标 */}
      <button
        onClick={startEdit}
        title="编辑项目名称"
        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-gray-100"
      >
        <svg
          className="w-4 h-4 text-gray-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
          />
        </svg>
      </button>
    </div>
  )
}
