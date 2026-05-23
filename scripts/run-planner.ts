/**
 * 为 OPPE 第二阶段运行 Planner，分 4 次小调用生成新功能并追加到 feature_list.json
 * 用法：npx tsx scripts/run-planner.ts
 */

import fs from 'fs'
import path from 'path'
import Anthropic from '@anthropic-ai/sdk'

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (!process.env[key]) process.env[key] = value
  }
}

loadEnvLocal()

const SYSTEM_PROMPT = `你是 OPPE 产品的 Planner Agent。根据给定的功能方向，输出严格 JSON 格式的功能列表。

## 输出格式（只输出 JSON，不加 markdown 代码块标记，不加任何说明文字）

{
  "features": [
    {
      "id": "031",
      "category": "core",
      "priority": 1,
      "dependencies": [],
      "description": "用户能做什么（一句话，用户视角，主语是"用户"）",
      "steps": [
        "打开页面 URL，执行操作，预期结果"
      ],
      "passes": false
    }
  ]
}

字段说明：
- id：三位数字字符串，从给定起始编号开始递增
- category：只能是 "core"、"enhancement"、"ux" 之一
- priority：正整数
- dependencies：依赖的功能 id 数组，无依赖填 []
- steps：1-2 个字符串，每条是一个可机械执行的操作步骤
- passes：固定 false`

const CONTEXT = `OPPE 是一个让非程序员通过 AI Agent 自动生成 Web 工具的平台。
已实现功能（id 001-030）：注册/登录、创建项目、Planner 规划、Builder+QA 实时构建（SSE）、生成工具链接、Dashboard 项目列表。
技术栈：Next.js 14 App Router + TypeScript + Prisma + SQLite + NextAuth.js v5 + Anthropic SDK + Tailwind + shadcn/ui。`

const DIRECTIONS = [
  {
    name: '工具管理',
    prompt: `${CONTEXT}

请为【工具管理】方向生成 5-6 条功能，id 从 {START} 开始。

功能方向：用户可以对已生成的工具进行生命周期管理，包括：
- 重命名工具（修改 project.name）
- 删除工具及其全部数据记录（含确认对话框）
- 在 /tools/[id] 页面顶部展示工具元信息（生成时间、功能数量、数据记录总数）
- 基于现有工具重新触发 Builder 构建（覆盖更新现有工具）

分类比例：约 60% core，30% enhancement，10% ux。`,
  },
  {
    name: '数据与分析',
    prompt: `${CONTEXT}

请为【数据与分析】方向生成 5-6 条功能，id 从 {START} 开始。

功能方向：
- 工具数据记录页面支持按字段列头排序（升序/降序切换）
- 工具数据记录支持按关键词筛选（前端过滤）
- 用户可以将工具的全部数据记录导出为 CSV 文件下载
- 用户可以勾选多条记录并批量删除
- Dashboard 项目卡片上显示该工具的数据记录总条数

分类比例：约 60% core，30% enhancement，10% ux。`,
  },
  {
    name: '分享与协作',
    prompt: `${CONTEXT}

请为【分享与协作】方向生成 5-6 条功能，id 从 {START} 开始。

功能方向：
- 工具创建者可以在工具页面将工具切换为"公开"或"私有"状态
- 公开工具通过 /tools/[id] 链接可被未登录用户直接访问和提交数据（不需要登录）
- 私有工具只有创建者登录后可访问，未登录用户访问时跳转到登录页
- 工具页面显示当前公开/私有状态标识

分类比例：约 60% core，30% enhancement，10% ux。`,
  },
  {
    name: '构建质量',
    prompt: `${CONTEXT}

请为【构建质量】方向生成 5-6 条功能，id 从 {START} 开始。

功能方向：
- 构建失败时 BuildProgress 组件显示具体错误原因（区分 QA 失败和系统错误）
- 用户可以对失败的整个项目一键重新触发构建（重置所有功能 passes=false 并重新执行 Builder）
- Dashboard 项目卡片上显示构建状态角标（构建中 / 已完成 / 失败）
- 构建完成后展示本次构建的总耗时

分类比例：约 50% core，30% enhancement，20% ux。`,
  },
]

