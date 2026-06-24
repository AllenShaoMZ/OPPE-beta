import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string; featureId: string }>
}

const patchSchema = z.object({
  description: z.string().min(1).max(1000).optional(),
  steps: z.array(z.string().min(1)).min(1).max(20).optional(),
  acceptanceCriteria: z.array(z.string().min(1)).min(1).max(10).optional(),
})

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id, featureId } = await params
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

  const body: unknown = await request.json()
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  // Require at least one field to be provided
  const { description, steps, acceptanceCriteria } = parsed.data
  if (!description && !steps && !acceptanceCriteria) {
    return NextResponse.json({ error: '至少需要提供 description、steps 或 acceptanceCriteria 之一' }, { status: 400 })
  }

  const feature = await prisma.feature.findFirst({
    where: { projectId, featureId },
  })
  if (!feature) {
    return NextResponse.json({ error: 'Feature not found' }, { status: 404 })
  }

  // Build update data dynamically
  const updateData: Record<string, unknown> = {}

  if (description !== undefined) {
    updateData.description = description
  }
  if (steps !== undefined) {
    updateData.steps = JSON.stringify(steps)
  }
  if (acceptanceCriteria !== undefined) {
    updateData.acceptanceCriteria = JSON.stringify(acceptanceCriteria)
  }

  // Reset build state: mark as not passed, clear reports so retry can rebuild
  updateData.passes = false
  updateData.buildReport = null
  updateData.qaReport = null

  const updated = await prisma.feature.update({
    where: { id: feature.id },
    data: updateData,
  })

  return NextResponse.json({
    description: updated.description,
    steps: JSON.parse(updated.steps ?? '[]'),
    acceptanceCriteria: JSON.parse(updated.acceptanceCriteria ?? '[]'),
    passes: updated.passes,
  })
}
