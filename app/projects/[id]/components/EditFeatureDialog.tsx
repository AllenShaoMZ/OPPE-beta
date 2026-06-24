'use client'

import { Dialog } from '@base-ui/react/dialog'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/app/components/Toast'

interface EditFeatureDialogProps {
  projectId: number
  featureId: string
  featureDescription: string
  initialSteps: string[]
  initialCriteria: string[]
}

export default function EditFeatureDialog({
  projectId,
  featureId,
  featureDescription,
  initialSteps,
  initialCriteria,
}: EditFeatureDialogProps) {
  const [open, setOpen] = useState(false)
  const [description, setDescription] = useState(featureDescription)
  const [steps, setSteps] = useState<string[]>([...initialSteps])
  const [criteria, setCriteria] = useState<string[]>([...initialCriteria])
  const [saving, setSaving] = useState(false)
  const [rebuilding, setRebuilding] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const { showToast } = useToast()

  // Reset form when opening
  function handleOpen(open: boolean) {
    if (open) {
      setDescription(featureDescription)
      setSteps([...initialSteps])
      setCriteria([...initialCriteria])
      setError('')
    }
    setOpen(open)
  }

  // ── Steps helpers ──
  function addStep() {
    setSteps((prev) => [...prev, ''])
  }
  function removeStep(i: number) {
    setSteps((prev) => prev.filter((_, idx) => idx !== i))
  }
  function updateStep(i: number, val: string) {
    setSteps((prev) => prev.map((s, idx) => (idx === i ? val : s)))
  }

  // ── Criteria helpers ──
  function addCriterion() {
    setCriteria((prev) => [...prev, ''])
  }
  function removeCriterion(i: number) {
    setCriteria((prev) => prev.filter((_, idx) => idx !== i))
  }
  function updateCriterion(i: number, val: string) {
    setCriteria((prev) => prev.map((c, idx) => (idx === i ? val : c)))
  }

  async function handleSaveAndRebuild() {
    const trimmedDesc = description.trim()
    const filteredSteps = steps.map((s) => s.trim()).filter(Boolean)
    const filteredCriteria = criteria.map((c) => c.trim()).filter(Boolean)

    if (!trimmedDesc) {
      setError('功能描述不能为空')
      return
    }
    if (filteredSteps.length === 0) {
      setError('至少需要一条操作步骤')
      return
    }
    if (filteredCriteria.length === 0) {
      setError('至少需要一条验收标准')
      return
    }

    // Step 1: PATCH to update the feature
    setSaving(true)
    setError('')

    try {
      const patchRes = await fetch(
        `/api/projects/${projectId}/features/${featureId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            description: trimmedDesc,
            steps: filteredSteps,
            acceptanceCriteria: filteredCriteria,
          }),
        }
      )

      if (!patchRes.ok) {
        const data = (await patchRes.json()) as { error?: string }
        showToast({ type: 'error', message: data.error ?? '保存失败' })
        setSaving(false)
        return
      }
    } catch {
      showToast({ type: 'error', message: '保存失败，请稍后重试' })
      setSaving(false)
      return
    }

    setSaving(false)

    // Step 2: POST retry to rebuild the feature
    setRebuilding(true)
    try {
      const retryRes = await fetch(
        `/api/projects/${projectId}/features/${featureId}/retry`,
        { method: 'POST' }
      )

      if (!retryRes.ok) {
        const data = (await retryRes.json()) as { error?: string }
        showToast({ type: 'error', message: `重建失败: ${data.error ?? '未知错误'}` })
        setRebuilding(false)
        return
      }
    } catch {
      showToast({ type: 'error', message: '重建请求失败，请稍后重试' })
      setRebuilding(false)
      return
    }

    // Success — close and refresh
    setOpen(false)
    router.refresh()
  }

  const isLoading = saving || rebuilding
  const buttonLabel = saving
    ? '保存中...'
    : rebuilding
    ? '重建中...'
    : '保存并重建'

  return (
    <Dialog.Root open={open} onOpenChange={handleOpen}>
      <Dialog.Trigger className="text-xs px-2 py-1 bg-blue-100 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-200 transition-colors">
        编辑
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/40 z-40" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-6 shadow-xl max-h-[85vh] overflow-y-auto">
          <Dialog.Title className="text-lg font-semibold text-gray-900 mb-1">
            编辑功能
          </Dialog.Title>
          <p className="text-xs text-gray-400 mb-4">
            修改功能描述、操作步骤或验收标准，保存后将自动触发重建
          </p>

          {/* ── 功能描述 ── */}
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              功能描述
            </label>
            <textarea
              value={description}
              onChange={(e) => {
                setDescription(e.target.value)
                if (error) setError('')
              }}
              rows={3}
              placeholder="请输入功能描述..."
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
            />
          </div>

          {/* ── 操作步骤 ── */}
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              操作步骤
            </label>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {steps.map((s, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <span className="shrink-0 text-xs text-gray-400 w-4 text-right">
                    {i + 1}.
                  </span>
                  <input
                    type="text"
                    value={s}
                    onChange={(e) => updateStep(i, e.target.value)}
                    placeholder={`步骤 ${i + 1}...`}
                    className="flex-1 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                  <button
                    onClick={() => removeStep(i)}
                    disabled={steps.length <= 1}
                    className="text-gray-300 hover:text-red-400 disabled:opacity-30 text-sm transition-colors shrink-0"
                    title="删除"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={addStep}
              disabled={steps.length >= 20}
              className="mt-1.5 text-xs text-blue-600 hover:text-blue-800 underline disabled:opacity-40"
            >
              + 添加步骤
            </button>
          </div>

          {/* ── 验收标准 ── */}
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              验收标准
            </label>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {criteria.map((c, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <span className="shrink-0 text-xs text-gray-400">○</span>
                  <input
                    type="text"
                    value={c}
                    onChange={(e) => updateCriterion(i, e.target.value)}
                    placeholder={`标准 ${i + 1}...`}
                    className="flex-1 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                  <button
                    onClick={() => removeCriterion(i)}
                    disabled={criteria.length <= 1}
                    className="text-gray-300 hover:text-red-400 disabled:opacity-30 text-sm transition-colors shrink-0"
                    title="删除"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={addCriterion}
              disabled={criteria.length >= 10}
              className="mt-1.5 text-xs text-blue-600 hover:text-blue-800 underline disabled:opacity-40"
            >
              + 添加标准
            </button>
          </div>

          {/* ── Error ── */}
          {error && (
            <p className="mb-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </p>
          )}

          {/* ── Actions ── */}
          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
            <Dialog.Close className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
              取消
            </Dialog.Close>
            <button
              onClick={handleSaveAndRebuild}
              disabled={isLoading}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isLoading && (
                <svg
                  className="inline w-4 h-4 mr-1.5 animate-spin -ml-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                  />
                </svg>
              )}
              {buttonLabel}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
