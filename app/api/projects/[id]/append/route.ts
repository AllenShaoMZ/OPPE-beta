import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

// 追加功能需求的请求体 schema
const appendSchema = z.object({
  appendDescription: z.string().min(1, '追加需求描述不能为空'),
})

interface RouteParams {
  params: Promise<{ id: string }>
}

// POST /api/projects/[id]/append — 将追加描述拼接到原描述后，重置 status 为 pending
// 调用方在此之后还需调用 POST /api/projects/[id]/plan 触发重新规划
export async function POST(request: NextRequest, { params }: RouteParams) {
  // session 验证
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: '无效的项目 ID' }, { status: 400 })
  }

  // 解析请求体
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  // zod 校验
  const parsed = appendSchema.safeParse(body)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? '参数错误'
    return NextResponse.json({ error: message }, { status: 400 })
  }

  const { appendDescription } = parsed.data
  const userId = parseUserId(session)

  // 验证项目归属
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  }

  // 只允许在 completed 状态下追加功能
  if (project.status !== 'completed') {
    return NextResponse.json(
      { error: `项目状态为 '${project.status}'，只有 completed 状态的项目可以追加功能` },
      { status: 400 }
    )
  }

  // 将追加描述拼接到原描述后，重置 status 为 pending（以便重新规划）
  const originalDescription = project.description ?? ''
  const newDescription = originalDescription
    ? `${originalDescription}\n\n追加功能需求：${appendDescription.trim()}`
    : appendDescription.trim()

  const updated = await prisma.project.update({
    where: { id: projectId },
    data: {
      description: newDescription,
      status: 'pending',
    },
  })

  return NextResponse.json(updated, { status: 200 })
}
