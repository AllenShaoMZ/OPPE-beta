import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sseEvent } from '@/lib/sse'
import { callLLM } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { BUILDER_SYSTEM_PROMPT, QA_SYSTEM_PROMPT } from '@/lib/prompts'
import type { ToolSchema, BuilderSelfAssessment } from '@/types'

interface RouteParams {
  params: Promise<{ id: string }>
}

interface BuilderOutput {
  plan: string
  selfAssessment: BuilderSelfAssessment
}

interface QAScores {
  functional: number
  data_correctness: number
  ux: number
  visual: number
}

interface QAOutput {
  criteria_results: Array<{ criterion: string; result: string; reason: string }>
  scores: QAScores
  passes: boolean
  reason: string
}

const SCHEMA_BUILDER_PROMPT = `你是一个数据建模专家。用户会给你一个工具名称和已实现的功能列表，你需要为该工具设计一个数据录入 Schema。

规则：
1. 只输出 JSON，不含任何 markdown 代码块标记或额外文字
2. fields 数量 3-6 个，类型只能是：text / number / date / datetime / select / textarea
3. number 类型必须加 unit 字段（如 "元" "ml" "kg" "分钟"）
4. select 类型必须加 options 数组（每个含 value 和 label）
5. stats 必须包含一个 count 类型，以及所有 number 字段各对应一个 sum 类型
6. primaryField 指向最能识别一条记录的字段 key（通常是名称/标题类字段）
7. 所有 label、placeholder、options.label 使用中文

输出格式：
{
  "title": "工具中文名称",
  "description": "一句话描述这个工具用来记录什么",
  "primaryField": "某个字段的 key",
  "fields": [
    { "key": "name", "label": "名称", "type": "text", "required": true, "placeholder": "请输入名称" }
  ],
  "stats": [
    { "type": "count", "label": "记录总数" },
    { "type": "sum", "fieldKey": "amount", "label": "总金额" }
  ]
}`

function stripFences(raw: string): string {
  return raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
}

function buildBuilderPrompt(
  feature: { description: string; steps: string },
  criteria: string[],
  toolName: string,
  prevQAReason?: string
): string {
  const steps = JSON.parse(feature.steps) as string[]
  return [
    `工具名称：${toolName}`,
    ``,
    `功能描述：${feature.description}`,
    ``,
    `操作步骤：`,
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ...(prevQAReason ? [``, `上次 QA 失败原因（本次需针对性改进）：`, prevQAReason] : []),
  ].join('\n')
}

