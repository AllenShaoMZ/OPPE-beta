import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

export async function GET() {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const userId = parseUserId(session)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, anthropicApiKey: true, anthropicModel: true, anthropicBaseUrl: true, aiProviderType: true },
  })

  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  return NextResponse.json({
    name: user.name,
    email: user.email,
    hasApiKey: !!user.anthropicApiKey,
    model: user.anthropicModel ?? '',
    baseUrl: user.anthropicBaseUrl ?? '',
    providerType: user.aiProviderType ?? 'anthropic',
  })
}

const patchSchema = z.discriminatedUnion('section', [
  z.object({
    section: z.literal('profile'),
    name: z.string().min(1).max(50),
  }),
  z.object({
    section: z.literal('model'),
    aiProviderType: z.string(),
    anthropicApiKey: z.string(),
    anthropicModel: z.string(),
    anthropicBaseUrl: z.string(),
  }),
])

export async function PATCH(req: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const userId = parseUserId(session)
  const body = await req.json()
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  if (parsed.data.section === 'profile') {
    await prisma.user.update({
      where: { id: userId },
      data: { name: parsed.data.name },
    })
    return NextResponse.json({ ok: true })
  }

  // section === 'model'
  const { aiProviderType, anthropicApiKey, anthropicModel, anthropicBaseUrl } = parsed.data
  await prisma.user.update({
    where: { id: userId },
    data: {
      aiProviderType: aiProviderType.trim() || 'anthropic',
      anthropicApiKey: anthropicApiKey.trim() || null,
      anthropicModel: anthropicModel.trim() || null,
      anthropicBaseUrl: anthropicBaseUrl.trim() || null,
    },
  })
  return NextResponse.json({ ok: true })
}
