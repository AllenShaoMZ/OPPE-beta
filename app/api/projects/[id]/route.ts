import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

// 更新项目的请求体 schema（描述或名称，至少一个字段）
const patchProjectSchema = z.object({
  description: z.string().min(1, '项目描述不能为空').optional(),
  name: z.string().min(1, '项目名称不能为空').max(100, '项目名称不能超过100个字符').optional(),
}).refine((data) => data.description !== undefined || data.name !== undefined, {
  message: '至少需要提供 name 或 description 字段',
})

interface RouteParams {
  params: Promise<{ id: string }>
}

// PATCH /api/projects/[id] — 更新项目名称或描述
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

  const { description, name } = parsed.data
  const userId = parseUserId(session)

  // 验证项目归属
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  }

  // 构建更新数据
  const updateData: { description?: string; status?: string; name?: string } = {}

  if (description !== undefined) {
    updateData.description = description
    // 更新描述时重置 status 为 pending（触发重新规划）
    updateData.status = 'pending'
  }

  if (name !== undefined) {
    updateData.name = name
  }

  // 更新项目
  const updated = await prisma.project.update({
    where: { id: projectId },
    data: updateData,
  })

  return NextResponse.json(updated, { status: 200 })
}

// DELETE /api/projects/[id] — 删除项目及其关联数据（Feature 020）
export async function DELETE(request: NextRequest, { params }: RouteParams) {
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

  const userId = parseUserId(session)

  // 验证项目归属
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  }

  // 级联删除：ToolRecord → ToolSchema → Feature → BuildLog → Project
  await prisma.$transaction([
    prisma.toolRecord.deleteMany({ where: { projectId } }),
    prisma.toolSchema.deleteMany({ where: { projectId } }),
    prisma.feature.deleteMany({ where: { projectId } }),
    prisma.buildLog.deleteMany({ where: { projectId } }),
    prisma.project.delete({ where: { id: projectId } }),
  ])

  return NextResponse.json({ success: true }, { status: 200 })
}
