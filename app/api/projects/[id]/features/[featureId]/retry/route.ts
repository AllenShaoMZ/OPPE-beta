import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { callLLM } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'
import { getBuilderPrompt, getQAPrompt } from '@/lib/prompts'
import { runBrowserCheck, buildEvidenceQAPrompt } from '@/lib/qa-runner'
import type { BuilderSelfAssessment } from '@/types'
import fs from 'fs'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string; featureId: string }>
}

interface GeneratedFile {
  path: string
  content: string
}

interface BuilderOutput {
  files: GeneratedFile[]
  plan: string
  selfAssessment: BuilderSelfAssessment
}

interface QAOutput {
  criteria_results: Array<{ criterion: string; result: string; reason: string }>
  scores: { functional: number; data_correctness: number; ux: number; visual: number }
  passes: boolean
  reason: string
}

function stripFences(raw: string) {
  return raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
}

const RETRY_ALLOWED_SUFFIXES = [
  '.html', '.css', '.js', '.mjs', '.cjs',
  '.json', '.ts', '.tsx', '.jsx',
  '.md', '.txt', '.svg', '.xml',
  '.prisma', '.toml',
]
const RETRY_ALLOWED_FILENAMES = new Set(['.gitignore', '.env.example', '.env'])

function safePath(base: string, rel: string): string | null {
  const normalized = path.normalize(rel).replace(/\\/g, '/')
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) return null
  const basename = path.basename(normalized).toLowerCase()
  if (RETRY_ALLOWED_FILENAMES.has(basename)) return path.join(base, normalized)
  const ext = path.extname(normalized).toLowerCase()
  if (RETRY_ALLOWED_SUFFIXES.includes(ext)) return path.join(base, normalized)
  return null
}

