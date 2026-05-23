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
  { id: 'custom',    name: '自定义',      type: 'anthropic', baseUrl: '',                                                             hint: 'Claude 中转站或其他 Anthropic 兼容端点' },
]

interface ModelConfigSectionProps {
  hasApiKey: boolean
  initialModel: string
  initialBaseUrl: string
  initialProviderType: ProviderType
}

// ── TOML helpers ─────────────────────────────────────────────────────────────

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface TomlParsed {
  model: string
  providerName: string
  baseUrl: string
}

function parseToml(toml: string): TomlParsed {
  const modelMatch = toml.match(/^model\s*=\s*"([^"]+)"/m)
  const provModel = modelMatch?.[1] ?? ''

  const providerMatch = toml.match(/^model_provider\s*=\s*"([^"]+)"/m)
  const providerName = providerMatch?.[1] ?? ''

  let baseUrl = ''
  if (providerName) {
    const sectionRe = new RegExp(
      `\\[model_providers\\.${escapeRegex(providerName)}\\][^\\[]*?base_url\\s*=\\s*"([^"]+)"`,
      's'
    )
    const sectionMatch = toml.match(sectionRe)
    baseUrl = sectionMatch?.[1] ?? ''
  }

  return { model: provModel, providerName, baseUrl }
}

function detectPreset(url: string): { presetId: string; type: ProviderType } {
  if (!url) return { presetId: 'anthropic', type: 'anthropic' }
  const matched = PRESETS.find((p) => p.baseUrl && url.startsWith(p.baseUrl.replace(/\/v1.*$/, '')))
  if (matched) return { presetId: matched.id, type: matched.type }
  // OpenAI-specific domains → openai type
  if (/openai\.com|groq\.com|deepseek\.com|moonshot\.cn|volces\.com|googleapis\.com/i.test(url)) {
    return { presetId: 'custom', type: 'openai' }
  }
  // Default: unknown relay → assume Anthropic format (most Claude relays are Anthropic-compatible)
  return { presetId: 'custom', type: 'anthropic' }
}

// ── OAuth token detection ─────────────────────────────────────────────────────

