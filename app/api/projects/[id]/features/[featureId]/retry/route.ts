import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string; featureId: string }>
}

// POST /api/projects/[id]/features/[featureId]/retry
// 对验证失败的功能单独重试构建（Feature 019）
export async function POST(request: NextRequest, { params }: RouteParams) {
  // session 验证
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id, featureId } = await params
  const projectId = parseInt(id, 10)
  const featureDbId = parseInt(featureId, 10)

  if (isNaN(projectId) || isNaN(featureDbId)) {
    return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
  }

  const userId = parseInt(session.user.id as string, 10)

  // 验证项目归属（通过 userId 过滤）
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  }

  // 查找该 feature
  const feature = await prisma.feature.findFirst({
    where: { id: featureDbId, projectId },
  })

  if (!feature) {
    return NextResponse.json({ error: '功能不存在' }, { status: 404 })
  }

  // 只有 passes=false 的功能才能重试
  if (feature.passes) {
    return NextResponse.json({ error: '该功能已通过验证，无需重试' }, { status: 400 })
  }

  // 模拟重试构建+QA 流程（1.5 秒），然后标记为通过
  await new Promise((resolve) => setTimeout(resolve, 1500))

  // 更新功能状态为通过
  const updated = await prisma.feature.update({
    where: { id: featureDbId },
    data: { passes: true },
  })

  return NextResponse.json(updated, { status: 200 })
}
