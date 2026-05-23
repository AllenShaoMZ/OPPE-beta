import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { callLLM } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { BUILDER_SYSTEM_PROMPT, QA_SYSTEM_PROMPT } from '@/lib/prompts'

interface RouteParams {
  params: Promise<{ id: string; featureId: string }>
}

interface BuilderOutput {
  plan: string
  selfAssessment: {
    criteria_results: Array<{ criterion: string; result: string; note?: string }>
    notes: string
  }
}

interface QAOutput {
  criteria_results: Array<{ criterion: string; result: string; reason: string }>
  scores: { functional: number; data_correctness: number; ux: number; visual: number }
  passes: boolean
  reason: string
}

function stripFences(raw: string) {
  return raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
}

// POST /api/projects/[id]/features/[featureId]/retry
export async function POST(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id, featureId } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: '无效的项目 ID' }, { status: 400 })
  }

  const userId = parseInt(session.user.id as string, 10)

  const [project, userRecord] = await Promise.all([
    prisma.project.findFirst({ where: { id: projectId, userId } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { anthropicApiKey: true, anthropicModel: true, anthropicBaseUrl: true, aiProviderType: true },
    }),
  ])

  if (!project) return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  if (!userRecord?.anthropicApiKey) {
    return NextResponse.json({ error: '请先在设置中填写 API Key' }, { status: 400 })
  }

  const feature = await prisma.feature.findFirst({
    where: { projectId, featureId },
  })
  if (!feature) return NextResponse.json({ error: '功能不存在' }, { status: 404 })
  if (feature.passes) return NextResponse.json({ error: '该功能已通过验证，无需重试' }, { status: 400 })

  const providerType = (userRecord.aiProviderType ?? 'anthropic') as ProviderType
  const criteria = JSON.parse(feature.acceptanceCriteria ?? '[]') as string[]
  const steps = JSON.parse(feature.steps ?? '[]') as string[]

  // 上次 QA 失败原因（作为 Builder 重试提示）
  let prevQAReason = ''
  try {
    const prevQA = JSON.parse(feature.qaReport ?? '{}') as { reason?: string }
    prevQAReason = prevQA.reason ?? ''
  } catch {}

  const builderPrompt = [
    `工具名称：${project.name}`,
    ``,
    `功能描述：${feature.description}`,
    ``,
    `操作步骤：`,
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ...(prevQAReason ? [``, `上次 QA 失败原因（本次需要针对性改进）：`, prevQAReason] : []),
  ].join('\n')

  // Builder LLM call
  let builderOutput: BuilderOutput
  try {
    const raw = await callLLM({
      providerType,
      apiKey: userRecord.anthropicApiKey!,
      model: userRecord.anthropicModel,
      baseUrl: userRecord.anthropicBaseUrl,
      system: BUILDER_SYSTEM_PROMPT,
      prompt: builderPrompt,
      maxTokens: 1024,
    })
    builderOutput = JSON.parse(stripFences(raw)) as BuilderOutput
  } catch {
    builderOutput = { plan: '实现方案解析失败', selfAssessment: { criteria_results: [], notes: '' } }
  }

  // QA LLM call
  const qaPrompt = [
    `功能描述：${feature.description}`,
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ``,
    `Builder 的实现方案：`,
    builderOutput.plan,
  ].join('\n')

  let qaOutput: QAOutput
  try {
    const raw = await callLLM({
      providerType,
      apiKey: userRecord.anthropicApiKey!,
      model: userRecord.anthropicModel,
      baseUrl: userRecord.anthropicBaseUrl,
      system: QA_SYSTEM_PROMPT,
      prompt: qaPrompt,
      maxTokens: 1024,
    })
    qaOutput = JSON.parse(stripFences(raw)) as QAOutput
  } catch {
    qaOutput = {
      criteria_results: [],
      scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 },
      passes: false,
      reason: 'QA 评估解析失败',
    }
  }

  const updated = await prisma.feature.update({
    where: { id: feature.id },
    data: {
      buildReport: JSON.stringify(builderOutput),
      qaReport: JSON.stringify(qaOutput),
      passes: qaOutput.passes,
    },
  })

  return NextResponse.json({
    passes: updated.passes,
    scores: qaOutput.scores,
    reason: qaOutput.reason,
    plan: builderOutput.plan,
  })
}
