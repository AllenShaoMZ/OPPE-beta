import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

const createProjectSchema = z.object({
  name: z.string().min(1, '项目名称不能为空').max(100, '项目名称最多 100 个字符'),
  description: z.string().optional(),
  techStack: z.enum(['vanilla', 'nextjs', 'vite']).optional().default('vanilla'),
})

export async function POST(req: NextRequest) {
  const session = await auth()

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  const parsed = createProjectSchema.safeParse(body)
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? '参数错误'
    return NextResponse.json({ error: message }, { status: 400 })
  }

  const { name, description, techStack } = parsed.data
  const userId = parseInt(session.user.id, 10)

  const project = await prisma.project.create({
    data: {
      name,
      description,
      techStack,
      userId,
    },
  })

  return NextResponse.json(project, { status: 201 })
}

export async function GET() {
  const session = await auth()

  if (!session?.user?.id) {
    return NextResponse.json({ error: '未登录' }, { status: 401 })
  }

  const userId = parseInt(session.user.id, 10)

  const projects = await prisma.project.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(projects)
}
