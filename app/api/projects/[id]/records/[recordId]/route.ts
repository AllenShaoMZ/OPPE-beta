import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string; recordId: string }>
}

async function resolveParams(params: RouteParams['params']) {
  const { id, recordId } = await params
  const projectId = parseInt(id, 10)
  const recordIdNum = parseInt(recordId, 10)
  return { projectId, recordIdNum }
}

async function getProjectForUser(projectId: number, userId: number) {
  return prisma.project.findFirst({ where: { id: projectId, userId } })
}

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { projectId, recordIdNum } = await resolveParams(params)
  if (isNaN(projectId) || isNaN(recordIdNum)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  const userId = parseUserId(session)
  const project = await getProjectForUser(projectId, userId)
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  const body: unknown = await req.json()
  const parsed = z.object({ data: z.record(z.string(), z.string()) }).safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const record = await prisma.toolRecord.findFirst({ where: { id: recordIdNum, projectId } })
  if (!record) return NextResponse.json({ error: 'Record not found' }, { status: 404 })

  const updated = await prisma.toolRecord.update({
    where: { id: recordIdNum },
    data: { data: JSON.stringify(parsed.data.data) },
  })

  return NextResponse.json({ id: updated.id, data: parsed.data.data, createdAt: updated.createdAt })
}

export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { projectId, recordIdNum } = await resolveParams(params)
  if (isNaN(projectId) || isNaN(recordIdNum)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  const userId = parseUserId(session)
  const project = await getProjectForUser(projectId, userId)
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  const record = await prisma.toolRecord.findFirst({ where: { id: recordIdNum, projectId } })
  if (!record) return NextResponse.json({ error: 'Record not found' }, { status: 404 })

  await prisma.toolRecord.delete({ where: { id: recordIdNum } })
  return NextResponse.json({ ok: true })
}
