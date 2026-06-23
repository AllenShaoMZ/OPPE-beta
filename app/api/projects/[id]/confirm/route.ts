import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const confirmSchema = z.object({
  selectedFeatureIds: z.array(z.string()).min(1, '至少需要选择一个功能'),
  assumptions: z.string().optional(),
})

interface RouteParams {
  params: Promise<{ id: string }>
}

/** 从 description 中提取原始描述（去除 assumptions 部分） */
function getBaseDescription(description: string | null): string {
  if (!description) return ''
  const sepIdx = description.indexOf('\n\n<!-- OPPE_ASSUMPTIONS -->')
  return sepIdx >= 0 ? description.slice(0, sepIdx) : description
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  const userId = parseUserId(session)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // 只有 planned 状态才能确认
  if (project.status !== 'planned') {
    return NextResponse.json(
      { error: `Project status is '${project.status}', must be 'planned' to confirm` },
      { status: 400 }
    )
  }

  // 解析请求体
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  const parsed = confirmSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? '参数错误' },
      { status: 400 }
    )
  }

  const { selectedFeatureIds, assumptions } = parsed.data

  // 验证选中的功能是否都属于此项目
  const allFeatures = await prisma.feature.findMany({
    where: { projectId },
    select: { featureId: true },
  })
  const allFeatureIds = allFeatures.map((f) => f.featureId)
  const invalidIds = selectedFeatureIds.filter((id) => !allFeatureIds.includes(id))
  if (invalidIds.length > 0) {
    return NextResponse.json(
      { error: `无效的功能 ID: ${invalidIds.join(', ')}` },
      { status: 400 }
    )
  }

  // 找出需要删除的功能（不在选中列表中的）
  const toDelete = allFeatureIds.filter((id) => !selectedFeatureIds.includes(id))

  // 更新 description：保留原始描述 + 用户确认的 assumptions
  const baseDescription = getBaseDescription(project.description)
  let updatedDescription = baseDescription
  if (assumptions !== undefined && assumptions.trim().length > 0) {
    // 用户修改了 assumptions，存储为 JSON 数组格式
    const assumptionsArr = assumptions
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    if (assumptionsArr.length > 0) {
      updatedDescription = baseDescription + '\n\n<!-- OPPE_ASSUMPTIONS -->\n' + JSON.stringify(assumptionsArr)
    }
  }
  // 如果 assumptions 为空字符串，则移除 assumptions 部分
  // （已经在上面的逻辑中处理：不追加即移除）

  // 事务：删除未选中的功能 + 更新 description
  await prisma.$transaction([
    ...(toDelete.length > 0
      ? [prisma.feature.deleteMany({ where: { projectId, featureId: { in: toDelete } } })]
      : []),
    prisma.project.update({
      where: { id: projectId },
      data: { description: updatedDescription },
    }),
  ])

  // 统计剩余功能数
  const remainingCount = await prisma.feature.count({ where: { projectId } })

  return NextResponse.json({
    success: true,
    deletedCount: toDelete.length,
    remainingCount,
  }, { status: 200 })
}
