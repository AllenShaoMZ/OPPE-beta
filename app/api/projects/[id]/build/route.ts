import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import fs from 'fs'

interface RouteParams {
  params: Promise<{ id: string }>
}

const buildSchema = z.object({
  outputDirectory: z.string().optional(),
})

export async function POST(request: NextRequest, { params }: RouteParams) {
  // session 验证
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  // userId 所有权校验
  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // 检查 project.status 必须为 'planned'（防止重复触发）
  if (project.status !== 'planned') {
    return NextResponse.json(
      { error: `Project status is '${project.status}', must be 'planned' to start building` },
      { status: 400 }
    )
  }

  // 解析 body 获取 outputDirectory
  let outputDirectory: string | undefined
  try {
    const body = await request.json() as unknown
    const parsed = buildSchema.safeParse(body)
    if (parsed.success && parsed.data.outputDirectory) {
      outputDirectory = parsed.data.outputDirectory.trim()
      // 创建目录（如果不存在）
      fs.mkdirSync(outputDirectory, { recursive: true })
    }
  } catch {
    // body 解析失败或目录创建失败 — 不阻断构建，outputDirectory 留空
  }

  // 获取未通过的功能数量（只构建 passes=false 的功能），用于 BuildLog 记录
  const featuresCount = await prisma.feature.count({
    where: { projectId, passes: false },
  })

  // 将项目状态更新为构建中，同时创建构建历史记录
  await prisma.$transaction([
    prisma.project.update({
      where: { id: projectId },
      data: { status: 'building', ...(outputDirectory ? { outputDirectory } : {}) },
    }),
    prisma.buildLog.create({
      data: {
        projectId,
        featuresCount,
        status: 'building',
        notes: `开始构建，共 ${featuresCount} 个功能`,
      },
    }),
  ])

  return NextResponse.json({ projectId, status: 'building' }, { status: 200 })
}
