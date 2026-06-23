import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { encryptApiKey } from '@/lib/crypto'

const createSchema = z.object({
  name: z.string().min(1).max(50),
  providerType: z.enum(['anthropic', 'openai']),
  apiKey: z.string().min(1),
  model: z.string().optional(),
  baseUrl: z.string().optional(),
  activate: z.boolean().optional(), // whether to activate immediately
})

// GET /api/settings/llm-configs — list all configs for current user
export async function GET() {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = parseUserId(session)
  const configs = await prisma.lLMConfig.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, providerType: true, model: true, baseUrl: true, isActive: true, createdAt: true },
  })
  return NextResponse.json({ configs })
}

// POST /api/settings/llm-configs — create a new config
export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = parseUserId(session)
  const body = await req.json()
  const parsed = createSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  const { name, providerType, apiKey, model, baseUrl, activate } = parsed.data

  // If activating, deactivate all others first
  if (activate) {
    await prisma.lLMConfig.updateMany({ where: { userId }, data: { isActive: false } })
  }

  const config = await prisma.lLMConfig.create({
    data: {
      userId,
      name: name.trim(),
      providerType,
      apiKey: encryptApiKey(apiKey.trim()),
      model: model?.trim() || null,
      baseUrl: baseUrl?.trim() || null,
      isActive: activate ?? false,
    },
  })

  return NextResponse.json({ config }, { status: 201 })
}
