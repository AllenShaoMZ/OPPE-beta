import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string; recordId: string }>
}

export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id, recordId } = await params
  const projectId = parseInt(id, 10)
  const recordIdNum = parseInt(recordId, 10)
  if (isNaN(projectId) || isNaN(recordIdNum)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({ where: { id: projectId, userId } })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  const record = await prisma.toolRecord.findFirst({
    where: { id: recordIdNum, projectId },
  })
  if (!record) {
    return NextResponse.json({ error: 'Record not found' }, { status: 404 })
  }

  await prisma.toolRecord.delete({ where: { id: recordIdNum } })
  return NextResponse.json({ ok: true })
}
