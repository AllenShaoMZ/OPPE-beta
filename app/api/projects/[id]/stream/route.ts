import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sseEvent } from '@/lib/sse'
import { parseUserId } from '@/lib/utils'
import { callLLM, AgentError } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'
import { getBuilderPrompt, getQAPrompt } from '@/lib/prompts'
import { runBrowserCheck, buildEvidenceQAPrompt } from '@/lib/qa-runner'
import { startSandbox, stopSandbox } from '@/lib/sandbox'
import { computeWaves, type BuildFeature } from '@/lib/build-coordinator'
import { activeBuilds } from '@/lib/build-cancel'
import type { ToolSchema, BuilderSelfAssessment, FailureCategory } from '@/types'
import fs from 'fs'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string }>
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

interface QAScores {
  functional: number
  data_correctness: number
  ux: number
  visual: number
}

interface QAOutput {
  criteria_results: Array<{ criterion: string; result: string; reason: string }>
  scores: QAScores
  passes: boolean
  reason: string
  /** QA 权威来源 — browser: 浏览器实际验证, llm_review: LLM 代码审查, sandbox: 沙箱最终验证 */
  authority?: 'browser' | 'llm_review' | 'sandbox'
  /** 失败原因分类 */
  failureCategory?: string
  /** 失败原因摘要（摘取前100字符） */
  failureSummary?: string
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

// Allowed file suffixes the Builder may write
const ALLOWED_SUFFIXES = [
  '.html', '.css', '.js', '.mjs', '.cjs',
  '.json', '.ts', '.tsx', '.jsx',
  '.md', '.txt', '.svg', '.xml',
  '.prisma', '.toml',
]

// Special filenames allowed regardless of extension
const ALLOWED_FILENAMES = new Set([
  '.gitignore',
  '.env.example',
  '.env',
])

// Sanitize a relative file path: prevent traversal and restrict to allowed types
function safePath(base: string, rel: string): string | null {
  const normalized = path.normalize(rel).replace(/\\/g, '/')
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) return null

  const basename = path.basename(normalized).toLowerCase()
  // Allow known special filenames
  if (ALLOWED_FILENAMES.has(basename)) return path.join(base, normalized)

  // Allow known extensions
  const ext = path.extname(normalized).toLowerCase()
  if (ALLOWED_SUFFIXES.includes(ext)) return path.join(base, normalized)

  return null
}

// Validate that outputDirectory is a safe absolute path (not the fs root or suspiciously short)
function isSafeOutputDir(dir: string): boolean {
  if (!path.isAbsolute(dir)) return false
  const normalized = path.normalize(dir)
  // Reject root-level paths and very short paths (e.g. "/" "C:\\" "C:/")
  const parts = normalized.split(path.sep).filter(Boolean)
  return parts.length >= 2
}

// Read existing project files (skip .oppe-build/ and hidden dirs)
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
          result.push({ path: rel, content: content.slice(0, 6000) }) // truncate very large files
        } catch {
          // skip unreadable files
        }
      }
    }
  } catch {
    // directory doesn't exist yet
  }
  return result
}

function buildCodeBuilderPrompt(
  feature: { description: string; steps: string },
  criteria: string[],
  toolName: string,
  existingFiles: GeneratedFile[],
  prevQA?: { reason: string; criteria_results: Array<{ criterion: string; result: string; reason: string }> }
): string {
  const steps = JSON.parse(feature.steps) as string[]
  const fileContext =
    existingFiles.length > 0
      ? [
          '当前已有文件：',
          ...existingFiles.map((f) => `--- ${f.path} ---\n${f.content}`),
        ]
      : ['当前还没有任何文件（这是第一个功能，请生成完整的初始 index.html）']

  const prevQABlock = prevQA
    ? [
        ``,
        `上次 QA 验证失败，以下是逐条验收标准的结果（本次必须针对性修复）：`,
        ...prevQA.criteria_results.map(
          (cr) => `- [${cr.result === 'pass' ? '✅' : '❌'}] ${cr.criterion} — ${cr.reason}`
        ),
        ``,
        `总评：${prevQA.reason}`,
      ]
    : []

  return [
    `工具名称：${toolName}`,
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
    ...prevQABlock,
  ].join('\n')
}

function buildCodeQAPrompt(
  feature: { description: string },
  criteria: string[],
  generatedFiles: GeneratedFile[],
  builderPlan: string,
  selfAssessment?: BuilderSelfAssessment
): string {
  const selfAssessmentBlock = selfAssessment?.criteria_results?.length
    ? [
        ``,
        `Builder 自评（每条验收标准的自我检查）：`,
        ...selfAssessment.criteria_results.map(
          (cr) => `- [${cr.result}] ${cr.criterion} — ${(cr as { note?: string }).note ?? ''}`
        ),
      ]
    : []

  return [
    `功能描述：${feature.description}`,
    ``,
    `验收标准：`,
    ...criteria.map((c, i) => `${i + 1}. ${c}`),
    ``,
    `Builder 的实现说明：${builderPlan}`,
    ``,
    `Builder 生成/修改的文件内容：`,
    ...generatedFiles.map((f) => `--- ${f.path} ---\n${f.content}`),
    ...selfAssessmentBlock,
  ].join('\n')
}

