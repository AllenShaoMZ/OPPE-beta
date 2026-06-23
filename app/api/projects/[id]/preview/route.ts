import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { startSandbox, stopSandbox, getSandbox } from '@/lib/sandbox'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string }>
}

// POST /api/projects/[id]/preview — 启动沙箱并返回预览 URL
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

  const techStack = project.techStack ?? 'vanilla'
  const outputDir = project.outputDirectory

  if (!outputDir) {
    return NextResponse.json({ error: '项目尚未构建，没有可预览的文件' }, { status: 400 })
  }

  if (techStack === 'vanilla') {
    // 单页项目：直接返回 file:// 路径
    const indexPath = path.join(outputDir, 'index.html')
    return NextResponse.json({
      url: `file:///${indexPath.replace(/\\/g, '/')}`,
      type: 'file',
    })
  }

  // 全栈项目：启动 Docker 沙箱
  const sandbox = await startSandbox(outputDir, techStack, projectId)
  if (!sandbox) {
    return NextResponse.json(
      { error: '沙箱启动失败，请检查 Docker 是否正常运行' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    url: sandbox.url,
    containerId: sandbox.containerId,
    type: 'sandbox',
  })
}

// DELETE /api/projects/[id]/preview — 停止沙箱
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)

  const { containerId } = (await request.json().catch(() => ({}))) as { containerId?: string }
  if (!containerId) {
    return NextResponse.json({ error: 'Missing containerId' }, { status: 400 })
  }

  const instance = getSandbox(containerId)
  if (!instance) {
    return NextResponse.json({ error: 'Sandbox not found' }, { status: 404 })
  }

  await stopSandbox(containerId)
  return NextResponse.json({ ok: true })
}
