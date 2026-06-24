import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string }>
}

// POST /api/projects/[id]/clone — 复制项目及其功能列表
export async function POST(_request: Request, { params }: RouteParams) {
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
    include: { features: true },
  })

  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  }

  // 在事务中创建新项目并复制功能列表
  const newProject = await prisma.$transaction(async (tx) => {
    // 1. 创建新项目副本
    const created = await tx.project.create({
      data: {
        userId,
        name: `${project.name} (副本)`,
        description: project.description,
        techStack: project.techStack,
        engineerRoles: project.engineerRoles,
        skills: project.skills,
        status: 'pending',
        progressPercent: 0,
      },
    })

    // 2. 复制所有 features（重置 passes/buildReport/qaReport）
    if (project.features.length > 0) {
      await tx.feature.createMany({
        data: project.features.map((f) => ({
          projectId: created.id,
          featureId: f.featureId,
          category: f.category,
          priority: f.priority,
          description: f.description,
          steps: f.steps,
          dependencies: f.dependencies,
          acceptanceCriteria: f.acceptanceCriteria,
          passes: false,
          buildReport: null,
          qaReport: null,
        })),
      })
    }

    return created
  })

  return NextResponse.json({ id: newProject.id, name: newProject.name }, { status: 201 })
}
