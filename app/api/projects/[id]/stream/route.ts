import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sseEvent } from '@/lib/sse'

interface RouteParams {
  params: Promise<{ id: string }>
}

const SIMULATE_RANDOM_FAILURES = process.env.SIMULATE_RANDOM_FAILURES === 'true'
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
      } catch (err) {
        // 推送错误消息
        const message = err instanceof Error ? err.message : '未知错误'
        push(sseEvent({ type: 'error', message }))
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
