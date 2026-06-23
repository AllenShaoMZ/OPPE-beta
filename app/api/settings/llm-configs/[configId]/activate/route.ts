import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ configId: string }>
}

// POST /api/settings/llm-configs/[configId]/activate — set as active config
export async function POST(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { configId } = await params
  const id = parseInt(configId, 10)
  if (isNaN(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const userId = parseUserId(session)
  const target = await prisma.lLMConfig.findFirst({ where: { id, userId } })
  if (!target) return NextResponse.json({ error: '配置不存在' }, { status: 404 })

  await prisma.$transaction([
    prisma.lLMConfig.updateMany({ where: { userId }, data: { isActive: false } }),
    prisma.lLMConfig.update({ where: { id }, data: { isActive: true } }),
  ])

  return NextResponse.json({ ok: true })
}
