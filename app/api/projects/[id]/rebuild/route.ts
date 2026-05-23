import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string }>
}

// POST /api/projects/[id]/rebuild — 重置所有功能并重新触发构建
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

  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // 只允许从 completed/failed 状态重建（不允许打断进行中的构建）
  if (project.status === 'building') {
    return NextResponse.json({ error: '项目正在构建中，请等待完成后再重建' }, { status: 400 })
  }

  if (project.status === 'pending' || project.status === 'planning') {
    return NextResponse.json({ error: '项目尚未完成规划，无法重新构建' }, { status: 400 })
  }

  const featuresCount = await prisma.feature.count({ where: { projectId } })

  // 事务：重置 features.passes + 创建新 BuildLog + 更新 project.status
  await prisma.$transaction([
    prisma.feature.updateMany({
      where: { projectId },
      data: { passes: false },
    }),
    prisma.buildLog.create({
      data: {
        projectId,
        featuresCount,
        status: 'building',
        notes: `重新构建，共 ${featuresCount} 个功能`,
      },
    }),
    prisma.project.update({
      where: { id: projectId },
      data: { status: 'building', progressPercent: 0 },
    }),
  ])

  return NextResponse.json({ projectId, status: 'building' }, { status: 200 })
}
