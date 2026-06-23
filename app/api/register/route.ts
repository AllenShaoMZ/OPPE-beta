import { NextRequest, NextResponse } from 'next/server'
import { hash } from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { checkRateLimit, getClientIP, REGISTER_RATE_LIMIT } from '@/lib/rate-limit'

// 注册表单校验 schema
const registerSchema = z.object({
  email: z.string().email('请输入有效的邮箱地址'),
  password: z
    .string()
    .min(8, '密码至少 8 位')
    .regex(/[A-Z]/, '密码必须包含至少一个大写字母')
    .regex(/[0-9]/, '密码必须包含至少一个数字'),
})

export async function POST(request: NextRequest) {
  try {
    // 频率限制检查
    const ip = getClientIP(request)
    const rateLimit = checkRateLimit(`register:${ip}`, REGISTER_RATE_LIMIT.maxAttempts, REGISTER_RATE_LIMIT.windowMs)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `注册频率超限，请在 ${Math.ceil((rateLimit.resetAt - Date.now()) / 60000)} 分钟后重试` },
        { status: 429 }
      )
    }

    const body = await request.json()
    const parsed = registerSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '输入格式有误' },
        { status: 400 }
      )
    }

    const { email, password } = parsed.data

    // 检查邮箱是否已注册
    const existingUser = await prisma.user.findUnique({ where: { email } })
    if (existingUser) {
      return NextResponse.json(
        { error: '该邮箱已被注册' },
        { status: 409 }
      )
    }

    // 哈希密码并创建用户（salt rounds = 12）
    const hashedPassword = await hash(password, 12)
    const user = await prisma.user.create({
      data: {
        email,
        name: email,
        password: hashedPassword,
      },
    })

    return NextResponse.json(
      { message: '注册成功', userId: user.id },
      { status: 201 }
    )
  } catch (error) {
    console.error('注册失败:', error)
    return NextResponse.json(
      { error: '服务器内部错误，请稍后重试' },
      { status: 500 }
    )
  }
}
