import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { parseUserId } from '@/lib/utils'
import { activeBuilds } from '@/lib/build-cancel'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, { params }: RouteParams) {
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

  const userId = parseUserId(session)

  // 验证项目归属
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return new Response(JSON.stringify({ error: 'Project not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (project.status !== 'building') {
    return new Response(JSON.stringify({ error: `Project status is '${project.status}', not building` }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // 通知正在进行的 SSE 流中止
  const controller = activeBuilds.get(projectId)
  if (controller) {
    controller.abort()
  }

  // 更新项目状态为 cancelled
  await prisma.project.update({
    where: { id: projectId },
    data: { status: 'cancelled' },
  })

  return new Response(JSON.stringify({ success: true, message: '构建已取消' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}
