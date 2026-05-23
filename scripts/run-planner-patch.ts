/**
 * 补充生成 数据与分析 + 分享与协作 两个方向的功能
 * 用法：npx tsx scripts/run-planner-patch.ts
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
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (!process.env[key]) process.env[key] = val
  }
}

loadEnvLocal()

const SYSTEM_PROMPT = `你是 OPPE 产品的 Planner Agent。根据给定的功能方向，输出严格 JSON 格式的功能列表。

## 输出格式（只输出 JSON，不加 markdown 代码块标记，不加任何说明文字）

{
  "features": [
    {
      "id": "043",
      "category": "core",
      "priority": 1,
      "dependencies": [],
      "description": "用户能做什么（一句话，用户视角，主语是用户）",
      "steps": [
        "打开页面 URL，执行操作，预期结果"
      ],
      "passes": false
    }
  ]
}

字段说明：
- id：三位数字字符串，从给定起始编号开始递增
- category：只能是 core、enhancement、ux 之一（不加引号内的引号）
- priority：正整数
- dependencies：依赖的功能 id 数组，无依赖填 []
- steps：仅 1 个字符串，一句话描述操作步骤
- passes：固定 false`

const CONTEXT = `OPPE 是一个让非程序员通过 AI Agent 自动生成 Web 工具的平台。技术栈：Next.js 14 + TypeScript + Prisma + SQLite + Tailwind + shadcn/ui。`

const DIRECTIONS = [
  {
    name: '数据与分析',
    prompt: `${CONTEXT}

为【数据与分析】方向生成恰好 5 条功能，id 从 043 开始（043 044 045 046 047）。

需求：
1. 工具数据记录页面按字段列头排序（升降序切换）
2. 工具数据记录按关键词前端过滤筛选
3. 将工具全部数据记录导出为 CSV 文件下载
4. 批量勾选并删除多条数据记录
5. Dashboard 项目卡片显示该工具的数据记录总条数

只输出 5 条，id 严格为 043-047。`,
  },
  {
    name: '分享与协作',
    prompt: `${CONTEXT}

为【分享与协作】方向生成恰好 5 条功能，id 从 048 开始（048 049 050 051 052）。

需求：
1. 工具创建者在工具页面切换公开/私有状态
2. 公开工具可被未登录用户直接访问和提交数据
3. 私有工具未登录用户访问时跳转登录页
4. 工具页面展示公开/私有状态标识
5. 公开工具的分享链接可一键复制

只输出 5 条，id 严格为 048-052。`,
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

async function callPlanner(client: Anthropic, model: string, prompt: string, startId: number): Promise<PlannerFeature[]> {
  let fullText = ''
  process.stdout.write('  生成中')

  const stream = client.messages.stream({
    model,
    max_tokens: 3072,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
  })

  for await (const chunk of stream) {
    if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
      fullText += chunk.delta.text
      process.stdout.write('.')
    }
  }
  process.stdout.write('\n')

  const start = fullText.indexOf('{')
  const end = fullText.lastIndexOf('}')
  if (start === -1 || end === -1) throw new Error('未找到 JSON')

  let parsed: { features: PlannerFeature[] }
  try {
    parsed = JSON.parse(fullText.slice(start, end + 1)) as { features: PlannerFeature[] }
  } catch {
    console.error('  解析失败，原始输出（前 600 字）：', fullText.slice(0, 600))
    throw new Error('JSON 解析失败')
  }

  // 强制重新编号
  return parsed.features.map((f, idx) => ({
    ...f,
    id: String(startId + idx).padStart(3, '0'),
    passes: false as const,
  }))
}

async function main() {
  const apiKey = process.env.ANTHROPIC_AUTH_TOKEN ?? process.env.ANTHROPIC_API_KEY
  if (!apiKey) { console.error('❌ 未找到 API Key'); process.exit(1) }

  const baseURL = process.env.ANTHROPIC_BASE_URL
  const model = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6'
  const client = new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}) })

  const featureListPath = path.join(process.cwd(), 'feature_list.json')
  const existing: ExistingFeature[] = JSON.parse(fs.readFileSync(featureListPath, 'utf-8'))

  let currentId = parseInt(existing[existing.length - 1].id, 10) + 1
  const allNew: PlannerFeature[] = []

  for (const dir of DIRECTIONS) {
    console.log(`\n📋 方向：${dir.name}（id 从 ${String(currentId).padStart(3, '0')} 开始）`)
    try {
      const features = await callPlanner(client, model, dir.prompt, currentId)
      features.forEach((f) => console.log(`  [${f.id}] [${f.category}] ${f.description}`))
      allNew.push(...features)
      currentId += features.length
    } catch (err) {
      console.error(`  ❌ 失败：${err instanceof Error ? err.message : err}`)
    }
  }

  if (allNew.length === 0) { console.error('\n❌ 没有生成任何新功能'); process.exit(1) }

  const merged = [...existing, ...allNew]
  fs.writeFileSync(featureListPath, JSON.stringify(merged, null, 2), 'utf-8')
  console.log(`\n✅ feature_list.json 已更新：${existing.length} → ${merged.length} 条功能`)
  console.log(`   新增 ID 范围：${allNew[0].id} ~ ${allNew[allNew.length - 1].id}`)
}

main().catch((err) => { console.error('❌', err instanceof Error ? err.message : err); process.exit(1) })
