import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { callLLM } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import type { ToolSchema } from '@/types'

interface RouteParams {
  params: Promise<{ id: string }>
}

const SCHEMA_BUILDER_PROMPT = `你是一个数据建模专家。用户会给你一个工具名称和已实现的功能列表，你需要为该工具设计一个数据录入 Schema。

规则：
1. 只输出 JSON，不含任何 markdown 代码块标记或额外文字
2. fields 数量 3-6 个，类型只能是：text / number / date / datetime / select / textarea
3. number 类型必须加 unit 字段（如 "元" "ml" "kg" "分钟"）
4. select 类型必须加 options 数组（每个含 value 和 label）
5. stats 必须包含一个 count 类型，以及所有 number 字段各对应一个 sum 类型
6. primaryField 指向最能识别一条记录的字段 key（通常是名称/标题类字段）
7. 所有 label、placeholder、options.label 使用中文
8. displayMode 根据工具类型自动判断：
   - 记账/财务/统计/分析/预算/健康追踪/运动 → "dashboard"
   - 任务管理/项目管理/工作流/待办/需求管理 → "kanban"
   - 笔记/收藏/书单/阅读/备忘录/灵感 → "cards"
   - 其他 → "table"（默认）
9. 当 displayMode 为 "dashboard" 时，必须输出 chartConfig：
   - chartConfig.type 为 "pie"（如果 groupByField 是 select/分类字段）或 "bar"（如果 groupByField 是日期字段）
   - groupByField 指向 fields 中用于分组的字段 key
   - valueField 指向 fields 中的 number 字段 key
   - title 为图表中文标题

输出格式：
{
  "title": "工具中文名称",
  "description": "一句话描述这个工具用来记录什么",
  "primaryField": "某个字段的 key",
  "displayMode": "dashboard",
  "chartConfig": { "type": "pie", "groupByField": "category", "valueField": "amount", "title": "支出分类分布" },
  "fields": [
    { "key": "name", "label": "名称", "type": "text", "required": true, "placeholder": "请输入名称" }
  ],
  "stats": [
    { "type": "count", "label": "记录总数" },
    { "type": "sum", "fieldKey": "amount", "label": "总金额" }
  ]
}`

function stripFences(raw: string): string {
  return raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
}

// POST /api/projects/[id]/schema — regenerate ToolSchema
export async function POST(_req: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })

  const userId = parseUserId(session)

  const [project, userRecord] = await Promise.all([
    prisma.project.findFirst({
      where: { id: projectId, userId },
      include: { features: { where: { passes: true }, orderBy: { priority: 'asc' } } },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { anthropicApiKey: true, anthropicModel: true, anthropicBaseUrl: true, aiProviderType: true },
    }),
  ])

  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  if (!userRecord?.anthropicApiKey) {
    return NextResponse.json({ error: '请先在设置中填写 API Key' }, { status: 400 })
  }

  const providerType = (userRecord.aiProviderType ?? 'anthropic') as ProviderType
  const featuresText = project.features.map((f) => `- ${f.description}`).join('\n')

  const raw = await callLLM({
    providerType,
    apiKey: userRecord.anthropicApiKey!,
    model: userRecord.anthropicModel,
    baseUrl: userRecord.anthropicBaseUrl,
    system: SCHEMA_BUILDER_PROMPT,
    prompt: `工具名称：${project.name}\n已实现的功能：\n${featuresText}`,
    maxTokens: 2048,
  })

  const parsed = JSON.parse(stripFences(raw)) as ToolSchema

  await prisma.toolSchema.upsert({
    where: { projectId },
    create: { projectId, schema: JSON.stringify(parsed) },
    update: { schema: JSON.stringify(parsed) },
  })

  return NextResponse.json({ schema: parsed })
}
