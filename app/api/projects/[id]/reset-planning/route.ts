import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string }>
}

// POST /api/projects/[id]/reset-planning — 将卡住的 planning 状态重置为 pending
export async function POST(_request: NextRequest, { params }: RouteParams) {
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
  const project = await prisma.project.findFirst({ where: { id: projectId, userId } })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // 只允许 planning 状态重置
  if (project.status !== 'planning') {
    return NextResponse.json({ error: '只有规划中的项目可以重置' }, { status: 400 })
  }

  await prisma.project.update({
    where: { id: projectId },
    data: { status: 'pending' },
  })

  return NextResponse.json({ success: true })
}