function readProjectFiles(dir: string, base = ''): GeneratedFile[] {
  const result: GeneratedFile[] = []
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const rel = base ? `${base}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        result.push(...readProjectFiles(full, rel))
      } else if (entry.isFile()) {
        try {
          const content = fs.readFileSync(full, 'utf-8')
          result.push({ path: rel, content: content.slice(0, 6000) })
        } catch { /* skip */ }
      }
    }
  } catch { /* dir doesn't exist yet */ }
  return result
}

// POST /api/projects/[id]/features/[featureId]/retry
export async function POST(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id, featureId } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: '无效的项目 ID' }, { status: 400 })
  }

  const userId = parseUserId(session)

  const [project, activeConfig] = await Promise.all([
    prisma.project.findFirst({ where: { id: projectId, userId } }),
    prisma.lLMConfig.findFirst({ where: { userId, isActive: true } }),
  ])

  if (!project) return NextResponse.json({ error: '项目不存在' }, { status: 404 })
  if (!activeConfig) {
    return NextResponse.json({ error: '请先在设置中配置并激活一个 LLM 配置' }, { status: 400 })
  }

  const feature = await prisma.feature.findFirst({ where: { projectId, featureId } })
  if (!feature) return NextResponse.json({ error: '功能不存在' }, { status: 404 })
  if (feature.passes) return NextResponse.json({ error: '该功能已通过验证，无需重试' }, { status: 400 })

  const providerType = activeConfig.providerType as ProviderType
  const criteria = JSON.parse(feature.acceptanceCriteria ?? '[]') as string[]
  const steps = JSON.parse(feature.steps ?? '[]') as string[]
  const outputDir = (project as { outputDirectory?: string | null }).outputDirectory ?? null

  // 上次 QA 失败原因
  let prevQAReason = ''
  try {
    const prevQA = JSON.parse(feature.qaReport ?? '{}') as { reason?: string }
    prevQAReason = prevQA.reason ?? ''
  } catch {}

  // Read existing project files for Builder context
  const existingFiles = outputDir ? readProjectFiles(outputDir) : []

  const fileContext =
    existingFiles.length > 0
      ? ['当前已有文件：', ...existingFiles.map((f) => `--- ${f.path} ---\n${f.content}`)]
      : ['当前还没有任何文件（这是第一个功能，请生成完整的初始 index.html）']

  const builderPrompt = [
    `工具名称：${project.name}`,
    ``,
    `本次需实现的功能：${feature.description}`,
    ``,
    `操作步骤：`,
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ``,
    ...fileContext,
    ...(prevQAReason ? [``, `上次 QA 失败原因（本次必须针对性修复）：`, prevQAReason] : []),
  ].join('\n')

  // Builder LLM call
  let builderOutput: BuilderOutput
  try {
    const raw = await callLLM({
      providerType,
      apiKey: decryptApiKey(activeConfig.apiKey),
      model: activeConfig.model,
      baseUrl: activeConfig.baseUrl,
      system: getBuilderPrompt(
        (project as { techStack?: string }).techStack ?? 'vanilla',
        JSON.parse((project as { engineerRoles?: string }).engineerRoles ?? '["fullstack"]') as string[],
        JSON.parse((project as { skills?: string }).skills ?? '["storage"]') as string[]
      ),
      prompt: builderPrompt,
      maxTokens: 8192,
      signal: AbortSignal.timeout(120_000),
    })
    builderOutput = JSON.parse(stripFences(raw)) as BuilderOutput
    if (!Array.isArray(builderOutput.files)) builderOutput.files = []
  } catch {
    builderOutput = { files: [], plan: '实现方案解析失败', selfAssessment: { criteria_results: [], notes: '' } }
  }

  // Write generated files to disk
  const writtenFiles: GeneratedFile[] = []
  if (outputDir && builderOutput.files.length > 0) {
    for (const file of builderOutput.files) {
      const dest = safePath(outputDir, file.path)
      if (!dest) continue
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, file.content, 'utf-8')
        writtenFiles.push(file)
      } catch { /* skip */ }
    }
  }

  // QA — vanilla 用 Playwright 实测，其他用 LLM 代码审查
  let qaOutput: QAOutput
  const techStack = (project as { techStack?: string }).techStack ?? 'vanilla'

  if (techStack === 'vanilla' && outputDir) {
    // 用 Playwright 实际打开页面验证
    const indexPath = path.join(outputDir, 'index.html')
    const evidence = await runBrowserCheck(indexPath)

    try {
      const raw = await callLLM({
        providerType,
        apiKey: decryptApiKey(activeConfig.apiKey),
        model: activeConfig.model,
        baseUrl: activeConfig.baseUrl,
        system: getQAPrompt(techStack, true),
        prompt: buildEvidenceQAPrompt(feature.description, criteria, evidence, builderOutput.plan, builderOutput.selfAssessment),
        maxTokens: 4096,
        signal: AbortSignal.timeout(120_000),
      })
      qaOutput = JSON.parse(stripFences(raw)) as QAOutput
    } catch {
      qaOutput = {
        criteria_results: [],
        scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 },
        passes: false,
        reason: 'QA 评估解析失败',
      }
    }
  } else {
    // nextjs / vite：LLM 审查代码文本
    const qaFiles = writtenFiles.length > 0 ? writtenFiles : (outputDir ? readProjectFiles(outputDir) : [])
    const qaPrompt = [
      `功能描述：${feature.description}`,
      ``,
      `验收标准：`,
      ...criteria.map((c, i) => `${i + 1}. ${c}`),
      ``,
      `Builder 的实现说明：${builderOutput.plan}`,
      ``,
      ...(qaFiles.length > 0
        ? ['Builder 生成/修改的文件内容：', ...qaFiles.map((f) => `--- ${f.path} ---\n${f.content}`)]
        : []),
      ...(builderOutput.selfAssessment?.criteria_results?.length
        ? [
            ``,
            `Builder 自评（每条验收标准的自我检查）：`,
            ...builderOutput.selfAssessment.criteria_results.map(
              (cr) => `- [${cr.result}] ${cr.criterion} — ${(cr as { note?: string }).note ?? ''}`
            ),
          ]
        : []),
    ].join('\n')

    try {
      const raw = await callLLM({
        providerType,
        apiKey: decryptApiKey(activeConfig.apiKey),
        model: activeConfig.model,
        baseUrl: activeConfig.baseUrl,
        system: getQAPrompt(techStack),
        prompt: qaPrompt,
        maxTokens: 4096,
        signal: AbortSignal.timeout(120_000),
      })
      qaOutput = JSON.parse(stripFences(raw)) as QAOutput
    } catch {
      qaOutput = {
        criteria_results: [],
        scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 },
        passes: false,
        reason: 'QA 评估解析失败',
      }
    }
  }

  const updated = await prisma.feature.update({
    where: { id: feature.id },
    data: {
      buildReport: JSON.stringify(builderOutput),
      qaReport: JSON.stringify(qaOutput),
      passes: qaOutput.passes,
    },
  })

  return NextResponse.json({
    passes: updated.passes,
    scores: qaOutput.scores,
    reason: qaOutput.reason,
    plan: builderOutput.plan,
    filesWritten: writtenFiles.map((f) => f.path),
  })
}
