import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'
import { hash } from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

// 重置密码校验 schema
const resetPasswordSchema = z.object({
  token: z.string().min(1, '缺少重置令牌'),
  password: z
    .string()
    .min(8, '密码至少 8 位')
    .regex(/[A-Z]/, '密码必须包含至少一个大写字母')
    .regex(/[0-9]/, '密码必须包含至少一个数字'),
})

interface TokenPayload {
  email: string
  userId: number
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = resetPasswordSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '输入格式有误' },
        { status: 400 }
      )
    }

    const { token, password } = parsed.data

    // 验证 JWT token
    let payload: TokenPayload
    try {
      const secret = new TextEncoder().encode(process.env.NEXTAUTH_SECRET!)
      const { payload: verified } = await jwtVerify(token, secret)
      payload = verified as unknown as TokenPayload

      if (!payload.email || !payload.userId) {
        return NextResponse.json(
          { error: '重置链接无效' },
          { status: 400 }
        )
      }
    } catch {
      return NextResponse.json(
        { error: '重置链接已过期或无效' },
        { status: 400 }
      )
    }

    // 查找用户
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
    })
    if (!user || user.email !== payload.email) {
      return NextResponse.json(
        { error: '用户不存在' },
        { status: 404 }
      )
    }

    // 哈希新密码并更新
    const hashedPassword = await hash(password, 12)
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    })

    return NextResponse.json({
      message: '密码重置成功，请使用新密码登录',
    })
  } catch (error) {
    console.error('重置密码失败:', error)
    return NextResponse.json(
      { error: '服务器内部错误，请稍后重试' },
      { status: 500 }
    )
  }
}
