import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'

export type ProviderType = 'anthropic' | 'openai'

const DEFAULT_MODEL: Record<ProviderType, string> = {
  anthropic: 'claude-sonnet-4-6',
  openai: 'gpt-4o',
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

  if (providerType === 'anthropic') {
    const client = new Anthropic({
      apiKey,
      ...(baseUrl ? { baseURL: baseUrl } : {}),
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
    ...(baseUrl ? { baseURL: baseUrl } : {}),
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
  const content = resp.choices[0]?.message?.content
  if (!content) throw new Error('Empty response from OpenAI-compatible API')
  return content
}
