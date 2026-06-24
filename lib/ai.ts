import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'

export type ProviderType = 'anthropic' | 'openai'

const DEFAULT_MODEL: Record<ProviderType, string> = {
  anthropic: 'claude-sonnet-4-6',
  openai: 'gpt-4o',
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

export type AgentErrorCode =
  | 'LLM_TIMEOUT'
  | 'LLM_RATE_LIMIT'
  | 'LLM_INSUFFICIENT_QUOTA'
  | 'LLM_MODEL_NOT_FOUND'
  | 'LLM_UNAUTHORIZED'
  | 'LLM_PROVIDER_ERROR'
  | 'LLM_TRUNCATED'
  | 'JSON_PARSE_FAILED'
  | 'FILE_WRITE_FAILED'
  | 'QA_FAILED'
  | 'UNKNOWN'

export class AgentError extends Error {
  constructor(
    public readonly code: AgentErrorCode,
    message: string,
    public readonly retryable: boolean = false
  ) {
    super(message)
    this.name = 'AgentError'
  }
}

export function classifyLLMError(err: unknown): AgentError {
  const msg = err instanceof Error ? err.message : String(err)
  const lower = msg.toLowerCase()

  if (err instanceof AgentError) return err

  // AbortSignal timeout / abort / cancel / terminated
  if (
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('timed out') ||
    lower.includes('terminated') ||
    (err instanceof Error && err.name === 'AbortError')
  ) {
    return new AgentError('LLM_TIMEOUT', `LLM 请求超时或中断：${msg}`, true)
  }
  // 用户主动取消
  if (lower.includes('cancel') || lower.includes('canceled') || lower.includes('cancelled')) {
    return new AgentError('LLM_TIMEOUT', `请求已取消：${msg}`, true)
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return new AgentError('LLM_RATE_LIMIT', `请求频率超限，请稍后重试：${msg}`, true)
  }
  if (
    lower.includes('insufficient_quota') ||
    lower.includes('quota') ||
    lower.includes('billing') ||
    lower.includes('credit') ||
    lower.includes('balance')
  ) {
    return new AgentError('LLM_INSUFFICIENT_QUOTA', `API 余额不足，请检查账户：${msg}`, false)
  }
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('invalid api key') || lower.includes('authentication')) {
    return new AgentError('LLM_UNAUTHORIZED', `API Key 无效或已过期：${msg}`, false)
  }
  if (lower.includes('404') || lower.includes('model_not_found') || lower.includes('no such model') || lower.includes('does not exist')) {
    return new AgentError('LLM_MODEL_NOT_FOUND', `模型不存在，请检查模型名称：${msg}`, false)
  }
  if (lower.includes('500') || lower.includes('502') || lower.includes('503') || lower.includes('overloaded') || lower.includes('server error')) {
    return new AgentError('LLM_PROVIDER_ERROR', `Provider 服务异常，请稍后重试：${msg}`, true)
  }

  return new AgentError('UNKNOWN', msg, false)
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

  try {
    if (providerType === 'anthropic') {
      const client = new Anthropic({
        apiKey,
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
      const block = msg.content.find((b) => b.type === 'text')
      if (!block || block.type !== 'text') throw new Error('Unexpected Anthropic response type')
      if (msg.stop_reason === 'max_tokens') {
        throw new AgentError('LLM_TRUNCATED', `输出被截断（max_tokens=${maxTokens} 不够），请增大 maxTokens 或精简输入`, true)
      }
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
    const finishReason = resp.choices?.[0]?.finish_reason
    if (finishReason === 'length') {
      throw new AgentError('LLM_TRUNCATED', `输出被截断（max_tokens=${maxTokens} 不够），请增大 maxTokens 或精简输入`, true)
    }
    return content
  } catch (err) {
    throw classifyLLMError(err)
  }
}
