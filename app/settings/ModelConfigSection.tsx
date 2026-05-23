'use client'

import { useState } from 'react'

interface ModelConfigSectionProps {
  hasApiKey: boolean
  initialModel: string
  initialBaseUrl: string
}

export default function ModelConfigSection({ hasApiKey, initialModel, initialBaseUrl }: ModelConfigSectionProps) {
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(initialModel)
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [currentHasKey, setCurrentHasKey] = useState(hasApiKey)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: 'model',
          anthropicApiKey: apiKey,
          anthropicModel: model,
          anthropicBaseUrl: baseUrl,
        }),
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) {
        setError(data.error ?? '保存失败')
      } else {
        setSaved(true)
        if (apiKey.trim()) setCurrentHasKey(true)
        else if (apiKey === '') {
          // keep existing key status (didn't submit empty to clear)
        }
        setApiKey('')
        setTimeout(() => setSaved(false), 2000)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-5 max-w-sm">
      {/* API Key */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <label className="text-xs text-gray-500">Anthropic API Key</label>
          {currentHasKey && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">
              已配置 ✓
            </span>
          )}
        </div>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={currentHasKey ? '输入新 Key 以替换，留空保留当前' : 'sk-ant-...'}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
        />
        <p className="text-xs text-gray-400 mt-1">提交空值将清除已保存的 Key</p>
      </div>

      {/* 模型 */}
      <div>
        <label className="block text-xs text-gray-500 mb-1">模型</label>
        <input
          type="text"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="claude-sonnet-4-6 / claude-haiku-4-5 / claude-opus-4-7"
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
        />
        <p className="text-xs text-gray-400 mt-1">留空使用默认模型（claude-sonnet-4-6）</p>
      </div>

      {/* Base URL */}
      <div>
        <label className="block text-xs text-gray-500 mb-1">Base URL（可选）</label>
        <input
          type="text"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="https://api.anthropic.com（留空使用默认）"
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
      >
        {saved ? '已保存 ✓' : loading ? '保存中...' : '保存'}
      </button>
    </form>
  )
}
