import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { anthropic, ANTHROPIC_MODEL } from '@/lib/anthropic'

// 单条对话消息的 schema
const messageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
})

// 请求体 schema：多轮对话历史
const chatSchema = z.object({
  messages: z.array(messageSchema).min(1, '至少需要一条消息'),
})

// POST /api/chat — 多轮对话细化需求（Feature 022）
// system prompt 是需求分析助手，帮用户澄清工具需求，最终输出完整的工具描述
export async function POST(request: NextRequest) {
  // session 验证
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // 解析请求体
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  // zod 校验
  const parsed = chatSchema.safeParse(body)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? '参数错误'
    return NextResponse.json({ error: message }, { status: 400 })
  }

  const { messages } = parsed.data

  try {
    // 调用 Anthropic API 进行多轮对话
    const response = await anthropic.messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: 1024,
      system: `你是一名专业的需求分析助手，帮助用户澄清和细化他们想要构建的工具需求。

你的工作方式：
1. 倾听用户的初步想法，提出 1-2 个澄清问题帮助用户想清楚需求
2. 根据用户的回答，进一步引导用户明确核心功能和使用场景
3. 当用户的需求足够清晰时，总结成一句完整的工具描述（格式：「帮我做一个[工具描述]」）

注意事项：
- 保持对话简洁，每次最多回复 3-4 句话
- 使用中文对话
- 当你认为需求已经足够清晰时，在回复末尾加上一行：「【建议描述】帮我做一个[完整工具描述]」
- 不要询问技术实现相关的问题，只关注用户的业务需求和使用场景`,
      messages: messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
      })),
    })

    // 提取回复文本
    const assistantMessage = response.content[0]
    if (assistantMessage.type !== 'text') {
      return NextResponse.json({ error: '无法获取 AI 回复' }, { status: 500 })
    }

    const replyText = assistantMessage.text

    // 尝试提取建议描述（如果 AI 给出了「【建议描述】」标记）
    let suggestedDescription: string | null = null
    const suggestMatch = replyText.match(/【建议描述】(.+)/)
    if (suggestMatch) {
      suggestedDescription = suggestMatch[1].trim()
    }

    return NextResponse.json({
      message: replyText,
      suggestedDescription,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : '调用 AI 失败'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
