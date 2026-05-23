'use client'

import { useState, useRef } from 'react'

type ProviderType = 'anthropic' | 'openai'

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
  { id: 'deepseek',  name: 'DeepSeek',   type: 'openai',    baseUrl: 'https://api.deepseek.com/v1',                                  hint: 'deepseek-chat / deepseek-reasoner' },
  { id: 'moonshot',  name: 'Kimi',       type: 'openai',    baseUrl: 'https://api.moonshot.cn/v1',                                   hint: 'moonshot-v1-8k 等' },
  { id: 'gemini',    name: 'Gemini',     type: 'openai',    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',      hint: 'gemini-2.0-flash 等' },
  { id: 'groq',      name: 'Groq',       type: 'openai',    baseUrl: 'https://api.groq.com/openai/v1',                               hint: '超高速推理' },
  { id: 'doubao',    name: '豆包',        type: 'openai',    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',                     hint: 'ByteDance' },
  { id: 'custom',    name: '自定义',      type: 'openai',    baseUrl: '',                                                             hint: '任意 OpenAI 兼容端点' },
]

interface ModelConfigSectionProps {
  hasApiKey: boolean
  initialModel: string
  initialBaseUrl: string
  initialProviderType: ProviderType
}

export default function ModelConfigSection({
  hasApiKey,
  initialModel,
  initialBaseUrl,
  initialProviderType,
}: ModelConfigSectionProps) {
  // 当前选中的预设 id（根据 initialBaseUrl 反查）
  const matchedPreset = PRESETS.find((p) => p.baseUrl && p.baseUrl === initialBaseUrl) ?? PRESETS[0]
  const [selectedPresetId, setSelectedPresetId] = useState(
    initialProviderType !== 'anthropic' && initialBaseUrl
      ? (PRESETS.find((p) => p.baseUrl === initialBaseUrl)?.id ?? 'custom')
      : initialProviderType === 'anthropic'
      ? 'anthropic'
      : 'custom'
  )
  const [providerType, setProviderType] = useState<ProviderType>(initialProviderType)
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(initialModel)
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl)
  const [currentHasKey, setCurrentHasKey] = useState(hasApiKey)

  const [modelSuggestions, setModelSuggestions] = useState<string[]>([])
  const [fetchingModels, setFetchingModels] = useState(false)
  const [fetchError, setFetchError] = useState('')

  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saveLoading, setSaveLoading] = useState(false)

  // JSON 导入
  const [jsonImportOpen, setJsonImportOpen] = useState(false)
  const [jsonText, setJsonText] = useState('')
  const [jsonError, setJsonError] = useState('')
  const [jsonSuccess, setJsonSuccess] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function selectPreset(preset: Preset) {
    setSelectedPresetId(preset.id)
    setProviderType(preset.type)
    if (preset.id !== 'custom') {
      setBaseUrl(preset.baseUrl)
    }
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

  function parseJsonImport() {
    setJsonError('')
    setJsonSuccess('')
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch {
      setJsonError('JSON 格式有误，请检查')
      return
    }
    // Support CC Switch format: { "env": { "ANTHROPIC_API_KEY": "...", "ANTHROPIC_BASE_URL": "..." } }
    // or flat format: { "apiKey": "...", "baseUrl": "..." }
    const env = (parsed as { env?: Record<string, string> }).env
    const flat = parsed as Record<string, string>
    const key = env?.ANTHROPIC_API_KEY ?? env?.OPENAI_API_KEY ?? flat.apiKey ?? flat.api_key ?? ''
    const url = env?.ANTHROPIC_BASE_URL ?? env?.OPENAI_BASE_URL ?? flat.baseUrl ?? flat.base_url ?? ''

    if (!key && !url) {
      setJsonError('未识别到 API Key 或 Base URL，请确认 JSON 格式')
      return
    }

    if (key) setApiKey(key)
    if (url) {
      setBaseUrl(url)
      const matchedP = PRESETS.find((p) => p.baseUrl && url.startsWith(p.baseUrl.replace(/\/v1.*$/, '')))
      if (matchedP) {
        setSelectedPresetId(matchedP.id)
        setProviderType(matchedP.type)
      } else {
        setSelectedPresetId('custom')
        setProviderType('openai')
      }
    }
    setJsonSuccess(`已解析：${key ? 'API Key ✓' : ''}${url ? ' Base URL ✓' : ''}`)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaveError('')
    setSaveLoading(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: 'model',
          aiProviderType: providerType,
          anthropicApiKey: apiKey,
          anthropicModel: model,
          anthropicBaseUrl: baseUrl,
        }),
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) {
        setSaveError(data.error ?? '保存失败')
      } else {
        if (apiKey.trim()) setCurrentHasKey(true)
        if (!apiKey.trim() && apiKey === '') {/* no change to hasKey */}
        setApiKey('')
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }
    } finally {
      setSaveLoading(false)
    }
  }

  const currentPreset = PRESETS.find((p) => p.id === selectedPresetId)

  return (
    <div className="space-y-6">
      {/* Provider 预设选择 */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-2">选择 Provider</label>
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
      </div>

      <form onSubmit={save} className="space-y-4 max-w-lg">
        {/* API Key */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <label className="text-xs font-medium text-gray-600">API Key</label>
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
            placeholder={currentHasKey ? '输入新 Key 以替换，留空保留当前' : 'sk-...'}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
          />
          <p className="text-xs text-gray-400 mt-1">提交空值将清除已保存的 Key</p>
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
                : '请输入 API 端点'
            }
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* 模型 + 获取模型按钮 */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">模型</label>
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <input
                type="text"
                list="model-suggestions"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={
                  selectedPresetId === 'anthropic'
                    ? 'claude-sonnet-4-6（默认）'
                    : selectedPresetId === 'deepseek'
                    ? 'deepseek-chat'
                    : selectedPresetId === 'moonshot'
                    ? 'moonshot-v1-8k'
                    : selectedPresetId === 'gemini'
                    ? 'gemini-2.0-flash'
                    : 'gpt-4o（默认）'
                }
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {modelSuggestions.length > 0 && (
                <datalist id="model-suggestions">
                  {modelSuggestions.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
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
          {modelSuggestions.length > 0 && !fetchError && (
            <p className="text-xs text-green-600 mt-1">已获取 {modelSuggestions.length} 个可用模型，在上方输入框选择</p>
          )}
        </div>

        {saveError && <p className="text-xs text-red-600">{saveError}</p>}

        <button
          type="submit"
          disabled={saveLoading}
          className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {saved ? '已保存 ✓' : saveLoading ? '保存中...' : '保存'}
        </button>
      </form>

      {/* JSON 导入（可折叠） */}
      <div className="border-t border-gray-100 pt-5">
        <button
          type="button"
          onClick={() => setJsonImportOpen((v) => !v)}
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 font-medium"
        >
          <svg
            className={`w-4 h-4 transition-transform ${jsonImportOpen ? 'rotate-90' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          从 CC Switch JSON 导入
        </button>

        {jsonImportOpen && (
          <div className="mt-3 space-y-3">
            <p className="text-xs text-gray-500">
              粘贴从 CC Switch 导出的 JSON（支持 <code className="bg-gray-100 px-1 rounded">&#123;"env"&#58;&#123;"ANTHROPIC_API_KEY":"..."&#125;&#125;</code> 格式）
            </p>
            <textarea
              ref={textareaRef}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              rows={6}
              placeholder={'{\n  "env": {\n    "ANTHROPIC_API_KEY": "sk-ant-...",\n    "ANTHROPIC_BASE_URL": "https://..."\n  }\n}'}
              className="w-full max-w-lg px-3 py-2 text-xs font-mono border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={parseJsonImport}
                className="px-3 py-1.5 text-sm font-medium bg-gray-800 text-white rounded-lg hover:bg-gray-900 transition-colors"
              >
                解析并填入
              </button>
              {jsonError && <p className="text-xs text-red-500">{jsonError}</p>}
              {jsonSuccess && <p className="text-xs text-green-600">{jsonSuccess}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
