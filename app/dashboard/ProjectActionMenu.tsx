'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Copy } from 'lucide-react'
import { useToast } from '@/app/components/Toast'

interface ProjectActionMenuProps {
  projectId: number
  projectName: string
  recordCount: number
}

export default function ProjectActionMenu({ projectId, projectName, recordCount }: ProjectActionMenuProps) {
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [newName, setNewName] = useState(projectName)
  const [renameLoading, setRenameLoading] = useState(false)
  const [renameError, setRenameError] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [cloneLoading, setCloneLoading] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const { showToast } = useToast()

  useEffect(() => {
    if (!menuOpen) return
    function onOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [menuOpen])

  function toggleMenu(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    setMenuOpen((v) => !v)
  }

  function openRename(e: React.MouseEvent) {
    e.preventDefault()
    setMenuOpen(false)
    setNewName(projectName)
    setRenameError('')
    setRenameOpen(true)
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    setRenameLoading(true)
    setRenameError('')
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim() }),
      })
      if (res.ok) {
        setRenameOpen(false)
        router.refresh()
      } else {
        const data = (await res.json()) as { error?: string }
        setRenameError(data.error ?? '重命名失败')
      }
    } catch {
      setRenameError('重命名失败，请稍后重试')
    } finally {
      setRenameLoading(false)
    }
  }

  async function handleClone(e: React.MouseEvent) {
    e.preventDefault()
    setMenuOpen(false)
    setCloneLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/clone`, { method: 'POST' })
      if (res.ok) {
        const data = (await res.json()) as { id: number; name: string }
        showToast({ type: 'success', message: `已复制项目：${data.name}` })
        router.refresh()
        router.push(`/projects/${data.id}`)
      } else {
        const data = (await res.json()) as { error?: string }
        showToast({ type: 'error', message: data.error ?? '复制失败' })
      }
    } catch {
      showToast({ type: 'error', message: '复制失败，请稍后重试' })
    } finally {
      setCloneLoading(false)
    }
  }

  function handleRebuild(e: React.MouseEvent) {
    e.preventDefault()
    setMenuOpen(false)
    router.push(`/projects/${projectId}`)
  }

  function openDelete(e: React.MouseEvent) {
    e.preventDefault()
    setMenuOpen(false)
    setDeleteOpen(true)
  }

  async function handleDelete() {
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}`, { method: 'DELETE' })
      if (res.ok) {
        setDeleteOpen(false)
        router.refresh()
      } else {
        const data = (await res.json()) as { error?: string }
        showToast({ type: 'error', message: data.error ?? '删除失败' })
      }
    } catch {
      showToast({ type: 'error', message: '删除失败，请稍后重试' })
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <>
      <div ref={menuRef} className="relative">
        <button
          onClick={toggleMenu}
          title="更多操作"
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-white/80 transition-colors"
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="5" r="1.5" />
            <circle cx="12" cy="12" r="1.5" />
            <circle cx="12" cy="19" r="1.5" />
          </svg>
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-full mt-1 z-20 w-36 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
            <button
              onClick={openRename}
              className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            >
              重命名
            </button>
            <button
              onClick={handleClone}
              disabled={cloneLoading}
              className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <Copy className="w-3.5 h-3.5" />
              {cloneLoading ? '复制中...' : '复制项目'}
            </button>
            <button
              onClick={handleRebuild}
              className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            >
              重新构建
            </button>
            <div className="my-1 border-t border-gray-100" />
            <button
              onClick={openDelete}
              className="w-full text-left px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
            >
              删除
            </button>
          </div>
        )}
      </div>

      {/* 重命名 Dialog */}
      {renameOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          onClick={() => setRenameOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-gray-900 mb-4">重命名项目</h2>
            <form onSubmit={handleRename}>
              <input
                autoFocus
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={100}
                placeholder="请输入新名称"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              {renameError && <p className="mt-2 text-xs text-red-600">{renameError}</p>}
              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setRenameOpen(false)}
                  className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={!newName.trim() || renameLoading}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {renameLoading ? '保存中...' : '确认'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 删除确认 Dialog */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          onClick={() => !deleteLoading && setDeleteOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-gray-900 mb-2">删除项目</h2>
            <p className="text-sm text-gray-600 mb-3">
              确定要删除项目「<span className="font-medium text-gray-900">{projectName}</span>」吗？
            </p>
            {recordCount > 0 && (
              <div className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-3">
                <svg className="w-4 h-4 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <p className="text-sm text-red-700">
                  该项目已有 <span className="font-semibold">{recordCount} 条</span>数据记录，删除后不可恢复。
                </p>
              </div>
            )}
            <p className="text-xs text-gray-400 mb-5">此操作不可撤销，功能列表和全部关联数据均会一并删除。</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteOpen(false)}
                disabled={deleteLoading}
                className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleDelete}
                disabled={deleteLoading}
                className="px-4 py-2 text-sm font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {deleteLoading ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
