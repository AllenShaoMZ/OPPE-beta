import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sseEvent } from '@/lib/sse'
import { callLLM, AgentError } from '@/lib/ai'
import type { ProviderType } from '@/lib/ai'
import { decryptApiKey } from '@/lib/crypto'
import { getBuilderPrompt, getQAPrompt } from '@/lib/prompts'
import { runBrowserCheck, buildEvidenceQAPrompt } from '@/lib/qa-runner'
import { startSandbox, stopSandbox } from '@/lib/sandbox'
import type { ToolSchema, BuilderSelfAssessment } from '@/types'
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

输出格式：
{
  "title": "工具中文名称",
  "description": "一句话描述这个工具用来记录什么",
  "primaryField": "某个字段的 key",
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

  const userId = parseInt(session.user.id as string, 10)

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

  const features = project.features
  const rawOutputDir = (project as { outputDirectory?: string | null }).outputDirectory ?? null
  // Reject outputDirectory if it's not a safe absolute path
  const outputDir = rawOutputDir && isSafeOutputDir(rawOutputDir) ? rawOutputDir : null
  const passedFeatureIds = new Set<number>()
  const MAX_ROUNDS = 3

  const stream = new ReadableStream({
    async start(controller) {
      function push(chunk: string) {
        controller.enqueue(new TextEncoder().encode(chunk))
      }

      // 声明在 try 外，catch 里可访问以便失败时清理
      let buildArtifactDir: string | null = null

      try {
        // 若有输出目录，准备 .oppe-build 子目录
        if (outputDir) {
          buildArtifactDir = path.join(outputDir, '.oppe-build')
          fs.mkdirSync(buildArtifactDir, { recursive: true })
        }

        let progressLog = ''

        for (const feature of features) {
          const criteria = JSON.parse(feature.acceptanceCriteria ?? '[]') as string[]
          let prevQA: QAOutput | null = null
          let finalBuilderOutput: BuilderOutput | null = null
          let finalQAOutput: QAOutput | null = null

          for (let round = 1; round <= MAX_ROUNDS; round++) {
            // ── Builder ────────────────────────────────────────────────
            push(sseEvent({ type: 'builder_start', feature_id: feature.featureId, description: feature.description, round }))

            // Read existing files from outputDir to give Builder context
            const existingFiles = outputDir ? readProjectFiles(outputDir) : []

            let builderOutput: BuilderOutput
            try {
              const raw = await callLLM({
                providerType,
                apiKey: decryptApiKey(activeConfig.apiKey),
                model: activeConfig.model,
                baseUrl: activeConfig.baseUrl,
                system: getBuilderPrompt(project.techStack ?? 'vanilla'),
                prompt: buildCodeBuilderPrompt(feature, criteria, project.name, existingFiles, prevQA ?? undefined),
                maxTokens: 8192,
                signal: AbortSignal.timeout(120_000),
              })
              builderOutput = JSON.parse(stripFences(raw)) as BuilderOutput
              if (!Array.isArray(builderOutput.files)) {
                builderOutput.files = []
              }
            } catch {
              builderOutput = {
                files: [],
                plan: '实现方案解析失败，将使用默认方案继续',
                selfAssessment: { criteria_results: [], notes: '' },
              }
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
                  push(sseEvent({ type: 'file_write', feature_id: feature.featureId, path: file.path }))
                } catch {
                  // skip unwritable files
                }
              }
              // Save builder report to artifact dir
              if (buildArtifactDir) {
                try {
                  fs.writeFileSync(
                    path.join(buildArtifactDir, `${feature.featureId}-r${round}-builder.json`),
                    JSON.stringify(builderOutput, null, 2),
                    'utf-8'
                  )
                } catch {
                  // non-critical
                }
              }
            }

            push(sseEvent({
              type: 'builder_result',
              feature_id: feature.featureId,
              report: builderOutput.plan,
              selfAssessment: builderOutput.selfAssessment,
              round,
            }))

            // ── QA ──────────────────────────────────────────────────────
            push(sseEvent({ type: 'qa_start', feature_id: feature.featureId, description: feature.description, round }))

            let qaOutput: QAOutput

            // vanilla 项目：用 Playwright 实际打开页面验证
            if (project.techStack === 'vanilla' && outputDir) {
              const indexPath = path.join(outputDir, 'index.html')
              const evidence = await runBrowserCheck(indexPath)

              if (evidence.loaded) {
                push(sseEvent({
                  type: 'progress',
                  message: `浏览器验证：页面 "${evidence.pageTitle}" 加载成功，控制台错误 ${evidence.consoleErrors.length} 条`,
                }))
              } else {
                push(sseEvent({
                  type: 'progress',
                  message: `浏览器验证：页面加载失败 — ${evidence.loadError ?? '未知错误'}`,
                }))
              }

              try {
                const raw = await callLLM({
                  providerType,
                  apiKey: decryptApiKey(activeConfig.apiKey),
                  model: activeConfig.model,
                  baseUrl: activeConfig.baseUrl,
                  system: getQAPrompt(project.techStack ?? 'vanilla', true),
                  prompt: buildEvidenceQAPrompt(
                    feature.description,
                    criteria,
                    evidence,
                    builderOutput.plan,
                    builderOutput.selfAssessment
                  ),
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
              // nextjs / vite：LLM 审查代码文本（沙箱验证在构建完成后整体执行）
              const qaFiles = writtenFiles.length > 0 ? writtenFiles : (outputDir ? readProjectFiles(outputDir) : [])

              try {
                const raw = await callLLM({
                  providerType,
                  apiKey: decryptApiKey(activeConfig.apiKey),
                  model: activeConfig.model,
                  baseUrl: activeConfig.baseUrl,
                  system: getQAPrompt(project.techStack ?? 'vanilla'),
                  prompt: buildCodeQAPrompt(feature, criteria, qaFiles, builderOutput.plan, builderOutput.selfAssessment),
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

            // Save QA report to artifact dir
            if (buildArtifactDir) {
              try {
                fs.writeFileSync(
                  path.join(buildArtifactDir, `${feature.featureId}-r${round}-qa.json`),
                  JSON.stringify(qaOutput, null, 2),
                  'utf-8'
                )
              } catch {
                // non-critical
              }
            }

            finalBuilderOutput = builderOutput
            finalQAOutput = qaOutput

            if (qaOutput.passes) break

            // QA 未通过且还有剩余轮次
            if (round < MAX_ROUNDS) {
              prevQA = qaOutput
              push(sseEvent({
                type: 'qa_fail_retry',
                feature_id: feature.featureId,
                round,
                reason: qaOutput.reason,
                scores: qaOutput.scores,
              }))
            }
          }

          // Save final results to DB
          const passes = finalQAOutput!.passes
          await prisma.feature.update({
            where: { id: feature.id },
            data: {
              buildReport: JSON.stringify(finalBuilderOutput),
              qaReport: JSON.stringify(finalQAOutput),
              passes,
            },
          })
          if (passes) passedFeatureIds.add(feature.id)

          // Append to progress.txt in artifact dir
          if (buildArtifactDir) {
            try {
              const sc = finalQAOutput!.scores
              const scoreSummary = `functional=${sc.functional}, data=${sc.data_correctness}, ux=${sc.ux}, visual=${sc.visual}`
              const statusIcon = passes ? '✅' : '❌'
              progressLog += `[${feature.featureId}] ${feature.description}\n`
              progressLog += `状态: ${statusIcon} ${passes ? '通过' : '失败'} | QA 分数: ${scoreSummary}\n`
              if (!passes && finalQAOutput!.reason) {
                progressLog += `失败原因: ${finalQAOutput!.reason}\n`
              }
              progressLog += '\n'
              fs.writeFileSync(path.join(buildArtifactDir, 'progress.txt'), progressLog, 'utf-8')
            } catch {
              // non-critical
            }
          }

          push(sseEvent({
            type: 'qa_result',
            feature_id: feature.featureId,
            passes,
            description: feature.description,
            errorMessage: passes ? undefined : finalQAOutput!.reason,
            scores: finalQAOutput!.scores,
          }))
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

        push(sseEvent({ type: 'done', feature_id: 'all' }))

        await prisma.project.update({
          where: { id: projectId },
          data: { status: 'completed' },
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
              notes: `构建完成，共验证 ${features.length} 个功能`,
            },
          })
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

        // 后台生成 ToolSchema（保留，用于 OPPE 内置工具渲染器）
        try {
          const passedFeatures = features.filter((f) => passedFeatureIds.has(f.id))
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
        try {
          await prisma.project.update({
            where: { id: projectId },
            data: { status: 'failed' },
          })
        } catch {
          // 状态回写失败不阻断响应
        }
      } finally {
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
