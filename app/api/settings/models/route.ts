import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import OpenAI from 'openai'

const ANTHROPIC_STATIC_MODELS = [
  'claude-opus-4-7',
  'claude-sonnet-4-6',
  'claude-haiku-4-5',
  'claude-3-5-sonnet-20241022',
  'claude-3-5-haiku-20241022',
  'claude-3-opus-20240229',
]

const schema = z.object({
  providerType: z.enum(['anthropic', 'openai']),
  apiKey: z.string(),
  baseUrl: z.string().optional(),
})

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  let { providerType, apiKey, baseUrl } = parsed.data

  // If caller sent a placeholder, use the saved key from DB
  if (!apiKey || apiKey === '__use_saved__') {
    const userId = parseInt(session.user.id as string, 10)
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { anthropicApiKey: true, anthropicBaseUrl: true },
    })
    if (!user?.anthropicApiKey) {
      return NextResponse.json({ error: '请先保存 API Key 后再获取模型列表' }, { status: 400 })
    }
    apiKey = user.anthropicApiKey
    if (!baseUrl) baseUrl = user.anthropicBaseUrl ?? undefined
  }

  if (providerType === 'anthropic') {
    return NextResponse.json({ models: ANTHROPIC_STATIC_MODELS })
  }

  // openai-compatible: call /models endpoint
  try {
    const client = new OpenAI({
      apiKey,
      ...(baseUrl ? { baseURL: baseUrl } : {}),
    })
    const list = await client.models.list()
    const models = list.data
      .map((m) => m.id)
      .filter(
        (id) =>
          !id.startsWith('text-embedding') &&
          !id.startsWith('whisper') &&
          !id.startsWith('tts') &&
          !id.startsWith('dall-e')
      )
      .sort()
    return NextResponse.json({ models })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch models'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
