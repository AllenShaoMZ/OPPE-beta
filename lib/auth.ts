import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { compare } from 'bcryptjs'
import { z } from 'zod'
import { prisma } from './prisma'
import { checkRateLimit, LOGIN_RATE_LIMIT } from './rate-limit'

// 登录表单校验 schema
const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        email: { label: '邮箱', type: 'email' },
        password: { label: '密码', type: 'password' },
      },
      async authorize(credentials) {
        // 验证输入格式
        const parsed = credentialsSchema.safeParse(credentials)
        if (!parsed.success) return null

        const { email, password } = parsed.data

        // 登录频率限制（基于邮箱，防止暴力破解）
        const rateLimit = checkRateLimit(`login:${email.toLowerCase()}`, LOGIN_RATE_LIMIT.maxAttempts, LOGIN_RATE_LIMIT.windowMs)
        if (!rateLimit.allowed) {
          throw new Error(`登录尝试过于频繁，请在 ${Math.ceil((rateLimit.resetAt - Date.now()) / 60000)} 分钟后重试`)
        }

        // 查找用户
        const user = await prisma.user.findUnique({
          where: { email },
        })
        if (!user) return null

        // 校验密码哈希
        const isValid = await compare(password, user.password)
        if (!isValid) return null

        return {
          id: String(user.id),
          email: user.email,
          name: user.name,
        }
      },
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  pages: {
    signIn: '/login',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.email = user.email
      }
      return token
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string
        session.user.email = token.email as string
      }
      return session
    },
  },
})