interface PlannerFeature {
  id: string
  category: string
  priority: number
  dependencies: string[]
  description: string
  steps: string[]
  passes: boolean
}

interface ExistingFeature {
  id: string
  category: string
  priority?: number
  dependencies?: string[]
  description: string
  steps: string[]
  passes: boolean
}

async function callPlanner(
  client: Anthropic,
  model: string,
  prompt: string
): Promise<PlannerFeature[]> {
  let fullText = ''
  process.stdout.write('  生成中')

  const stream = client.messages.stream({
    model,
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
  })

  for await (const chunk of stream) {
    if (
      chunk.type === 'content_block_delta' &&
      chunk.delta.type === 'text_delta'
    ) {
      fullText += chunk.delta.text
      process.stdout.write('.')
    }
  }
  process.stdout.write('\n')

  const jsonText = fullText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  // 提取第一个 { 到最后一个 } 之间的内容，容错模型多余输出
  const start = jsonText.indexOf('{')
  const end = jsonText.lastIndexOf('}')
  if (start === -1 || end === -1) {
    console.error('\n  原始输出（前 300 字）：', jsonText.slice(0, 300))
    throw new Error('未找到 JSON 对象')
  }
  const extracted = jsonText.slice(start, end + 1)

  let parsed: { features: PlannerFeature[] }
  try {
    parsed = JSON.parse(extracted) as { features: PlannerFeature[] }
  } catch {
    console.error('\n  解析失败，原始 JSON（前 400 字）：', extracted.slice(0, 400))
    throw new Error('JSON 解析失败')
  }
  return parsed.features
}

async function main() {
  const apiKey = process.env.ANTHROPIC_AUTH_TOKEN ?? process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    console.error('❌ 未找到 ANTHROPIC_AUTH_TOKEN 或 ANTHROPIC_API_KEY')
    process.exit(1)
  }

  const baseURL = process.env.ANTHROPIC_BASE_URL
  const model = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6'

  const client = new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}) })

  const featureListPath = path.join(process.cwd(), 'feature_list.json')
  const existing: ExistingFeature[] = JSON.parse(fs.readFileSync(featureListPath, 'utf-8'))

  let currentId = parseInt(existing[existing.length - 1].id, 10)
  const allNew: PlannerFeature[] = []

  for (const direction of DIRECTIONS) {
    console.log(`\n📋 方向：${direction.name}（id 从 ${String(currentId + 1).padStart(3, '0')} 开始）`)
    const prompt = direction.prompt.replace('{START}', String(currentId + 1).padStart(3, '0'))

    let features: PlannerFeature[]
    try {
      features = await callPlanner(client, model, prompt)
    } catch (err) {
      console.error(`  ❌ 失败：${err instanceof Error ? err.message : err}`)
      continue
    }

    // 重新编号，确保连续
    const renumbered = features.map((f, idx) => ({
      ...f,
      id: String(currentId + idx + 1).padStart(3, '0'),
      passes: false as const,
    }))

    renumbered.forEach((f) => {
      console.log(`  [${f.id}] [${f.category}] ${f.description}`)
    })

    allNew.push(...renumbered)
    currentId += renumbered.length
  }

  if (allNew.length === 0) {
    console.error('\n❌ 没有生成任何新功能')
    process.exit(1)
  }

  const merged = [...existing, ...allNew]
  fs.writeFileSync(featureListPath, JSON.stringify(merged, null, 2), 'utf-8')

  console.log(`\n✅ feature_list.json 已更新：${existing.length} → ${merged.length} 条功能`)
  console.log(
    `   新增 ID 范围：${allNew[0].id} ~ ${allNew[allNew.length - 1].id}`
  )
}

main().catch((err) => {
  console.error('❌ 运行失败：', err instanceof Error ? err.message : err)
  process.exit(1)
})
