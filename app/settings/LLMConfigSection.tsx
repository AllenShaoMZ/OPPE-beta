'use client'

import { useState, useEffect, useCallback } from 'react'

type ProviderType = 'anthropic' | 'openai'

interface LLMConfig {
  id: number
  name: string
  providerType: ProviderType
  model: string | null
  baseUrl: string | null
  isActive: boolean
  createdAt: string
}

interface Preset {
  id: string
  name: string
  type: ProviderType
  baseUrl: string
  hint?: string
}

const PRESETS: Preset[] = [
  { id: 'anthropic', name: 'Anthropic',  type: 'anthropic', baseUrl: '',                                                             hint: 'Claude 官方 API' },
  { id: 'openai',    name: 'OpenAI',     type: 'openai',    baseUrl: 'https://api.openai.com/v1',                                    hint: 'GPT-4o 等' },
  { id: 'deepseek',      name: 'DeepSeek',          type: 'openai',    baseUrl: 'https://api.deepseek.com/v1',          hint: 'deepseek-chat / deepseek-reasoner（OpenAI 兼容）' },
  { id: 'deepseek-ant', name: 'DeepSeek (Anthropic)', type: 'anthropic', baseUrl: 'https://api.deepseek.com/anthropic',    hint: 'Anthropic SDK 格式调用 DeepSeek' },
  { id: 'moonshot',  name: 'Kimi',       type: 'openai',    baseUrl: 'https://api.moonshot.cn/v1',                                   hint: 'moonshot-v1-8k 等' },
  { id: 'gemini',    name: 'Gemini',     type: 'openai',    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',      hint: 'gemini-2.0-flash 等' },
  { id: 'groq',      name: 'Groq',       type: 'openai',    baseUrl: 'https://api.groq.com/openai/v1',                               hint: '超高速推理' },
  { id: 'doubao',    name: '豆包',        type: 'openai',    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',                     hint: 'ByteDance' },
  { id: 'custom',    name: '自定义',      type: 'anthropic', baseUrl: '',                                                             hint: 'Claude 中转站或其他 Anthropic 兼容端点' },
]

function detectPreset(url: string): { presetId: string; type: ProviderType } {
  if (!url) return { presetId: 'anthropic', type: 'anthropic' }
  const matched = PRESETS.find((p) => p.baseUrl && url.startsWith(p.baseUrl.replace(/\/v1.*$/, '')))
  if (matched) return { presetId: matched.id, type: matched.type }
  if (/openai\.com|groq\.com|moonshot\.cn|volces\.com|googleapis\.com/i.test(url)) {
    return { presetId: 'custom', type: 'openai' }
  }
  return { presetId: 'custom', type: 'anthropic' }
}

// ── Config form (shared by Add and Edit) ──────────────────────────────────────

interface ConfigFormProps {
  initial?: {
    name: string
    providerType: ProviderType
    model: string
    baseUrl: string
  }
  submitLabel: string
  apiKeyRequired?: boolean
  onSubmit: (data: { name: string; providerType: ProviderType; apiKey: string; model: string; baseUrl: string; activateNow: boolean }) => Promise<void>
  onCancel: () => void
}

function ConfigForm({ initial, submitLabel, apiKeyRequired = true, onSubmit, onCancel }: ConfigFormProps) {
  const initPreset = initial?.baseUrl ? detectPreset(initial.baseUrl) : { presetId: 'anthropic', type: 'anthropic' as ProviderType }

  const [name, setName] = useState(initial?.name ?? '')
  const [selectedPresetId, setSelectedPresetId] = useState(initPreset.presetId)
  const [providerType, setProviderType] = useState<ProviderType>(initial?.providerType ?? initPreset.type)
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(initial?.model ?? '')
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? '')
  const [activateNow, setActivateNow] = useState(false)

  const [modelSuggestions, setModelSuggestions] = useState<string[]>([])
  const [fetchingModels, setFetchingModels] = useState(false)
  const [fetchError, setFetchError] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  function selectPreset(preset: Preset) {
    setSelectedPresetId(preset.id)
    setProviderType(preset.type)
    if (preset.baseUrl) setBaseUrl(preset.baseUrl)
  }

  async function fetchModels() {
    setFetchError('')
    setFetchingModels(true)
    setModelSuggestions([])
    try {
      const res = await fetch('/api/settings/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerType, apiKey: apiKey || '__use_saved__', baseUrl: baseUrl || undefined }),
      })
      const data = await res.json() as { models?: string[]; error?: string }
      if (!res.ok || !data.models) {
        setFetchError(data.error ?? '获取失败')
      } else {
        setModelSuggestions(data.models)
      }
    } finally {
      setFetchingModels(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await onSubmit({ name, providerType, apiKey, model, baseUrl, activateNow })
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
    } finally {
      setSubmitting(false)
    }
  }

  const currentPreset = PRESETS.find((p) => p.id === selectedPresetId)

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Name */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">配置名称</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如：Anthropic 官方、公司 Claude"
          required
          maxLength={50}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Provider preset */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-2">Provider</label>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => selectPreset(preset)}
              title={preset.hint}
              className={`px-3 py-1.5 text-sm rounded-lg border font-medium transition-colors ${
                selectedPresetId === preset.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-blue-400 hover:text-blue-600'
              }`}
            >
              {preset.name}
            </button>
          ))}
        </div>
        {currentPreset?.hint && (
          <p className="text-xs text-gray-400 mt-1.5">{currentPreset.hint}</p>
        )}
        {selectedPresetId === 'custom' && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-gray-500">API 格式：</span>
            <button
              type="button"
              onClick={() => setProviderType('anthropic')}
              className={`px-2.5 py-1 text-xs rounded-md border font-medium transition-colors ${
                providerType === 'anthropic'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-blue-400'
              }`}
            >
              Anthropic（Claude 中转站）
            </button>
            <button
              type="button"
              onClick={() => setProviderType('openai')}
              className={`px-2.5 py-1 text-xs rounded-md border font-medium transition-colors ${
                providerType === 'openai'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-blue-400'
              }`}
            >
              OpenAI 兼容
            </button>
          </div>
        )}
      </div>

      {/* API Key */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">
          API Key{!apiKeyRequired && <span className="text-gray-400 font-normal ml-1">（留空保留原有 Key）</span>}
        </label>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={apiKeyRequired ? 'sk-...' : '输入新 Key 以替换，留空保留当前'}
          required={apiKeyRequired}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
        />
      </div>

      {/* Base URL */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Base URL</label>
        <input
          type="text"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder={
            selectedPresetId === 'anthropic'
              ? 'https://api.anthropic.com（留空使用默认）'
              : 'https://api.example.com/v1'
          }
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Model */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">模型</label>
        <div className="flex gap-2">
          <div className="flex-1 relative">
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={providerType === 'anthropic' ? 'claude-sonnet-4-6（默认）' : 'gpt-4o（默认）'}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
            {modelSuggestions.length > 0 && (
              <ul className="absolute z-10 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
                {modelSuggestions.map((m) => (
                  <li
                    key={m}
                    onClick={() => { setModel(m); setModelSuggestions([]) }}
                    className={`px-3 py-2 text-xs font-mono cursor-pointer hover:bg-blue-50 hover:text-blue-700 ${
                      m === model ? 'bg-blue-50 text-blue-700' : 'text-gray-700'
                    }`}
                  >
                    {m}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={fetchModels}
            disabled={fetchingModels}
            className="shrink-0 px-3 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {fetchingModels ? '获取中...' : '获取模型'}
          </button>
        </div>
        {fetchError && <p className="text-xs text-red-500 mt-1">{fetchError}</p>}
      </div>

      {/* Activate immediately */}
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={activateNow}
          onChange={(e) => setActivateNow(e.target.checked)}
          className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
        />
        <span className="text-sm text-gray-700">立即激活此配置</span>
      </label>

      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {submitting ? '保存中...' : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
        >
          取消
        </button>
      </div>
    </form>
  )
}

// ── Config Card ───────────────────────────────────────────────────────────────

interface ConfigCardProps {
  config: LLMConfig
  onActivate: (id: number) => Promise<void>
  onDelete: (id: number) => Promise<void>
  onEdit: (id: number) => void
}

function ConfigCard({ config, onActivate, onDelete, onEdit }: ConfigCardProps) {
  const [activating, setActivating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function handleActivate() {
    setActivating(true)
    try { await onActivate(config.id) } finally { setActivating(false) }
  }

  async function handleDelete() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    setDeleting(true)
    try { await onDelete(config.id) } finally { setDeleting(false); setConfirmDelete(false) }
  }

  return (
    <div className={`rounded-lg border p-4 transition-colors ${config.isActive ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-gray-900 text-sm">{config.name}</span>
            {config.isActive && (
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-600 text-white">激活中</span>
            )}
            <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${
              config.providerType === 'anthropic'
                ? 'bg-purple-100 text-purple-700'
                : 'bg-green-100 text-green-700'
            }`}>
              {config.providerType}
            </span>
          </div>
          <div className="mt-1 space-y-0.5">
            {config.model && (
              <p className="text-xs text-gray-500">
                模型：<code className="font-mono text-gray-700">{config.model}</code>
              </p>
            )}
            {config.baseUrl && (
              <p className="text-xs text-gray-500 truncate max-w-xs">
                Base URL：<code className="font-mono text-gray-700">{config.baseUrl}</code>
              </p>
            )}
            {!config.model && !config.baseUrl && (
              <p className="text-xs text-gray-400">使用默认模型和端点</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!config.isActive && (
            <button
              onClick={handleActivate}
              disabled={activating}
              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 transition-colors"
            >
              {activating ? '激活中...' : '激活'}
            </button>
          )}
          <button
            onClick={() => onEdit(config.id)}
            className="px-2.5 py-1 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
          >
            编辑
          </button>
          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {deleting ? '删除中...' : '确认删除'}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 text-xs text-gray-500 hover:text-gray-700"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              onClick={handleDelete}
              className="px-2.5 py-1 text-xs font-medium text-red-600 bg-white border border-gray-200 rounded-md hover:bg-red-50 transition-colors"
            >
              删除
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function LLMConfigSection() {
  const [configs, setConfigs] = useState<LLMConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [addOpen, setAddOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)

  const loadConfigs = useCallback(async () => {
    setLoadError('')
    try {
      const res = await fetch('/api/settings/llm-configs')
      const data = await res.json() as { configs?: LLMConfig[]; error?: string }
      if (!res.ok || !data.configs) {
        setLoadError(data.error ?? '加载失败')
      } else {
        setConfigs(data.configs)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadConfigs() }, [loadConfigs])

  async function handleAdd(data: { name: string; providerType: ProviderType; apiKey: string; model: string; baseUrl: string; activateNow: boolean }) {
    const res = await fetch('/api/settings/llm-configs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: data.name,
        providerType: data.providerType,
        apiKey: data.apiKey,
        model: data.model || undefined,
        baseUrl: data.baseUrl || undefined,
        activate: data.activateNow,
      }),
    })
    const result = await res.json() as { config?: LLMConfig; error?: string }
    if (!res.ok) throw new Error(result.error ?? '创建失败')
    setAddOpen(false)
    await loadConfigs()
  }

  async function handleEdit(id: number, data: { name: string; providerType: ProviderType; apiKey: string; model: string; baseUrl: string; activateNow: boolean }) {
    const body: Record<string, unknown> = {
      name: data.name,
      providerType: data.providerType,
      model: data.model || undefined,
      baseUrl: data.baseUrl || undefined,
    }
    if (data.apiKey.trim()) body.apiKey = data.apiKey.trim()
    const res = await fetch(`/api/settings/llm-configs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await res.json() as { config?: LLMConfig; error?: string }
    if (!res.ok) throw new Error(result.error ?? '保存失败')

    if (data.activateNow) {
      const r2 = await fetch(`/api/settings/llm-configs/${id}/activate`, { method: 'POST' })
      if (!r2.ok) throw new Error('激活失败')
    }
    setEditingId(null)
    await loadConfigs()
  }

  async function handleActivate(id: number) {
    const res = await fetch(`/api/settings/llm-configs/${id}/activate`, { method: 'POST' })
    if (!res.ok) {
      const data = await res.json() as { error?: string }
      throw new Error(data.error ?? '激活失败')
    }
    await loadConfigs()
  }

  async function handleDelete(id: number) {
    const res = await fetch(`/api/settings/llm-configs/${id}`, { method: 'DELETE' })
    if (!res.ok) {
      const data = await res.json() as { error?: string }
      throw new Error(data.error ?? '删除失败')
    }
    await loadConfigs()
  }

  const activeConfig = configs.find((c) => c.isActive)

  return (
    <div className="space-y-4">
      {/* Status banner */}
      {!loading && (
        <div className={`rounded-lg px-4 py-3 text-sm ${
          activeConfig
            ? 'bg-blue-50 border border-blue-200'
            : 'bg-yellow-50 border border-yellow-200'
        }`}>
          {activeConfig ? (
            <p className="text-blue-800">
              当前激活：<strong>{activeConfig.name}</strong>
              {' '}
              <span className="text-blue-600 text-xs">({activeConfig.providerType})</span>
              {activeConfig.model && (
                <span className="text-blue-600 text-xs ml-1">/ <code className="font-mono">{activeConfig.model}</code></span>
              )}
            </p>
          ) : (
            <p className="text-yellow-800">未激活任何配置，规划和构建功能无法使用。请新增并激活一个配置。</p>
          )}
        </div>
      )}

      {/* Config list */}
      {loading ? (
        <p className="text-sm text-gray-400 py-4 text-center">加载中...</p>
      ) : loadError ? (
        <p className="text-sm text-red-600">{loadError}</p>
      ) : configs.length === 0 ? (
        <p className="text-sm text-gray-400 py-4 text-center">还没有配置，点击下方「新增配置」开始</p>
      ) : (
        <div className="space-y-3">
          {configs.map((config) => (
            editingId === config.id ? (
              <div key={config.id} className="rounded-lg border border-blue-300 bg-white p-5">
                <h4 className="text-sm font-medium text-gray-700 mb-4">编辑：{config.name}</h4>
                <ConfigForm
                  initial={{
                    name: config.name,
                    providerType: config.providerType,
                    model: config.model ?? '',
                    baseUrl: config.baseUrl ?? '',
                  }}
                  submitLabel="保存修改"
                  apiKeyRequired={false}
                  onSubmit={(data) => handleEdit(config.id, data)}
                  onCancel={() => setEditingId(null)}
                />
              </div>
            ) : (
              <ConfigCard
                key={config.id}
                config={config}
                onActivate={handleActivate}
                onDelete={handleDelete}
                onEdit={(id) => { setEditingId(id); setAddOpen(false) }}
              />
            )
          ))}
        </div>
      )}

      {/* Add form */}
      {addOpen ? (
        <div className="rounded-lg border border-gray-200 bg-white p-5 mt-2">
          <h4 className="text-sm font-medium text-gray-700 mb-4">新增配置</h4>
          <ConfigForm
            submitLabel="创建配置"
            apiKeyRequired={true}
            onSubmit={handleAdd}
            onCancel={() => setAddOpen(false)}
          />
        </div>
      ) : (
        <button
          onClick={() => { setAddOpen(true); setEditingId(null) }}
          className="w-full py-2.5 text-sm font-medium text-blue-600 border-2 border-dashed border-blue-200 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors"
        >
          + 新增配置
        </button>
      )}
    </div>
  )
}
