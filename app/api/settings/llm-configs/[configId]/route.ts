import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { encryptApiKey } from '@/lib/crypto'

interface RouteParams {
  params: Promise<{ configId: string }>
}

const updateSchema = z.object({
  name: z.string().min(1).max(50).optional(),
  providerType: z.enum(['anthropic', 'openai']).optional(),
  apiKey: z.string().min(1).optional(),
  model: z.string().optional(),
  baseUrl: z.string().optional(),
})

// PATCH /api/settings/llm-configs/[configId] — edit a config
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { configId } = await params
  const id = parseInt(configId, 10)
  if (isNaN(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const userId = parseUserId(session)
  const existing = await prisma.lLMConfig.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: '配置不存在' }, { status: 404 })

  const body = await req.json()
  const parsed = updateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  const { name, providerType, apiKey, model, baseUrl } = parsed.data
  const updated = await prisma.lLMConfig.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(providerType !== undefined ? { providerType } : {}),
      ...(apiKey !== undefined ? { apiKey: encryptApiKey(apiKey.trim()) } : {}),
      ...(model !== undefined ? { model: model.trim() || null } : {}),
      ...(baseUrl !== undefined ? { baseUrl: baseUrl.trim() || null } : {}),
    },
  })

  return NextResponse.json({ config: updated })
}

// DELETE /api/settings/llm-configs/[configId] — delete a config
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { configId } = await params
  const id = parseInt(configId, 10)
  if (isNaN(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const userId = parseUserId(session)
  const existing = await prisma.lLMConfig.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: '配置不存在' }, { status: 404 })

  await prisma.lLMConfig.delete({ where: { id } })

  // If deleted config was active, activate the most recent remaining config
  if (existing.isActive) {
    const next = await prisma.lLMConfig.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } })
    if (next) await prisma.lLMConfig.update({ where: { id: next.id }, data: { isActive: true } })
  }

  return NextResponse.json({ ok: true })
}
