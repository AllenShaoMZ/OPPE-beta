import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { callLLM, AgentError } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'
import { getRoleByKey } from '@/lib/role-prompts'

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

**模块独立性要求（为并行构建优化）**：
- 功能设计应追求最大化模块独立性。每个功能应尽可能：
  * 添加新的独立文件（新组件、新页面、新 API 路由）
  * 避免修改已有的"核心"文件（如 index.html、main.tsx、App.tsx）
  * 如果必须修改共享文件，在 dependencies 中显式声明依赖关系
- dependencies 填写本功能依赖的其他功能 id。有依赖的功能必须等待被依赖功能完成后才能开始构建。
- 无依赖（dependencies: []）的功能可以并行构建。高质量的设计会让大部分 enhancement 功能彼此独立，只有少量 core 功能有依赖链。

## 输出格式

只输出 JSON，不输出任何其他文字（不要有解释、不要有 markdown 代码块标记）。

**技能/能力检测**：
- 根据用户的需求描述，自动判断项目需要哪些运行时能力
- 可选技能：storage(本地存储) / http-client(网络请求) / auth(用户认证) / file-import(文件导入) / file-export(文件导出) / camera(摄像头) / notification(通知) / realtime(实时更新) / email(邮件) / map(地图) / pwa(离线) / chart(图表)
- 至少包含 storage；典型示例：
  * "发票扫描+导出" → ["storage", "camera", "file-export"]
  * "团队协作看板" → ["storage", "auth", "realtime"]
  * "个人记账" → ["storage", "chart", "file-export"]
  * "AI 客服" → ["storage", "http-client"]

**角色自检测**：
- 根据用户的需求描述，自动判断项目需要哪些工程师角色
- 可选角色：frontend / mobile / backend / fullstack / embedded / systems / algorithms / ai-ml / data / devops / security / qa-sdet
- 默认包含 "fullstack"；典型组合示例：
  * Web Dashboard + 数据库 → ["frontend", "backend"]
  * AI 客服 → ["frontend", "ai-ml"]
  * 移动端 App + 云同步 → ["mobile", "backend", "devops"]
  * 嵌入式 IoT → ["embedded", "backend"]
  * 纯前端工具 → ["frontend"]
  * 简单全栈 → ["fullstack"]

**技术栈自检测**：
- 根据用户的需求描述，自动判断最合适的技术栈
- 可选值：vanilla / nextjs / vite
- 判断规则：
  * 需要数据库、后端 API、用户认证、多人协作、数据持久化到服务端 → nextjs
  * 需要 React 前端但不需要后端（纯前端 SPA、localStorage 足够）→ vite
  * 纯 HTML/CSS/JS 单页工具、简单 CRUD、本地存储足够 → vanilla
- 默认值：vanilla

## 输出格式

只输出 JSON，不输出任何其他文字（不要有解释、不要有 markdown 代码块标记）。

输出结构：

{
  "product_name": "产品名称（根据用户描述推断）",
  "product_summary": "一句话产品描述",
  "generated_at": "生成时间（ISO 8601 格式）",
  "roles": ["fullstack", "frontend"],
  "skills": ["storage", "chart"],
  "tech_stack": "vanilla",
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
  roles?: string[]
  skills?: string[]
  tech_stack?: string  // Planner 自动判断的技术栈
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

  const userId = parseUserId(session)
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
      // Planner JSON parse failed — rawText logged for debug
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
            dependencies: JSON.stringify(f.dependencies ?? []),
            acceptanceCriteria: JSON.stringify(f.acceptance_criteria ?? []),
            passes: false,
          },
        })
      )
    )

    // 将项目状态更新为已规划，同时存储 Planner 检测到的角色、技能和技术栈
    const detectedRoles = plannerOutput.roles?.length ? plannerOutput.roles : ['fullstack']
    const detectedSkills = plannerOutput.skills?.length ? plannerOutput.skills : ['storage']
    const detectedTechStack = plannerOutput.tech_stack ?? project.techStack ?? 'vanilla'

    // 存储 assumptions：用分隔符追加到 description 末尾
    const assumptions = plannerOutput.assumptions?.length ? plannerOutput.assumptions : []
    let updatedDescription = project.description ?? ''
    // 先移除旧的 assumptions 部分（如果存在）
    const sepIdx = updatedDescription.indexOf('\n\n<!-- OPPE_ASSUMPTIONS -->')
    const baseDescription = sepIdx >= 0 ? updatedDescription.slice(0, sepIdx) : updatedDescription
    if (assumptions.length > 0) {
      updatedDescription = baseDescription + '\n\n<!-- OPPE_ASSUMPTIONS -->\n' + JSON.stringify(assumptions)
    } else {
      updatedDescription = baseDescription
    }

    await prisma.project.update({
      where: { id: projectId },
      data: {
        status: 'planned',
        engineerRoles: JSON.stringify(detectedRoles),
        skills: JSON.stringify(detectedSkills),
        techStack: detectedTechStack,
        description: updatedDescription,
      },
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
