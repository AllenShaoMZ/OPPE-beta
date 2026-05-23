import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'

export type ProviderType = 'anthropic' | 'openai'

const DEFAULT_MODEL: Record<ProviderType, string> = {
  anthropic: 'claude-sonnet-4-6',
  openai: 'gpt-4o',
}

// OAuth/session tokens (freemodel fe_oa_*, Claude Code sk-ant-oauth*, sk-ant-sid*) require
// Authorization: Bearer, not x-api-key. Anthropic SDK uses authToken param for Bearer.
function isOAuthToken(key: string): boolean {
  return key.startsWith('fe_oa_') ||
    /^sk-ant-oauth/i.test(key) ||
    /^sk-ant-sid/i.test(key)
}

// For OpenAI-compatible providers, the baseURL must point to the versioned path.
// If the user entered just the domain (e.g. https://api.freemodel.dev), append /v1.
function normalizeBaseUrl(url: string | null | undefined, providerType: ProviderType): string | undefined {
  if (!url) return undefined
  if (providerType !== 'openai') return url
  try {
    const parsed = new URL(url)
    // Only append /v1 if the path is empty or just "/"
    if (parsed.pathname === '/' || parsed.pathname === '') {
      return url.replace(/\/$/, '') + '/v1'
    }
  } catch {
    // Not a valid URL, pass through as-is
  }
  return url
}

export async function callLLM(config: {
  providerType: ProviderType
  apiKey: string
  model?: string | null
  baseUrl?: string | null
  system: string
  prompt: string
  maxTokens: number
  signal?: AbortSignal
}): Promise<string> {
  const { providerType, apiKey, model, baseUrl, system, prompt, maxTokens, signal } = config
  const resolvedModel = model?.trim() || DEFAULT_MODEL[providerType]
  const resolvedBaseUrl = normalizeBaseUrl(baseUrl, providerType)

  if (providerType === 'anthropic') {
    const client = new Anthropic({
      // OAuth/session tokens (fe_oa_*, sk-ant-oauth*, sk-ant-sid*) need Bearer auth.
      // Standard API keys (sk-ant-api*) use x-api-key.
      ...(isOAuthToken(apiKey) ? { authToken: apiKey } : { apiKey }),
      ...(resolvedBaseUrl ? { baseURL: resolvedBaseUrl } : {}),
    })
    const msg = await client.messages.create(
      {
        model: resolvedModel,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: prompt }],
      },
      signal ? { signal } : undefined
    )
    const block = msg.content[0]
    if (block.type !== 'text') throw new Error('Unexpected Anthropic response type')
    return block.text
  }

  // openai-compatible
  const client = new OpenAI({
    apiKey,
    ...(resolvedBaseUrl ? { baseURL: resolvedBaseUrl } : {}),
  })
  const resp = await client.chat.completions.create(
    {
      model: resolvedModel,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    },
    signal ? { signal } : undefined
  )
  // Some proxies return error payloads with HTTP 200; surface the message directly
  const raw = resp as unknown as { type?: string; error?: { message?: string } }
  if (raw.type === 'error' && raw.error?.message) {
    throw new Error(raw.error.message)
  }
  const content = resp.choices?.[0]?.message?.content
  if (!content) throw new Error('Empty response from OpenAI-compatible API')
  return content
}