function isOAuthToken(key: string) {
  return /^sk-ant-oauth/i.test(key) || /^sk-ant-sid/i.test(key)
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ModelConfigSection({
  hasApiKey,
  initialModel,
  initialBaseUrl,
  initialProviderType,
}: ModelConfigSectionProps) {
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

  // Import section
  const [importOpen, setImportOpen] = useState(false)
  const [importTab, setImportTab] = useState<'claude-code' | 'codex'>('claude-code')
  // Claude Code tab
  const [ccJson, setCcJson] = useState('')
  // Codex tab
  const [codexToml, setCodexToml] = useState('')
  const [codexAuth, setCodexAuth] = useState('')
  // Shared feedback
  const [importError, setImportError] = useState('')
  const [importSuccess, setImportSuccess] = useState('')

  const ccTextareaRef = useRef<HTMLTextAreaElement>(null)

  function selectPreset(preset: Preset) {
    setSelectedPresetId(preset.id)
    setProviderType(preset.type)
    // Only overwrite baseUrl if preset has a concrete URL; Anthropic preset has empty URL,
    // so keep whatever the user already typed (e.g. a relay address)
    if (preset.baseUrl) {
      setBaseUrl(preset.baseUrl)
    }
  }

  function applyImportResult(result: { key?: string; url?: string; modelName?: string }) {
    const labels: string[] = []
    if (result.key) { setApiKey(result.key); labels.push('API Key ✓') }
    if (result.url !== undefined) {
      setBaseUrl(result.url)
      const { presetId, type } = detectPreset(result.url)
      setSelectedPresetId(presetId)
      setProviderType(type)
      labels.push('Base URL ✓')
    }
    if (result.modelName) { setModel(result.modelName); labels.push(`模型 (${result.modelName}) ✓`) }
    setImportSuccess(`已解析：${labels.join('  ')}`)
  }

  function parseCCImport() {
    setImportError('')
    setImportSuccess('')
    let parsed: unknown
    try {
      parsed = JSON.parse(ccJson)
    } catch {
      setImportError('JSON 格式有误，请检查')
      return
    }
    // Support CC Switch format: { "env": { "ANTHROPIC_AUTH_TOKEN": "...", ... } }
    // and flat format: { "apiKey": "...", "baseUrl": "..." }
    const env = (parsed as { env?: Record<string, string> }).env ?? {}
    const flat = parsed as Record<string, string>
    const key =
      env.ANTHROPIC_AUTH_TOKEN ??        // Claude Code / CC Switch primary key name
      env.ANTHROPIC_API_KEY ??           // legacy fallback
      env.OPENAI_API_KEY ??
      flat.apiKey ?? flat.api_key ?? ''
    const url =
      env.ANTHROPIC_BASE_URL ??
      env.OPENAI_BASE_URL ??
      flat.baseUrl ?? flat.base_url ?? ''
    const mdl =
      env.ANTHROPIC_MODEL ??
      env.ANTHROPIC_DEFAULT_SONNET_MODEL ??
      env.ANTHROPIC_DEFAULT_HAIKU_MODEL ??
      env.ANTHROPIC_DEFAULT_OPUS_MODEL ??
      flat.model ?? ''

    if (!key && !url && !mdl) {
      setImportError('未识别到 API Key、Base URL 或模型名，请确认 JSON 格式')
      return
    }
    applyImportResult({ key: key || undefined, url: url || undefined, modelName: mdl || undefined })
    // 只有直连官方且 key 看起来是 CLI token 时才给软提示
    if (key && isOAuthToken(key) && !url) {
      setImportSuccess((prev) => prev + '  ⚠️ 注意：未配置 Base URL 时请确保此 Key 是 Anthropic API Key 而非 CLI 会话令牌')
    }
  }

  function parseCodexImport() {
    setImportError('')
    setImportSuccess('')
    let key = ''
    let url = ''
    let mdl = ''

    // Parse auth.json
    if (codexAuth.trim()) {
      try {
        const authObj = JSON.parse(codexAuth) as Record<string, string>
        key =
          authObj.ANTHROPIC_AUTH_TOKEN ??
          authObj.ANTHROPIC_API_KEY ??
          authObj.OPENAI_API_KEY ?? ''
      } catch {
        setImportError('auth.json 格式有误，请检查')
        return
      }
    }

    // Parse config.toml
    if (codexToml.trim()) {
      const { model: tomlModel, baseUrl: tomlUrl } = parseToml(codexToml)
      if (tomlUrl) url = tomlUrl
      if (tomlModel) mdl = tomlModel
    }

    if (!key && !url && !mdl) {
      setImportError('未识别到任何配置，请检查两个文件内容')
      return
    }
    applyImportResult({ key: key || undefined, url: url || undefined, modelName: mdl || undefined })
    if (key && isOAuthToken(key) && !url) {
      setImportSuccess((prev) => prev + '  ⚠️ 注意：未配置 Base URL 时请确保此 Key 是 Anthropic API Key 而非 CLI 会话令牌')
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
        setApiKey('')
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }
    } finally {
      setSaveLoading(false)
    }
  }

  const currentPreset = PRESETS.find((p) => p.id === selectedPresetId)

  // 当前配置摘要（从 initialXxx props 读取，不受编辑中的表单值影响）
  const summaryPreset = PRESETS.find((p) => {
    if (initialProviderType === 'anthropic' && !initialBaseUrl) return p.id === 'anthropic'
    return p.baseUrl && p.baseUrl === initialBaseUrl
  }) ?? (initialBaseUrl ? null : PRESETS[0])
  const summaryProvider = summaryPreset?.name ?? '自定义'
  const summaryModel = initialModel || '（使用默认模型）'
  const summaryBaseUrl = initialBaseUrl || '（官方默认端点）'

  return (
    <div className="space-y-6">
      {/* 当前配置摘要 */}
      <div className="rounded-lg bg-gray-50 border border-gray-200 px-4 py-3 text-sm">
        <p className="text-xs font-medium text-gray-500 mb-2">当前生效配置</p>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span className="text-gray-700">
            <span className="text-gray-400">Provider：</span>{summaryProvider}
            <span className="ml-1 text-xs text-gray-400">({initialProviderType})</span>
          </span>
          <span className="text-gray-700">
            <span className="text-gray-400">模型：</span>
            <code className="font-mono text-xs">{summaryModel}</code>
          </span>
          <span className="text-gray-700 truncate max-w-xs">
            <span className="text-gray-400">Base URL：</span>
            <code className="font-mono text-xs">{summaryBaseUrl}</code>
          </span>
          <span className={`font-medium ${hasApiKey ? 'text-green-600' : 'text-red-500'}`}>
            API Key：{hasApiKey ? '已配置 ✓' : '未配置'}
          </span>
        </div>
        {!hasApiKey && (
          <p className="text-xs text-red-500 mt-1.5">未配置 API Key，规划和构建功能无法使用。</p>
        )}
      </div>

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
        {/* 自定义时显示 API 格式切换 */}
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
                : 'https://api.example.com/v1（注意末尾加 /v1）'
            }
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="text-xs text-gray-400 mt-1">
            Claude 格式中转站（如 freemodel、各类 Anthropic 代理）请选 <strong>Anthropic</strong> 并填入中转站地址；OpenAI/DeepSeek 兼容中转站选对应 Provider 或<strong>自定义</strong>。
          </p>
        </div>

        {/* 模型 + 获取模型按钮 */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">模型</label>
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <input
                type="text"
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
          {modelSuggestions.length > 0 && !fetchError && (
            <p className="text-xs text-green-600 mt-1">点击列表中的模型名选择，或直接在输入框修改</p>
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

      {/* 配置导入（可折叠） */}
      <div className="border-t border-gray-100 pt-5">
        <button
          type="button"
          onClick={() => {
            setImportOpen((v) => !v)
            setImportError('')
            setImportSuccess('')
          }}
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 font-medium"
        >
          <svg
            className={`w-4 h-4 transition-transform ${importOpen ? 'rotate-90' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          从 CC Switch / Codex 导入配置
        </button>

        {importOpen && (
          <div className="mt-3 max-w-lg">
            {/* 标签切换 */}
            <div className="flex border-b border-gray-200 mb-4">
              {(['claude-code', 'codex'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => { setImportTab(tab); setImportError(''); setImportSuccess('') }}
                  className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                    importTab === tab
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {tab === 'claude-code' ? 'Claude Code' : 'Codex'}
                </button>
              ))}
            </div>

            {importTab === 'claude-code' && (
              <div className="space-y-3">
                <p className="text-xs text-gray-500">
                  粘贴 <code className="bg-gray-100 px-1 rounded">~/.claude.json</code> 中的 projects 条目，或 CC Switch 导出的 JSON。
                  支持 <code className="bg-gray-100 px-1 rounded">ANTHROPIC_AUTH_TOKEN</code> 和 <code className="bg-gray-100 px-1 rounded">ANTHROPIC_BASE_URL</code> 字段。
                </p>
                <textarea
                  ref={ccTextareaRef}
                  value={ccJson}
                  onChange={(e) => setCcJson(e.target.value)}
                  rows={7}
                  placeholder={'{\n  "env": {\n    "ANTHROPIC_AUTH_TOKEN": "sk-ant-...",\n    "ANTHROPIC_BASE_URL": "https://...",\n    "ANTHROPIC_MODEL": "claude-sonnet-4-6"\n  }\n}'}
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={parseCCImport}
                    className="px-3 py-1.5 text-sm font-medium bg-gray-800 text-white rounded-lg hover:bg-gray-900 transition-colors"
                  >
                    解析并填入
                  </button>
                  {importError && <p className="text-xs text-red-500">{importError}</p>}
                  {importSuccess && <p className="text-xs text-green-600">{importSuccess}</p>}
                </div>
              </div>
            )}

            {importTab === 'codex' && (
              <div className="space-y-3">
                <p className="text-xs text-gray-500">
                  分别粘贴 Codex 的两个配置文件内容（<code className="bg-gray-100 px-1 rounded">config.toml</code> 和 <code className="bg-gray-100 px-1 rounded">auth.json</code>）。
                </p>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">config.toml</label>
                  <textarea
                    value={codexToml}
                    onChange={(e) => setCodexToml(e.target.value)}
                    rows={6}
                    placeholder={'model = "claude-sonnet-4-6"\nmodel_provider = "anthropic_api"\n\n[model_providers.anthropic_api]\nname = "Anthropic"\nbase_url = "https://api.anthropic.com"'}
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">auth.json</label>
                  <textarea
                    value={codexAuth}
                    onChange={(e) => setCodexAuth(e.target.value)}
                    rows={4}
                    placeholder={'{\n  "ANTHROPIC_AUTH_TOKEN": "sk-ant-..."\n}'}
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={parseCodexImport}
                    className="px-3 py-1.5 text-sm font-medium bg-gray-800 text-white rounded-lg hover:bg-gray-900 transition-colors"
                  >
                    解析并填入
                  </button>
                  {importError && <p className="text-xs text-red-500">{importError}</p>}
                  {importSuccess && <p className="text-xs text-green-600">{importSuccess}</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
