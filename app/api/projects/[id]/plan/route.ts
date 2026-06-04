import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { callLLM, AgentError } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'

const PLANNER_SYSTEM_PROMPT = `你是 OPPE 产品的 Planner Agent。你的目标是把用户对工具的一句话或几句话描述，展开为一份完整、可执行的产品功能规格，输出格式为严格的 JSON，供后续 Builder Agent 逐条实现、QA Agent 逐条验证。

## 输入格式说明

你将收到用户对工具的自然语言描述，例如：
- "帮我做一个管理读书笔记的工具"
- "我想要一个团队任务分配系统，能看到每个人的进度"
- "做个发票管理工具，能上传 PDF、自动识别金额"

描述可能很简短，也可能附带一些额外背景。你的任务是基于这段描述，独立推断出完整的产品功能集合。

## 任务步骤

收到用户描述后，按以下步骤思考（思考过程不输出，只输出最终 JSON）：

1. 理解核心场景：这个工具解决谁的什么问题？典型用户是谁？主要使用场景是什么？
2. 拆解核心实体：这个工具围绕哪些数据实体？每个实体需要哪些 CRUD 操作？
3. 识别用户流程：用户完成一次完整任务的端到端流程是什么？

## 功能生成规则

**数量要求**：每次输出 10-20 条功能，覆盖核心使用场景。

**分类比例**：
- "core" 核心功能：占 60-70%，用户最核心的使用场景
- "enhancement" 增强功能：占 20-30%，让产品从可用变为好用的功能
- "ux" 体验优化：占 10%，加载态、空状态、错误处理等细节

排序规则：
- priority 数字越小越先实现，从 1 开始递增
- dependencies 填写本功能依赖的其他功能 id 数组，如果没有依赖则填 []

**steps 要求**：每条功能 2-3 个步骤，每步包含具体 URL、操作和预期结果。

## 输出格式

只输出 JSON，不输出任何其他文字（不要有解释、不要有 markdown 代码块标记）。

输出结构：

{
  "product_name": "产品名称（根据用户描述推断）",
  "product_summary": "一句话产品描述",
  "generated_at": "生成时间（ISO 8601 格式）",
  "features": [
    {
      "id": "001",
      "category": "core",
      "priority": 1,
      "dependencies": [],
      "description": "用户能做什么（一句话，用户视角）",
      "steps": [
        "打开 http://localhost:3000/register，填写信息，点击注册，页面跳转到 /dashboard"
      ],
      "acceptance_criteria": [
        "当用户执行该操作时，系统应该返回/展示预期结果",
        "数据库中应正确存储/更新相关数据",
        "边界情况（如空值、重复、超长输入）应有友好提示"
      ],
      "passes": false
    }
  ],
  "assumptions": [
    "假设..."
  ]
}

字段说明：
- id：三位数字字符串，从 "001" 开始，按 priority 顺序递增
- category：只能是 "core"、"enhancement"、"ux" 之一
- priority：正整数，数字越小越先实现
- dependencies：依赖的功能 id 数组，无依赖填 []
- description：用户视角的一句话，主语是"用户"
- steps：2-3 个字符串，每条是一个可机械执行的操作步骤
- acceptance_criteria：2-3 条验收标准，每条用"当...时，系统应该..."或"Given/When/Then"格式，必须具体可验证
- passes：固定填 false（由 QA Agent 执行后更新）`

interface PlannerFeature {
  id: string
  category: string
  priority: number
  dependencies: string[]
  description: string
  steps: string[]
  acceptance_criteria: string[]
  passes: boolean
}

interface PlannerOutput {
  product_name: string
  product_summary: string
  generated_at: string
  features: PlannerFeature[]
  assumptions: string[]
}

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  const userId = parseInt(session.user.id as string, 10)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  if (!project.description) {
    return NextResponse.json({ error: 'Project has no description' }, { status: 400 })
  }

  // 检查用户是否已配置激活的 LLM 配置
  const activeConfig = await prisma.lLMConfig.findFirst({ where: { userId, isActive: true } })
  if (!activeConfig) {
    return NextResponse.json({ error: '请先在设置中配置并激活一个 LLM 配置' }, { status: 400 })
  }
  const providerType = activeConfig.providerType as ProviderType

  // 将项目状态更新为规划中
  await prisma.project.update({
    where: { id: projectId },
    data: { status: 'planning' },
  })

  try {
    const rawText = await callLLM({
      providerType,
      apiKey: decryptApiKey(activeConfig.apiKey),
      model: activeConfig.model,
      baseUrl: activeConfig.baseUrl,
      system: PLANNER_SYSTEM_PROMPT,
      prompt: project.description,
      maxTokens: 16384,
      signal: AbortSignal.timeout(300_000),
    })

    let plannerOutput: PlannerOutput
    try {
      // 剥离可能存在的 markdown 代码块标记
      const jsonText = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
      plannerOutput = JSON.parse(jsonText) as PlannerOutput
    } catch (parseErr) {
      console.error('[Planner] JSON parse failed, rawText length:', rawText.length)
      console.error('[Planner] rawText tail (last 300 chars):', rawText.slice(-300))
      throw new Error('Failed to parse Planner output as JSON')
    }

    if (!Array.isArray(plannerOutput.features) || plannerOutput.features.length === 0) {
      throw new Error('Planner returned no features')
    }

    // 将功能列表写入数据库
    await prisma.feature.deleteMany({ where: { projectId } })

    const createdFeatures = await prisma.$transaction(
      plannerOutput.features.map((f) =>
        prisma.feature.create({
          data: {
            projectId,
            featureId: f.id,
            category: f.category,
            priority: f.priority,
            description: f.description,
            steps: JSON.stringify(f.steps ?? []),
            acceptanceCriteria: JSON.stringify(f.acceptance_criteria ?? []),
            passes: false,
          },
        })
      )
    )

    // 将项目状态更新为已规划
    await prisma.project.update({
      where: { id: projectId },
      data: { status: 'planned' },
    })

    return NextResponse.json({ features: createdFeatures }, { status: 200 })
  } catch (error) {
    console.error('[Planner] call failed:', error instanceof Error ? error.message : error)
    // 失败时回滚项目状态为 pending
    await prisma.project.update({
      where: { id: projectId },
      data: { status: 'pending' },
    })

    const isAgentErr = error instanceof AgentError
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const code = isAgentErr ? error.code : 'UNKNOWN'
    const retryable = isAgentErr ? error.retryable : false
    return NextResponse.json({ error: errorMessage, code, retryable }, { status: 500 })
  }
}