function buildQAPrompt(
  feature: { description: string },
  criteria: string[],
  builderPlan: string
): string {
  return [
    `功能描述：${feature.description}`,
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ``,
    `Builder 的实现方案：`,
    builderPlan,
  ].join('\n')
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return new Response(JSON.stringify({ error: 'Invalid project id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const userId = parseInt(session.user.id as string, 10)

  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { anthropicApiKey: true, anthropicModel: true, anthropicBaseUrl: true, aiProviderType: true },
  })
  if (!userRecord?.anthropicApiKey) {
    return new Response(JSON.stringify({ error: '请先在设置中填写 API Key' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const providerType = (userRecord.aiProviderType ?? 'anthropic') as ProviderType

  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: {
      features: { orderBy: { priority: 'asc' } },
    },
  })

  if (!project) {
    return new Response(JSON.stringify({ error: 'Project not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (project.status !== 'building') {
    return new Response(
      JSON.stringify({
        error: `Project status is '${project.status}', must be 'building' to stream progress`,
      }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const features = project.features
  const passedFeatureIds = new Set<number>()
  const MAX_ROUNDS = 3

  const stream = new ReadableStream({
    async start(controller) {
      function push(chunk: string) {
        controller.enqueue(new TextEncoder().encode(chunk))
      }

      try {
        for (const feature of features) {
          const criteria = JSON.parse(feature.acceptanceCriteria ?? '[]') as string[]
          let prevQAReason = ''
          let finalBuilderOutput: BuilderOutput | null = null
          let finalQAOutput: QAOutput | null = null

          for (let round = 1; round <= MAX_ROUNDS; round++) {
            // ── Builder ────────────────────────────────────────────────
            push(sseEvent({ type: 'builder_start', feature_id: feature.featureId, description: feature.description, round }))

            let builderOutput: BuilderOutput
            try {
              const raw = await callLLM({
                providerType,
                apiKey: userRecord.anthropicApiKey!,
                model: userRecord.anthropicModel,
                baseUrl: userRecord.anthropicBaseUrl,
                system: BUILDER_SYSTEM_PROMPT,
                prompt: buildBuilderPrompt(feature, criteria, project.name, prevQAReason || undefined),
                maxTokens: 1024,
              })
              builderOutput = JSON.parse(stripFences(raw)) as BuilderOutput
            } catch {
              builderOutput = {
                plan: '实现方案解析失败，将使用默认方案继续',
                selfAssessment: { criteria_results: [], notes: '' },
              }
            }

            push(sseEvent({
              type: 'builder_result',
              feature_id: feature.featureId,
              report: builderOutput.plan,
              selfAssessment: builderOutput.selfAssessment,
              round,
            }))

            // ── QA ──────────────────────────────────────────────────────
            push(sseEvent({ type: 'qa_start', feature_id: feature.featureId, description: feature.description, round }))

            let qaOutput: QAOutput
            try {
              const raw = await callLLM({
                providerType,
                apiKey: userRecord.anthropicApiKey!,
                model: userRecord.anthropicModel,
                baseUrl: userRecord.anthropicBaseUrl,
                system: QA_SYSTEM_PROMPT,
                prompt: buildQAPrompt(feature, criteria, builderOutput.plan),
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

            finalBuilderOutput = builderOutput
            finalQAOutput = qaOutput

            if (qaOutput.passes) break

            // QA 未通过且还有剩余轮次 → 发送重试事件
            if (round < MAX_ROUNDS) {
              prevQAReason = qaOutput.reason
              push(sseEvent({
                type: 'qa_fail_retry',
                feature_id: feature.featureId,
                round,
                reason: qaOutput.reason,
                scores: qaOutput.scores,
              }))
            }
          }

          // 保存最终结果
          const passes = finalQAOutput!.passes
          await prisma.feature.update({
            where: { id: feature.id },
            data: {
              buildReport: JSON.stringify(finalBuilderOutput),
              qaReport: JSON.stringify(finalQAOutput),
              passes,
            },
          })
          if (passes) passedFeatureIds.add(feature.id)

          push(sseEvent({
            type: 'qa_result',
            feature_id: feature.featureId,
            passes,
            description: feature.description,
            errorMessage: passes ? undefined : finalQAOutput!.reason,
            scores: finalQAOutput!.scores,
          }))
        }

        push(sseEvent({ type: 'done', feature_id: 'all' }))

        await prisma.project.update({
          where: { id: projectId },
          data: { status: 'completed' },
        })

        const latestLog = await prisma.buildLog.findFirst({
          where: { projectId },
          orderBy: { createdAt: 'desc' },
        })
        if (latestLog) {
          await prisma.buildLog.update({
            where: { id: latestLog.id },
            data: {
              status: 'completed',
              notes: `构建完成，共验证 ${features.length} 个功能`,
            },
          })
        }

        // 后台生成 ToolSchema
        try {
          const passedFeatures = features.filter((f) => passedFeatureIds.has(f.id))
          const featuresText = passedFeatures.map((f) => `- ${f.description}`).join('\n')
          const raw = await callLLM({
            providerType,
            apiKey: userRecord.anthropicApiKey!,
            model: userRecord.anthropicModel,
            baseUrl: userRecord.anthropicBaseUrl,
            system: SCHEMA_BUILDER_PROMPT,
            prompt: `工具名称：${project.name}\n已实现的功能：\n${featuresText}`,
            maxTokens: 2048,
          })
          const clean = stripFences(raw)
          const parsed = JSON.parse(clean) as ToolSchema
          await prisma.toolSchema.upsert({
            where: { projectId },
            create: { projectId, schema: JSON.stringify(parsed) },
            update: { schema: JSON.stringify(parsed) },
          })
        } catch {
          // schema 生成失败不阻断构建流程
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : '未知错误'
        push(sseEvent({ type: 'error', message }))
        try {
          await prisma.project.update({
            where: { id: projectId },
            data: { status: 'failed' },
          })
        } catch {
          // 状态回写失败不阻断响应
        }
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
