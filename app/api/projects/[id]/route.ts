import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

// 更新项目描述的请求体 schema
const patchProjectSchema = z.object({
  description: z.string().min(1, '项目描述不能为空'),
})

interface RouteParams {
  params: Promise<{ id: string }>
}

// PATCH /api/projects/[id] — 更新项目描述，同时将状态重置为 pending
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  // 验证登录状态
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
  const parsed = patchProjectSchema.safeParse(body)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? '参数错误'
    return NextResponse.json({ error: message }, { status: 400 })
  }

  const { description } = parsed.data
  const userId = parseInt(session.user.id as string, 10)

  // 验证项目归属
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  }

  // 更新描述并将状态重置为 pending（清除旧规划状态，便于重新规划）
  const updated = await prisma.project.update({
    where: { id: projectId },
    data: {
      description,
      status: 'pending',
    },
  })

  return NextResponse.json(updated, { status: 200 })
}
