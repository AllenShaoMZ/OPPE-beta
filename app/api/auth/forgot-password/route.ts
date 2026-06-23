import { NextRequest, NextResponse } from 'next/server'
import { SignJWT } from 'jose'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { checkRateLimit, FORGOT_PASSWORD_RATE_LIMIT } from '@/lib/rate-limit'

// 校验邮箱 schema
const forgotPasswordSchema = z.object({
  email: z.string().email('请输入有效的邮箱地址'),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = forgotPasswordSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '输入格式有误' },
        { status: 400 }
      )
    }

    const { email } = parsed.data
    const normalizedEmail = email.toLowerCase()

    // 频率限制：每个邮箱 3 次/15 分钟
    const rateLimit = checkRateLimit(
      `forgot-password:${normalizedEmail}`,
      FORGOT_PASSWORD_RATE_LIMIT.maxAttempts,
      FORGOT_PASSWORD_RATE_LIMIT.windowMs
    )
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `请求过于频繁，请在 ${Math.ceil((rateLimit.resetAt - Date.now()) / 60000)} 分钟后重试` },
        { status: 429 }
      )
    }

    // 检查邮箱是否存在
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    })
    if (!user) {
      return NextResponse.json(
        { error: '该邮箱未注册' },
        { status: 404 }
      )
    }

    // 生成 JWT token（有效期 1 小时）
    const secret = new TextEncoder().encode(process.env.NEXTAUTH_SECRET!)
    const token = await new SignJWT({ email: normalizedEmail, userId: user.id })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(secret)

    // 构建重置链接（直接展示在页面上，不发送邮件）
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000'
    const resetLink = `${baseUrl}/reset-password?token=${token}`

    return NextResponse.json({
      message: '重置链接已生成',
      resetLink,
    })
  } catch (error) {
    console.error('忘记密码失败:', error)
    return NextResponse.json(
      { error: '服务器内部错误，请稍后重试' },
      { status: 500 }
    )
  }
}
