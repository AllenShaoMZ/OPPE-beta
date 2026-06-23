import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import bcryptjs from 'bcryptjs'

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(8, '密码至少 8 位')
    .regex(/[A-Z]/, '必须包含大写字母')
    .regex(/[0-9]/, '必须包含数字'),
})

export async function PATCH(req: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }

  const userId = parseUserId(session)
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { password: true } })
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  const valid = await bcryptjs.compare(parsed.data.currentPassword, user.password)
  if (!valid) {
    return NextResponse.json({ error: '当前密码不正确' }, { status: 400 })
  }

  const hashed = await bcryptjs.hash(parsed.data.newPassword, 10)
  await prisma.user.update({ where: { id: userId }, data: { password: hashed } })

  return NextResponse.json({ ok: true })
}
