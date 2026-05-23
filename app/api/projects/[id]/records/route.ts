import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

interface RouteParams {
  params: Promise<{ id: string }>
}

async function resolveProject(projectId: number, userId: number | null) {
  const project = await prisma.project.findFirst({
    where: { id: projectId },
    include: { toolSchema: true },
  })
  if (!project) return null
  // Allow access if public OR if owned by authenticated user
  if (!project.isPublic && project.userId !== userId) return null
  return project
}

export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  const session = await auth()
  const userId = session?.user ? parseInt(session.user.id as string, 10) : null

  const project = await resolveProject(projectId, userId)
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }
  if (!project.toolSchema) {
    return NextResponse.json({ records: [] })
  }

  const records = await prisma.toolRecord.findMany({
    where: { toolSchemaId: project.toolSchema.id },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json({ records })
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  const session = await auth()
  const userId = session?.user ? parseInt(session.user.id as string, 10) : null

  const project = await resolveProject(projectId, userId)
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }
  if (!project.toolSchema) {
    return NextResponse.json({ error: 'Tool schema not ready' }, { status: 400 })
  }

  const body = await req.json() as { data: Record<string, string> }
  if (!body.data || typeof body.data !== 'object') {
    return NextResponse.json({ error: 'Invalid data' }, { status: 400 })
  }

  const record = await prisma.toolRecord.create({
    data: {
      toolSchemaId: project.toolSchema.id,
      projectId,
      data: JSON.stringify(body.data),
    },
  })

  return NextResponse.json({ record }, { status: 201 })
}

const batchDeleteSchema = z.object({ ids: z.array(z.number().int().positive()) })

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  // Batch delete always requires authentication + ownership
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  const parsed = batchDeleteSchema.safeParse(await req.json())
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({ where: { id: projectId, userId } })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  await prisma.toolRecord.deleteMany({
    where: { id: { in: parsed.data.ids }, projectId },
  })

  return NextResponse.json({ ok: true })
}
