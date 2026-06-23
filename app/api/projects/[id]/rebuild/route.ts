import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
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

  const userId = parseUserId(session)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // 允许从 completed/failed/partial 状态重建，也允许 building 状态恢复（服务器重启后 SSE 流已死）

  if (project.status === 'pending' || project.status === 'planning') {
    return NextResponse.json({ error: '项目尚未完成规划，无法重新构建' }, { status: 400 })
  }

  const featuresCount = await prisma.feature.count({ where: { projectId } })
  const completedCount = await prisma.feature.count({ where: { projectId, passes: true } })

  // 事务：重置未通过的功能 + 创建新 BuildLog + 更新 project.status
  // 注意：已通过（passes=true）的功能不会重置 — 支持从断点恢复
  // 未通过的功能：清空上次构建的 buildReport/qaReport，保持 passes=false
  await prisma.$transaction([
    prisma.feature.updateMany({
      where: { projectId, passes: false },
      data: {
        buildReport: null,
        qaReport: null,
        // passes 保持 false，不修改
      },
    }),
    prisma.buildLog.create({
      data: {
        projectId,
        featuresCount,
        status: 'building',
        notes: completedCount > 0
          ? `恢复构建，已完成 ${completedCount}/${featuresCount} 个功能，继续剩余部分`
          : `重新构建，共 ${featuresCount} 个功能`,
      },
    }),
    prisma.project.update({
      where: { id: projectId },
      data: { status: 'building', progressPercent: 0 },
    }),
  ])

  return NextResponse.json({ projectId, status: 'building' }, { status: 200 })
}
