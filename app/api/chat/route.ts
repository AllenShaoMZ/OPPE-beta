import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { callLLM } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'

const messageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
})

const chatSchema = z.object({
  messages: z.array(messageSchema).min(1, '至少需要一条消息'),
})

const CHAT_SYSTEM_PROMPT = `你是一名专业的需求分析助手，帮助用户澄清和细化他们想要构建的工具需求。

你的工作方式：
1. 倾听用户的初步想法，提出 1-2 个澄清问题帮助用户想清楚需求
2. 根据用户的回答，进一步引导用户明确核心功能和使用场景
3. 当用户的需求足够清晰时，总结成一句完整的工具描述（格式：「帮我做一个[工具描述]」）

注意事项：
- 保持对话简洁，每次最多回复 3-4 句话
- 使用中文对话
- 当你认为需求已经足够清晰时，在回复末尾加上一行：「【建议描述】帮我做一个[完整工具描述]」
- 不要询问技术实现相关的问题，只关注用户的业务需求和使用场景`

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  const parsed = chatSchema.safeParse(body)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? '参数错误'
    return NextResponse.json({ error: message }, { status: 400 })
  }

  const userId = parseUserId(session)
  const activeConfig = await prisma.lLMConfig.findFirst({ where: { userId, isActive: true } })
  if (!activeConfig) {
    return NextResponse.json({ error: '请先在设置中配置并激活一个 LLM 配置' }, { status: 400 })
  }

  const providerType = activeConfig.providerType as ProviderType
  const { messages } = parsed.data

  // Build a single-turn prompt from conversation history
  const historyText = messages
    .slice(0, -1)
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content}`)
    .join('\n')
  const lastMessage = messages[messages.length - 1].content
  const prompt = historyText ? `${historyText}\n用户：${lastMessage}` : lastMessage

  try {
    const replyText = await callLLM({
      providerType,
      apiKey: decryptApiKey(activeConfig.apiKey),
      model: activeConfig.model,
      baseUrl: activeConfig.baseUrl,
      system: CHAT_SYSTEM_PROMPT,
      prompt,
      maxTokens: 4096,
    })

    let suggestedDescription: string | null = null
    const suggestMatch = replyText.match(/【建议描述】(.+)/)
    if (suggestMatch) {
      suggestedDescription = suggestMatch[1].trim()
    }

    return NextResponse.json({ message: replyText, suggestedDescription })
  } catch (err) {
    const message = err instanceof Error ? err.message : '调用 AI 失败'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
