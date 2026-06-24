import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'

interface RouteParams {
  params: Promise<{ id: string }>
}

// GET /api/projects/[id]/analytics — 返回工具使用统计数据
export async function GET(
  _request: NextRequest,
  { params }: RouteParams,
) {
  // 验证登录状态 — 只有 owner 才能看统计
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: '无效的项目 ID' }, { status: 400 })
  }

  const userId = parseUserId(session)

  // 验证项目归属
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })
  if (!project) {
    return NextResponse.json({ error: '项目不存在或无权访问' }, { status: 404 })
  }

  // 查询所有 toolRecord（只取 id 和 createdAt，不需要 data 字段）
  const records = await prisma.toolRecord.findMany({
    where: { projectId },
    select: { id: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })

  const totalRecords = records.length

  // 计算日期边界（UTC）
  const now = new Date()
  const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  )

  // 本周开始（周一 00:00:00 UTC）
  const dayOfWeek = now.getUTCDay() // 0=Sun, 1=Mon, …, 6=Sat
  const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1
  const weekStart = new Date(todayStart)
  weekStart.setUTCDate(weekStart.getUTCDate() - mondayOffset)

  // 今日 & 本周计数
  const recordsToday = records.filter(
    (r) => new Date(r.createdAt) >= todayStart,
  ).length
  const recordsThisWeek = records.filter(
    (r) => new Date(r.createdAt) >= weekStart,
  ).length

  // 7 天每日计数（最近 7 个自然日，含今天）
  const dailyCounts: { date: string; count: number }[] = []
  for (let i = 6; i >= 0; i--) {
    const dayStart = new Date(todayStart)
    dayStart.setUTCDate(dayStart.getUTCDate() - i)
    const dayEnd = new Date(dayStart)
    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1)

    const dateStr = dayStart.toISOString().slice(0, 10) // YYYY-MM-DD
    const count = records.filter((r) => {
      const t = new Date(r.createdAt)
      return t >= dayStart && t < dayEnd
    }).length

    dailyCounts.push({ date: dateStr, count })
  }

  // 最后记录时间
  const lastRecordAt =
    records.length > 0 ? records[0].createdAt.toISOString() : null

  // 日均记录数（有数据的天数平均）
  const uniqueDates = new Set(
    records.map((r) => new Date(r.createdAt).toISOString().slice(0, 10)),
  )
  const daysWithData = uniqueDates.size
  const avgPerDay =
    daysWithData > 0
      ? Math.round((totalRecords / daysWithData) * 10) / 10
      : 0

  return NextResponse.json({
    totalRecords,
    recordsToday,
    recordsThisWeek,
    dailyCounts,
    lastRecordAt,
    avgPerDay,
  })
}
