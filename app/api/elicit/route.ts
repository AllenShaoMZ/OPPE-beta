import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { callLLM, AgentError } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'
import { z } from 'zod'
import type { ElicitResponse, ElicitRound } from '@/types'

const ELICITOR_SYSTEM_PROMPT = `你是 OPPE 的需求收集 Agent（Elicitor）。你的目标是通过 1-3 轮简短问答，把用户模糊的工具想法提炼成一份完整、可执行的需求描述，用于驱动后续 Planner Agent 生成功能列表。

## 输入

你会收到：
- 用户的初始工具描述（可能很简短）
- 已完成的问答轮次（包含你之前提的问题和用户的答案）

## 何时继续提问（status: "needs_more"）

以下任意一点不明确时继续提问：
- 目标用户（谁在用？个人/小团队/多部门？）
- 核心数据（工具记录什么？主要字段是什么？）
- 主要操作（除基本增删改查外有何特殊需求？）
- 访问权限（个人私有/团队共享/公开访问？）

## 何时直接完成（status: "complete"）

- 以上四点均已有基本轮廓
- 或已进行 3 轮问答（第 3 轮必须输出 complete）

## 提问质量要求

- 每轮最多 3 个问题，只针对最关键的信息缺口
- 不重复已有答案的问题
- 每个问题给 3-4 个预设选项，覆盖主流场景，选项简洁（8 字以内、互斥）
- multi_select 仅在用户可能需要多选时设为 true（例如"需要哪些字段"）

## 输出格式

只输出 JSON，不含 markdown 代码块标记。

needs_more 时：
{
  "status": "needs_more",
  "summary_so_far": "一句话摘要当前已了解内容（20字以内）",
  "questions": [
    {
      "id": "q1",
      "text": "问题文字（20字以内）",
      "multi_select": false,
      "options": ["选项A", "选项B", "选项C"],
      "has_other": true
    }
  ]
}

complete 时：
{
  "status": "complete",
  "summary_so_far": "一句话摘要",
  "structured_requirements": "完整需求描述（200-500字），分段描述：工具目标、目标用户、核心数据实体与字段、主要功能列表、访问权限模式、特殊约束或要求。格式为自然语言段落，直接作为 Planner Agent 的输入。"
}`

const questionSchema = z.object({
  id: z.string(),
  text: z.string(),
  multi_select: z.boolean(),
  options: z.array(z.string()),
  has_other: z.boolean(),
})

const answerSchema = z.object({
  question_id: z.string(),
  selected: z.array(z.string()),
  other_text: z.string().optional(),
})

const roundSchema = z.object({
  questions: z.array(questionSchema),
  answers: z.array(answerSchema),
})

const requestSchema = z.object({
  initial_description: z.string().min(1).max(2000),
  rounds: z.array(roundSchema).max(3),
})

function buildPrompt(initialDescription: string, rounds: ElicitRound[]): string {
  const lines: string[] = [`用户的初始描述：${initialDescription}`]

  if (rounds.length === 0) {
    lines.push('\n这是第一轮，请生成 1-3 个最关键的问题。')
  } else {
    lines.push('\n已完成的问答轮次：')
    rounds.forEach((round, i) => {
      lines.push(`\n【第 ${i + 1} 轮】`)
      round.answers.forEach((ans) => {
        const q = round.questions.find((q) => q.id === ans.question_id)
        if (!q) return
        const selected = [
          ...ans.selected.filter((s) => s !== '__other__'),
          ...(ans.other_text ? [`其他：${ans.other_text}`] : []),
        ]
        lines.push(`Q: ${q.text}`)
        lines.push(`A: ${selected.length ? selected.join('、') : '（未作答）'}`)
      })
    })

    if (rounds.length >= 3) {
      lines.push('\n已进行 3 轮（上限），你必须输出 status: "complete"。')
    } else {
      lines.push(`\n已进行 ${rounds.length} 轮，还可追问 ${3 - rounds.length} 轮。若信息已充足请直接 complete。`)
    }
  }

  return lines.join('\n')
}

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = parseUserId(session)

  const body = await req.json()
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  const { initial_description, rounds } = parsed.data

  const activeConfig = await prisma.lLMConfig.findFirst({ where: { userId, isActive: true } })
  if (!activeConfig) {
    return NextResponse.json({ error: '请先在设置中配置并激活一个 LLM 配置' }, { status: 400 })
  }

  try {
    const raw = await callLLM({
      providerType: activeConfig.providerType as ProviderType,
      apiKey: decryptApiKey(activeConfig.apiKey),
      model: activeConfig.model,
      baseUrl: activeConfig.baseUrl,
      system: ELICITOR_SYSTEM_PROMPT,
      prompt: buildPrompt(initial_description, rounds),
      maxTokens: 4096,
      signal: AbortSignal.timeout(30_000),
    })

    const jsonText = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()

    const result = JSON.parse(jsonText) as ElicitResponse
    return NextResponse.json(result)
  } catch (err) {
    const isAgent = err instanceof AgentError
    const message = err instanceof Error ? err.message : 'Unknown error'
    const code = isAgent ? err.code : 'UNKNOWN'
    return NextResponse.json({ error: message, code }, { status: 500 })
  }
}