/**
 * 分类构建失败原因 — 根据 QA 报告和 Builder 报告的文本内容自动归类。
 * 返回 `{ failureCategory, failureSummary }`。
 */
function classifyFailure(qaText: string, builderText: string): { failureCategory: string; failureSummary: string } {
  const combined = `${qaText}\n${builderText}`.toLowerCase()
  const summary = combined.trim().slice(0, 100)

  // 空输出检测：buildReport 为空或仅空白
  const builderTrimmed = builderText.trim()
  if (!builderTrimmed || builderTrimmed === '{}' || builderTrimmed === '[]') {
    return { failureCategory: 'empty_output', failureSummary: summary || '(空输出)' }
  }

  // 代码错误关键词
  const codeErrorPatterns = [
    'typeerror', 'referenceerror', 'syntaxerror',
    '编译错误', 'import', 'undefined', 'cannot read',
  ]
  if (codeErrorPatterns.some((p) => combined.includes(p))) {
    return { failureCategory: 'code_error', failureSummary: summary }
  }

  // 环境问题关键词
  const envPatterns = [
    'timeout', 'connect', 'econnrefused', 'enotfound',
    'fetch failed', 'network', 'port',
  ]
  if (envPatterns.some((p) => combined.includes(p))) {
    return { failureCategory: 'env_issue', failureSummary: summary }
  }

  // QA 验收标准不达标
  const qaPatterns = ['不符合验收标准', '验收标准', 'criteria']
  if (qaPatterns.some((p) => combined.includes(p))) {
    return { failureCategory: 'qa_criteria', failureSummary: summary }
  }

  return { failureCategory: 'unknown', failureSummary: summary }
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return new Response(JSON.stringify({ error: 'Invalid project id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const userId = parseUserId(session)

  const activeConfig = await prisma.lLMConfig.findFirst({ where: { userId, isActive: true } })
  if (!activeConfig) {
    return new Response(JSON.stringify({ error: '请先在设置中配置并激活一个 LLM 配置' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const providerType = activeConfig.providerType as ProviderType

  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: {
      features: { orderBy: { priority: 'asc' } },
    },
  })

  if (!project) {
    return new Response(JSON.stringify({ error: 'Project not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (project.status !== 'building') {
    return new Response(
      JSON.stringify({
        error: `Project status is '${project.status}', must be 'building' to stream progress`,
      }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  // 过滤掉已通过的功能（支持断点恢复：passes=true 的功能不再重建）
  const allFeatures = project.features
  const features = allFeatures.filter((f) => !f.passes)
  if (features.length < allFeatures.length) {
    // 有已通过的功能 → 这是恢复构建
    const skipped = allFeatures.length - features.length
    // 将已通过功能的 ID 记入 passedFeatureIds（用于 ToolSchema 生成）
    allFeatures.filter((f) => f.passes).forEach((f) => passedFeatureIds.add(f.id))
  }
  const rawOutputDir = (project as { outputDirectory?: string | null }).outputDirectory ?? null
  // Reject outputDirectory if it's not a safe absolute path
  const outputDir = rawOutputDir && isSafeOutputDir(rawOutputDir) ? rawOutputDir : null
  const passedFeatureIds = new Set<number>()
  const MAX_ROUNDS = 3

  /**
   * 组合 AbortSignal：将超时信号与外部取消信号合并。
   * 任一信号 abort 都会触发合并后的信号。
   */
  function composeSignal(timeoutMs: number, cancelSignal?: AbortSignal): AbortSignal {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => {
      controller.abort(new DOMException('Timeout', 'TimeoutError'))
    }, timeoutMs)

    if (cancelSignal) {
      if (cancelSignal.aborted) {
        clearTimeout(timeoutId)
        controller.abort(cancelSignal.reason)
      } else {
        cancelSignal.addEventListener('abort', () => {
          clearTimeout(timeoutId)
          controller.abort(cancelSignal.reason)
        }, { once: true })
      }
    }

    return controller.signal
  }

  /** 构建单个功能（含最多 MAX_ROUNDS 轮 Builder→QA 重试）。返回最终结果，不写盘。 */
  // project 和 activeConfig 在调用前已校验非空（route handler 顶部 401/400 返回）
  const _project = project!
  const _activeConfig = activeConfig!

  async function buildSingleFeature(
    feature: typeof features[number],
    criteria: string[],
    push: (chunk: string) => void,
    outputDir: string | null,
    buildArtifactDir: string | null,
    cancelSignal?: AbortSignal,
  ): Promise<{
    feature: typeof features[number]
    finalBuilderOutput: BuilderOutput
    finalQAOutput: QAOutput
    collectedFiles: GeneratedFile[]
  }> {
    let prevQA: QAOutput | null = null
    let finalBuilderOutput: BuilderOutput | null = null
    let finalQAOutput: QAOutput | null = null
    const collectedFiles: GeneratedFile[] = []

    for (let round = 1; round <= MAX_ROUNDS; round++) {
      push(sseEvent({ type: 'builder_start', feature_id: feature.featureId, description: feature.description, round }))

      const existingFiles = outputDir ? readProjectFiles(outputDir) : []

      let builderOutput: BuilderOutput
      try {
        const raw = await callLLM({
          providerType,
          apiKey: decryptApiKey(_activeConfig.apiKey),
          model: _activeConfig.model,
          baseUrl: _activeConfig.baseUrl,
          system: getBuilderPrompt(
            _project.techStack ?? 'vanilla',
            JSON.parse((_project as { engineerRoles?: string }).engineerRoles ?? '["fullstack"]') as string[],
            JSON.parse((_project as { skills?: string }).skills ?? '["storage"]') as string[],
            _project.name,
            _project.description ?? undefined,
            (() => {
              const passed = allFeatures.filter(f => passedFeatureIds.has(f.id))
              return passed.length > 0 ? passed.map(f => `- ${f.description}`).join('\n') : undefined
            })(),
          ),
          prompt: buildCodeBuilderPrompt(feature, criteria, _project.name, existingFiles, prevQA ?? undefined),
          maxTokens: 16384,
          signal: composeSignal(180_000, cancelSignal),
        })
        builderOutput = JSON.parse(stripFences(raw)) as BuilderOutput
        if (!Array.isArray(builderOutput.files)) builderOutput.files = []
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err)
        const agentErr = err instanceof AgentError ? err : null
        const errorDetail = agentErr
          ? `[${agentErr.code}] ${agentErr.message}（${agentErr.retryable ? '可重试' : '不可重试'}）`
          : `Builder LLM 调用或解析失败：${errMsg}`
        push(sseEvent({ type: 'error', message: errorDetail, code: agentErr?.code ?? 'JSON_PARSE_FAILED' }))
        builderOutput = {
          files: [],
          plan: errorDetail,
          selfAssessment: { criteria_results: [], notes: errorDetail },
        }
      }

      if (outputDir && builderOutput.files.length > 0) {
        for (const file of builderOutput.files) {
          const dest = safePath(outputDir, file.path)
          if (!dest) continue
          collectedFiles.push(file)
          // 立即写盘 — QA 需要从磁盘读取文件进行浏览器验证
          try {
            fs.mkdirSync(path.dirname(dest), { recursive: true })
            fs.writeFileSync(dest, file.content, 'utf-8')
          } catch (writeErr) {
            push(sseEvent({ type: 'error', message: `文件写入失败 ${file.path}: ${writeErr instanceof Error ? writeErr.message : '未知错误'}` }))
          }
        }
        if (buildArtifactDir) {
          try {
            fs.writeFileSync(
              path.join(buildArtifactDir, `${feature.featureId}-r${round}-builder.json`),
              JSON.stringify(builderOutput, null, 2), 'utf-8'
            )
          } catch { /* non-critical */ }
        }
      }

      push(sseEvent({
        type: 'builder_result', feature_id: feature.featureId,
        report: builderOutput.plan, selfAssessment: builderOutput.selfAssessment, round,
      }))

      push(sseEvent({ type: 'qa_start', feature_id: feature.featureId, description: feature.description, round }))

      let qaOutput: QAOutput

      // vanilla: Playwright 实测；nextjs/vite: LLM 代码审查
      if (_project.techStack === 'vanilla' && outputDir) {
        const indexPath = path.join(outputDir, 'index.html')
        const evidence = await runBrowserCheck(indexPath)
        if (evidence.loaded) {
          push(sseEvent({ type: 'progress', message: `浏览器验证：页面 "${evidence.pageTitle}" 加载成功，控制台错误 ${evidence.consoleErrors.length} 条` }))
        } else {
          push(sseEvent({ type: 'progress', message: `浏览器验证：页面加载失败 — ${evidence.loadError ?? '未知错误'}` }))
        }
        try {
          const raw = await callLLM({
            providerType, apiKey: decryptApiKey(_activeConfig.apiKey),
            model: _activeConfig.model, baseUrl: _activeConfig.baseUrl,
            system: getQAPrompt(_project.techStack ?? 'vanilla', true),
            prompt: buildEvidenceQAPrompt(feature.description, criteria, evidence, builderOutput.plan, builderOutput.selfAssessment),
            maxTokens: 4096, signal: composeSignal(120_000, cancelSignal),
          })
          qaOutput = JSON.parse(stripFences(raw)) as QAOutput
          // 标记为浏览器实测验证
          qaOutput.authority = 'browser'
        } catch {
          qaOutput = { criteria_results: [], scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 }, passes: false, reason: 'QA 评估解析失败', authority: 'browser' }
        }
      } else {
        const qaFiles = collectedFiles.length > 0 ? collectedFiles : (outputDir ? readProjectFiles(outputDir) : [])
        try {
          const raw = await callLLM({
            providerType, apiKey: decryptApiKey(_activeConfig.apiKey),
            model: _activeConfig.model, baseUrl: _activeConfig.baseUrl,
            system: getQAPrompt(_project.techStack ?? 'vanilla'),
            prompt: buildCodeQAPrompt(feature, criteria, qaFiles, builderOutput.plan, builderOutput.selfAssessment),
            maxTokens: 4096, signal: composeSignal(120_000, cancelSignal),
          })
          qaOutput = JSON.parse(stripFences(raw)) as QAOutput
          // 标记为 LLM 代码审查（非浏览器实测）
          qaOutput.authority = 'llm_review'
        } catch {
          qaOutput = { criteria_results: [], scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 }, passes: false, reason: 'QA 评估解析失败', authority: 'llm_review' }
        }
      }

      if (buildArtifactDir) {
        try {
          fs.writeFileSync(path.join(buildArtifactDir, `${feature.featureId}-r${round}-qa.json`), JSON.stringify(qaOutput, null, 2), 'utf-8')
        } catch { /* non-critical */ }
      }

      finalBuilderOutput = builderOutput
      finalQAOutput = qaOutput

      // QA 失败时自动分类失败原因
      if (!qaOutput.passes) {
        const builderText = JSON.stringify(builderOutput)
        const qaText = JSON.stringify(qaOutput)
        const classification = classifyFailure(qaText, builderText)
        finalQAOutput.failureCategory = classification.failureCategory
        finalQAOutput.failureSummary = classification.failureSummary
      }

      if (qaOutput.passes) break

      if (round < MAX_ROUNDS) {
        prevQA = qaOutput
        push(sseEvent({ type: 'qa_fail_retry', feature_id: feature.featureId, round, reason: qaOutput.reason, scores: qaOutput.scores }))
      }
    }

    return { feature, finalBuilderOutput: finalBuilderOutput!, finalQAOutput: finalQAOutput!, collectedFiles }
  }

  const stream = new ReadableStream({
    async start(controller) {
      function push(chunk: string) {
        controller.enqueue(new TextEncoder().encode(chunk))
      }

      // 声明在 try 外，catch 里可访问以便失败时清理
      let buildArtifactDir: string | null = null

      // 创建取消控制器并注册到全局 Map，允许 cancel API 中止本次构建
      const cancelController = new AbortController()
      activeBuilds.set(projectId, cancelController)

      // 监听客户端断开连接，及时释放资源
      request.signal.addEventListener('abort', () => {
        if (buildArtifactDir) {
          try { fs.rmSync(buildArtifactDir, { recursive: true, force: true }) } catch { /* non-critical */ }
        }
        // 尝试关闭 controller（可能已被 finally 关闭）
        try { controller.close() } catch { /* already closed */ }
      })

      try {
        // 若有输出目录，准备 .oppe-build 子目录
        if (outputDir) {
          buildArtifactDir = path.join(outputDir, '.oppe-build')
          fs.mkdirSync(buildArtifactDir, { recursive: true })
        }

        let progressLog = ''

        // ── 依赖图分析 → 波次分组 ───────────────────────────────────────
        const buildFeatures: BuildFeature[] = features.map((f) => ({
          id: f.id,
          featureId: f.featureId,
          description: f.description,
          steps: f.steps,
          acceptanceCriteria: f.acceptanceCriteria,
          passes: f.passes,
          dependencies: JSON.parse(f.dependencies ?? '[]') as string[],
        }))
        const waves = computeWaves(buildFeatures)
        push(sseEvent({
          type: 'wave_plan',
          message: `构建计划：${waves.length} 个波次，最大并行度 ${Math.max(...waves.map((w) => w.features.length))}`,
          waves: waves.map((w) => w.features.length),
          totalWaves: waves.length,
        }))

        // 记录前面波次中失败的功能，后续波次中依赖它们的功能将被跳过
        const failedDepIds = new Set<string>()

        for (const wave of waves) {
          // 提前标记：依赖已失败功能的本波功能将被跳过
          const blockedBfs = wave.features.filter((bf) =>
            bf.dependencies.some((depId) => failedDepIds.has(depId))
          )
          for (const bf of blockedBfs) {
            const blockedFeature = features.find((f) => f.featureId === bf.featureId)
            if (!blockedFeature) continue
            push(sseEvent({
              type: 'qa_result',
              feature_id: bf.featureId,
              passes: false,
              description: blockedFeature.description,
              errorMessage: `依赖的功能未通过验证：${bf.dependencies.filter((d) => failedDepIds.has(d)).join(', ')}`,
              scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 },
              failureCategory: 'unknown' as const,
              failureSummary: `依赖的功能未通过验证`,
            }))
            await prisma.feature.update({
              where: { id: blockedFeature.id },
              data: {
                buildReport: JSON.stringify({ files: [], plan: '依赖功能失败，跳过构建', selfAssessment: { criteria_results: [], notes: '' } }),
                qaReport: JSON.stringify({ criteria_results: [], scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 }, passes: false, reason: `依赖的功能未通过验证`, failureCategory: 'unknown', failureSummary: '依赖的功能未通过验证' }),
                passes: false,
              },
            })
            failedDepIds.add(bf.featureId)
          }

          // 过滤掉被阻止的功能，只构建可构建的
          const buildableFeatures = wave.features.filter((bf) => !blockedBfs.includes(bf))
          if (buildableFeatures.length === 0) {
            push(sseEvent({ type: 'wave_done', waveIndex: wave.waveIndex, passed: 0, failed: blockedBfs.length }))
            continue
          }
          push(sseEvent({
            type: 'wave_start',
            waveIndex: wave.waveIndex,
            count: wave.features.length,
            totalWaves: waves.length,
          }))

          // 检查是否已被取消
          if (cancelController.signal.aborted) {
            push(sseEvent({ type: 'cancelled', message: '构建已被用户取消' }))
            break
          }

          // 收集本波所有功能的结果（文件暂存内存，波结束后统一写盘避免冲突）
          const waveDeferred: Array<{
            feature: typeof features[number]
            finalBuilderOutput: BuilderOutput
            finalQAOutput: QAOutput
            deferredFiles: GeneratedFile[]
          }> = []

          // ── 波内并行：Promise.allSettled（单功能崩溃不拖垮整波）──────
          const waveSettled = await Promise.allSettled(
            buildableFeatures.map(async (bf) => {
              const feature = features.find((f) => f.featureId === bf.featureId)
              if (!feature) throw new Error(`Feature ${bf.featureId} not found`)
              const criteria = JSON.parse(feature.acceptanceCriteria ?? '[]') as string[]
              try {
                return await buildSingleFeature(feature, criteria, push, outputDir, buildArtifactDir, cancelController.signal)
              } catch (err) {
                push(sseEvent({
                  type: 'error',
                  message: `功能 ${bf.featureId} 构建异常：${err instanceof Error ? err.message : '未知错误'}`,
                }))
                return {
                  feature,
                  finalBuilderOutput: { files: [], plan: '构建异常', selfAssessment: { criteria_results: [], notes: '' } } as BuilderOutput,
                  finalQAOutput: { criteria_results: [], scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 }, passes: false, reason: `构建异常：${err instanceof Error ? err.message : '未知错误'}`, failureCategory: 'env_issue', failureSummary: `构建异常：${err instanceof Error ? err.message.slice(0, 80) : '未知错误'}` } as QAOutput,
                  collectedFiles: [] as GeneratedFile[],
                }
              }
            })
          )

          // 收集结果（只处理 fulfilled 的结果）
          for (const settled of waveSettled) {
            if (settled.status !== 'fulfilled') continue
            const { feature, finalBuilderOutput, finalQAOutput, collectedFiles } = settled.value
            const deferredFiles = collectedFiles.length > 0 ? collectedFiles : (finalBuilderOutput?.files ?? [])
            waveDeferred.push({ feature, finalBuilderOutput, finalQAOutput, deferredFiles })
          }

        // ── 波内所有功能完成 → 统一写盘 + 入库 ──────────────────────────
        for (const { feature, finalBuilderOutput, finalQAOutput, deferredFiles } of waveDeferred) {
          // 写文件到磁盘
          if (outputDir && deferredFiles.length > 0) {
            for (const file of deferredFiles) {
              const dest = safePath(outputDir, file.path)
              if (!dest) continue
              try {
                fs.mkdirSync(path.dirname(dest), { recursive: true })
                fs.writeFileSync(dest, file.content, 'utf-8')
                push(sseEvent({ type: 'file_write', feature_id: feature.featureId, path: file.path }))
              } catch { /* skip */ }
            }
          }

          const passes = finalQAOutput.passes
          await prisma.feature.update({
            where: { id: feature.id },
            data: {
              buildReport: JSON.stringify(finalBuilderOutput),
              qaReport: JSON.stringify(finalQAOutput),
              passes,
            },
          })
          if (passes) passedFeatureIds.add(feature.id)

          // progress.txt
          if (buildArtifactDir) {
            try {
              const sc = finalQAOutput.scores
              const scoreSummary = `functional=${sc.functional}, data=${sc.data_correctness}, ux=${sc.ux}, visual=${sc.visual}`
              const statusIcon = passes ? '✅' : '❌'
              progressLog += `[${feature.featureId}] ${feature.description}\n`
              progressLog += `状态: ${statusIcon} ${passes ? '通过' : '失败'} | QA 分数: ${scoreSummary}\n`
              if (!passes && finalQAOutput.reason) {
                progressLog += `失败原因: ${finalQAOutput.reason}\n`
              }
              progressLog += '\n'
              fs.writeFileSync(path.join(buildArtifactDir, 'progress.txt'), progressLog, 'utf-8')
            } catch { /* non-critical */ }
          }

          push(sseEvent({
            type: 'qa_result',
            feature_id: feature.featureId,
            passes,
            description: feature.description,
            errorMessage: passes ? undefined : finalQAOutput.reason,
            scores: finalQAOutput.scores,
            failureCategory: passes ? undefined : finalQAOutput.failureCategory as FailureCategory | undefined,
            failureSummary: passes ? undefined : finalQAOutput.failureSummary,
          }))
        }

        // 将本波失败的功能 ID 计入黑名单，下一波依赖检查用
        for (const d of waveDeferred) {
          if (!d.finalQAOutput.passes) failedDepIds.add(d.feature.featureId)
        }

        push(sseEvent({
          type: 'wave_done',
          waveIndex: wave.waveIndex,
          passed: waveDeferred.filter((d) => d.finalQAOutput.passes).length,
          failed: waveDeferred.filter((d) => !d.finalQAOutput.passes).length,
        }))
        } // end for (const wave of waves)

        // ── 自动重试失败功能 ──────────────────────────────────────────
        const MAX_AUTO_RETRY_WAVES = 2

        // 收集所有失败的功能（包括被 blocked 的）
        if (allFeatures.filter(f => !passedFeatureIds.has(f.id)).length > 0) {
          push(sseEvent({
            type: 'auto_retry_start',
            message: `检测到 ${allFeatures.filter(f => !passedFeatureIds.has(f.id)).length} 个失败功能，开始自动重试（最多 ${MAX_AUTO_RETRY_WAVES} 轮）`,
            total: allFeatures.filter(f => !passedFeatureIds.has(f.id)).length,
          }))

          for (let retryRound = 1; retryRound <= MAX_AUTO_RETRY_WAVES; retryRound++) {
            // 重新获取当前仍失败的功能
            const currentFailed = allFeatures.filter(f => !passedFeatureIds.has(f.id))
            if (currentFailed.length === 0) break

            push(sseEvent({
              type: 'auto_retry_wave',
              wave: retryRound,
              total: currentFailed.length,
              maxWaves: MAX_AUTO_RETRY_WAVES,
            }))

            // 检查是否已被取消
            if (cancelController.signal.aborted) {
              push(sseEvent({ type: 'cancelled', message: '构建已被用户取消' }))
              break
            }

            // 并行重试所有失败功能
            const retrySettled = await Promise.allSettled(
              currentFailed.map(async (f) => {
                const criteria = JSON.parse(f.acceptanceCriteria ?? '[]') as string[]
                try {
                  return await buildSingleFeature(f, criteria, push, outputDir, buildArtifactDir, cancelController.signal)
                } catch (err) {
                  push(sseEvent({
                    type: 'error',
                    message: `重试功能 ${f.featureId} 异常：${err instanceof Error ? err.message : '未知错误'}`,
                  }))
                  return {
                    feature: f,
                    finalBuilderOutput: { files: [], plan: '重试异常', selfAssessment: { criteria_results: [], notes: '' } } as BuilderOutput,
                    finalQAOutput: { criteria_results: [], scores: { functional: 0, data_correctness: 0, ux: 0, visual: 0 }, passes: false, reason: `重试异常：${err instanceof Error ? err.message : '未知错误'}`, failureCategory: 'env_issue', failureSummary: `重试异常：${err instanceof Error ? err.message.slice(0, 80) : '未知错误'}` } as QAOutput,
                    collectedFiles: [] as GeneratedFile[],
                  }
                }
              })
            )

            // 处理结果：写盘 + 入库
            for (const settled of retrySettled) {
              if (settled.status !== 'fulfilled') continue
              const { feature, finalBuilderOutput, finalQAOutput, collectedFiles } = settled.value
              const deferredFiles = collectedFiles.length > 0 ? collectedFiles : (finalBuilderOutput?.files ?? [])

              // 写文件到磁盘
              if (outputDir && deferredFiles.length > 0) {
                for (const file of deferredFiles) {
                  const dest = safePath(outputDir, file.path)
                  if (!dest) continue
                  try {
                    fs.mkdirSync(path.dirname(dest), { recursive: true })
                    fs.writeFileSync(dest, file.content, 'utf-8')
                    push(sseEvent({ type: 'file_write', feature_id: feature.featureId, path: file.path }))
                  } catch { /* skip */ }
                }
              }

              const passes = finalQAOutput.passes
              await prisma.feature.update({
                where: { id: feature.id },
                data: {
                  buildReport: JSON.stringify(finalBuilderOutput),
                  qaReport: JSON.stringify(finalQAOutput),
                  passes,
                },
              })
              if (passes) passedFeatureIds.add(feature.id)

              // progress.txt
              if (buildArtifactDir) {
                try {
                  const sc = finalQAOutput.scores
                  const scoreSummary = `functional=${sc.functional}, data=${sc.data_correctness}, ux=${sc.ux}, visual=${sc.visual}`
                  const statusIcon = passes ? '✅' : '❌'
                  progressLog += `[重试R${retryRound}] [${feature.featureId}] ${feature.description}\n`
                  progressLog += `状态: ${statusIcon} ${passes ? '通过' : '失败'} | QA 分数: ${scoreSummary}\n`
                  if (!passes && finalQAOutput.reason) {
                    progressLog += `失败原因: ${finalQAOutput.reason}\n`
                  }
                  progressLog += '\n'
                  fs.writeFileSync(path.join(buildArtifactDir, 'progress.txt'), progressLog, 'utf-8')
                } catch { /* non-critical */ }
              }

              push(sseEvent({
                type: 'qa_result',
                feature_id: feature.featureId,
                passes,
                description: feature.description,
                errorMessage: passes ? undefined : finalQAOutput.reason,
                scores: finalQAOutput.scores,
                failureCategory: passes ? undefined : finalQAOutput.failureCategory as FailureCategory | undefined,
                failureSummary: passes ? undefined : finalQAOutput.failureSummary,
              }))
            }

            // 推送本轮重试完成
            const stillFailed = allFeatures.filter(f => !passedFeatureIds.has(f.id))
            push(sseEvent({
              type: 'auto_retry_wave_done',
              wave: retryRound,
              passed: currentFailed.length - stillFailed.length,
              failed: stillFailed.length,
            }))

            if (stillFailed.length === 0) break
          }
        }

        // ── nextjs / vite：沙箱最终验证 ──────────────────────────────
        if (project.techStack !== 'vanilla' && outputDir) {
          push(sseEvent({ type: 'progress', message: '正在启动沙箱，进行浏览器最终验证...' }))

          const sandbox = await startSandbox(outputDir, project.techStack ?? 'vanilla', projectId)
          if (sandbox) {
            try {
              const evidence = await runBrowserCheck(sandbox.url)
              if (evidence.loaded) {
                push(sseEvent({
                  type: 'progress',
                  message: `沙箱验证：页面 "${evidence.pageTitle}" 加载成功，控制台错误 ${evidence.consoleErrors.length} 条`,
                }))
              } else {
                push(sseEvent({
                  type: 'progress',
                  message: `沙箱验证：页面加载失败 — ${evidence.loadError ?? '未知错误'}`,
                }))
              }
            } catch (sandboxErr) {
              push(sseEvent({
                type: 'progress',
                message: `沙箱验证异常：${sandboxErr instanceof Error ? sandboxErr.message : '未知错误'}`,
              }))
            } finally {
              if (sandbox.containerId) {
                await stopSandbox(sandbox.containerId)
              }
            }
          } else {
            push(sseEvent({ type: 'progress', message: '沙箱启动失败，跳过浏览器验证' }))
          }
        }

        // ── 构建后自动验证：实际打开工具确认可用 ──────────────────────
        if (outputDir && project.techStack === 'vanilla') {
          try {
            const indexPath = path.join(outputDir, 'index.html')
            if (fs.existsSync(indexPath)) {
              const smoke = await runBrowserCheck(indexPath)
              if (smoke.loaded) {
                push(sseEvent({
                  type: 'progress',
                  message: `✅ 工具可用性验证通过：页面 "${smoke.pageTitle}" 加载成功`,
                }))
              } else {
                push(sseEvent({
                  type: 'progress',
                  message: `⚠️ 工具可用性验证失败：${smoke.loadError ?? '页面未加载'}`,
                }))
              }
            } else {
              push(sseEvent({ type: 'progress', message: '⚠️ 未找到 index.html，工具可能无法直接使用' }))
            }
          } catch (smokeErr) {
            push(sseEvent({
              type: 'progress',
              message: `⚠️ 可用性验证异常：${smokeErr instanceof Error ? smokeErr.message : '未知'}`,
            }))
          }
        }

        push(sseEvent({ type: 'done', feature_id: 'all' }))

        // 按实际结果区分状态：全部通过 → completed，部分失败 → partial
        const allPassed = allFeatures.length > 0 && allFeatures.every((f) => f.passes || passedFeatureIds.has(f.id))
        const finalStatus = allPassed ? 'completed' : 'partial'

        await prisma.project.update({
          where: { id: projectId },
          data: { status: finalStatus },
        })

        const latestLog = await prisma.buildLog.findFirst({
          where: { projectId },
          orderBy: { createdAt: 'desc' },
        })
        if (latestLog) {
          await prisma.buildLog.update({
            where: { id: latestLog.id },
            data: {
              status: 'completed',
              notes: `构建完成，共验证 ${allFeatures.length} 个功能`,
            },
          })
        }

        // 生成 README.md 使用手册到输出目录
        if (outputDir) {
          try {
            const techLabel = project.techStack === 'vanilla' ? '单页 Web 工具' : project.techStack === 'nextjs' ? 'Next.js 全栈项目' : 'Vite + React 前端'
            const roleList = (() => {
              try { const r = JSON.parse((project as { engineerRoles?: string }).engineerRoles ?? '["fullstack"]') as string[]; return r.join('、') } catch { return 'fullstack' }
            })()
            const readme = [
              `# ${project.name}`,
              ``,
              `> 由 OPPE 自动生成 · ${techLabel}`,
              `> 检测角色：${roleList}`,
              ``,
              `## 已实现功能`,
              ...Array.from(passedFeatureIds).map((fid) => {
                const f = allFeatures.find((af) => af.id === fid)
                return f ? `- ✅ ${f.description}` : `- ✅ ${fid}`
              }),
              ``,
              `## 如何运行`,
              project.techStack === 'vanilla'
                ? '双击 `index.html` 即可在浏览器中打开使用。'
                : `\`\`\`bash\ncd ${outputDir}\nnpm install\nnpm run dev\n\`\`\``,
              ``,
              `---`,
              `生成时间：${new Date().toISOString()}`,
            ].join('\n')
            fs.writeFileSync(path.join(outputDir, 'README.md'), readme, 'utf-8')
            push(sseEvent({ type: 'file_write', feature_id: 'manual', path: 'README.md' }))
          } catch { /* non-critical */ }
        }

        // 清理 .oppe-build/ 目录
        if (buildArtifactDir) {
          try {
            const artifactEntries = fs.readdirSync(buildArtifactDir)
            const removed = artifactEntries.length
            fs.rmSync(buildArtifactDir, { recursive: true, force: true })
            push(sseEvent({ type: 'file_cleanup', output_directory: outputDir!, removed }))
          } catch {
            // non-critical
          }
        }

        // 后台生成 ToolSchema（全部已通过功能，含 resume 前已完成的）
        try {
          const passedFeatures = allFeatures.filter((f) => passedFeatureIds.has(f.id))
          const featuresText = passedFeatures.map((f) => `- ${f.description}`).join('\n')
          const raw = await callLLM({
            providerType,
            apiKey: decryptApiKey(activeConfig.apiKey),
            model: activeConfig.model,
            baseUrl: activeConfig.baseUrl,
            system: SCHEMA_BUILDER_PROMPT,
            prompt: `工具名称：${project.name}\n已实现的功能：\n${featuresText}`,
            maxTokens: 2048,
          })
          const clean = stripFences(raw)
          const parsed = JSON.parse(clean) as ToolSchema
          await prisma.toolSchema.upsert({
            where: { projectId },
            create: { projectId, schema: JSON.stringify(parsed) },
            update: { schema: JSON.stringify(parsed) },
          })
        } catch (schemaErr) {
          const schemaMsg = schemaErr instanceof Error ? schemaErr.message : 'ToolSchema 生成失败'
          push(sseEvent({ type: 'schema_error', message: schemaMsg }))
        }
      } catch (err) {
        const isAgentErr = err instanceof AgentError
        const message = err instanceof Error ? err.message : '未知错误'
        const code = isAgentErr ? err.code : 'UNKNOWN'
        const retryable = isAgentErr ? err.retryable : false
        push(sseEvent({ type: 'error', message, code, retryable }))
        // 构建失败时同样清理 artifact 目录，避免磁盘残留
        if (buildArtifactDir) {
          try { fs.rmSync(buildArtifactDir, { recursive: true, force: true }) } catch { /* non-critical */ }
        }
        // 区分取消与真实错误：取消由 cancel API 设置状态，这里只处理未取消的错误
        if (!cancelController.signal.aborted) {
          try {
            await prisma.project.update({
              where: { id: projectId },
              data: { status: 'failed' },
            })
          } catch {
            // 状态回写失败不阻断响应
          }
        }
      } finally {
        // 从全局活跃构建 Map 中注销
        activeBuilds.delete(projectId)
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
