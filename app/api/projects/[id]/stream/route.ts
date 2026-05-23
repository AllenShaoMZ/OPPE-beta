import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sseEvent } from '@/lib/sse'
import { createAnthropicClient } from '@/lib/anthropic'
import type { ToolSchema } from '@/types'

interface RouteParams {
  params: Promise<{ id: string }>
}

const SIMULATE_RANDOM_FAILURES = process.env.SIMULATE_RANDOM_FAILURES === 'true'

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
const QA_FAIL_MESSAGES = [
  '功能实现不完整：缺少数据持久化逻辑，记录未能保存至数据库',
  '界面验证缺失：未处理空值输入边界情况，可能导致运行时错误',
  '接口响应格式不符合预期：缺少必要的 id 字段',
  '业务逻辑错误：状态转换条件判断有误，导致流程卡死',
  '性能问题：列表渲染未做分页处理，数据量大时页面卡顿',
]

export async function GET(request: NextRequest, { params }: RouteParams) {
  // session 验证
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

  // userId 所有权校验
  const userId = parseInt(session.user.id as string, 10)

  // 检查用户是否已配置 Anthropic API Key
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { anthropicApiKey: true, anthropicModel: true, anthropicBaseUrl: true },
  })
  if (!userRecord?.anthropicApiKey) {
    return new Response(JSON.stringify({ error: '请先在设置中填写 API Key' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const { client: anthropic, model: ANTHROPIC_MODEL } = createAnthropicClient({
    apiKey: userRecord.anthropicApiKey,
    model: userRecord.anthropicModel,
    baseUrl: userRecord.anthropicBaseUrl,
  })

  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: {
      features: {
        orderBy: { priority: 'asc' },
      },
    },
  })

  if (!project) {
    return new Response(JSON.stringify({ error: 'Project not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // 检查 project.status 必须为 'building'
  if (project.status !== 'building') {
    return new Response(
      JSON.stringify({
        error: `Project status is '${project.status}', must be 'building' to stream progress`,
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  }

  const features = project.features
  const passedFeatureIds = new Set<number>()

  // 创建 ReadableStream 推送 SSE 进度
  const stream = new ReadableStream({
    async start(controller) {
      // 辅助函数：向客户端推送一条 SSE 消息
      function push(chunk: string) {
        controller.enqueue(new TextEncoder().encode(chunk))
      }

      // 辅助函数：等待指定毫秒
      function delay(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms))
      }

      try {
        // 逐条推送 feature 进度，每条含 Builder 构建 + QA 验证模拟
        for (const feature of features) {
          // 1. 推送 Builder 构建进度
          push(sseEvent({ type: 'progress', message: `正在实现：${feature.description}` }))
          // 2. 等待 1 秒（模拟构建时间）
          await delay(1000)

          // 3. 推送 QA 开始验证
          push(sseEvent({ type: 'qa_start', feature_id: feature.featureId, description: feature.description }))
          // 4. 等待 500ms（模拟 QA 验证时间）
          await delay(500)

          // 5. 推送 QA 验证结果
          const passes = !SIMULATE_RANDOM_FAILURES || Math.random() > 0.4
          const errorMessage = passes
            ? undefined
            : QA_FAIL_MESSAGES[Math.floor(Math.random() * QA_FAIL_MESSAGES.length)]
          push(sseEvent({ type: 'qa_result', feature_id: feature.featureId, passes, description: feature.description, errorMessage }))

          // 6. 更新数据库 Feature.passes = true（仅验证通过时）
          if (passes) {
            passedFeatureIds.add(feature.id)
            await prisma.feature.update({
              where: { id: feature.id },
              data: { passes: true },
            })
          }
        }

        // 7. 全部推送完毕，推送 done 事件
        push(sseEvent({ type: 'done', feature_id: 'all' }))

        // 8. 更新 project.status 为 'completed'，同时更新 BuildLog 状态
        await prisma.project.update({
          where: { id: projectId },
          data: { status: 'completed' },
        })

        // 9. 更新最新的 BuildLog 状态为 completed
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

        // 在后台静默生成 ToolSchema（失败不阻断构建流程）
        try {
          const passedFeatures = features.filter((f) => passedFeatureIds.has(f.id))
          const featuresText = passedFeatures.map((f) => `- ${f.description}`).join('\n')
          const msg = await anthropic.messages.create({
            model: ANTHROPIC_MODEL,
            max_tokens: 2048,
            system: SCHEMA_BUILDER_PROMPT,
            messages: [
              {
                role: 'user',
                content: `工具名称：${project.name}\n已实现的功能：\n${featuresText}`,
              },
            ],
          })
          const raw = msg.content[0].type === 'text' ? msg.content[0].text : ''
          const clean = raw.replace(/```json\n?/g, '').replace(/```/g, '').trim()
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
        // 推送错误消息并将项目状态标记为 failed（Feature 038/039）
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
