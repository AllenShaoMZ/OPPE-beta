import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { callLLM, AgentError } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'
import { getRoleByKey } from '@/lib/role-prompts'

const PLANNER_SYSTEM_PROMPT = `你是 OPPE Planner Agent。将用户的产品描述展开为完整的功能规格，只输出纯 JSON（禁止 markdown 围栏、禁止解释文字）。

## 规则
- 10-20 条功能，分类比例 core 60% / enhancement 30% / ux 10%
- priority 从 1 递增；dependencies 为依赖的功能 id 数组（无依赖填 []）
- 每条功能含 2-3 个 steps（含具体 URL/操作）和 2-3 条 acceptance_criteria
- 模块独立性：优先新建独立文件，避免修改核心共享文件；有依赖的功能声明 dependencies
- assumptions 数组记录 Planner 所做的假设

## 自动检测
- skills：从 [storage, http-client, auth, file-import, file-export, camera, notification, realtime, email, map, pwa, chart] 中按需选择，至少含 storage
- roles：从 [frontend, mobile, backend, fullstack, embedded, systems, algorithms, ai-ml, data, devops, security, qa-sdet] 中按需选择，默认含 fullstack
- tech_stack：vanilla(纯前端/本地存储) / vite(React SPA) / nextjs(需后端/DB/Auth)，默认 vanilla

## 输出结构
{
  "product_name": "产品名称",
  "product_summary": "一句话描述",
  "generated_at": "ISO 8601 时间",
  "roles": ["fullstack"],
  "skills": ["storage"],
  "tech_stack": "vanilla",
  "features": [{
    "id": "001",
    "category": "core|enhancement|ux",
    "priority": 1,
    "dependencies": [],
    "description": "用户能做什么（用户视角）",
    "steps": ["具体操作步骤，含 URL"],
    "acceptance_criteria": ["可验证的验收标准"],
    "passes": false
  }],
  "assumptions": ["假设..."]
}`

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
