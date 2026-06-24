import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { startSandbox, stopSandbox, getSandbox } from '@/lib/sandbox'
import fs from 'fs'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string }>
}

// ── MIME 类型映射 ─────────────────────────────────────────────────────────
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  return MIME_TYPES[ext] ?? 'application/octet-stream'
}

// ── 路径穿越防护 ─────────────────────────────────────────────────────────
function isSafeRelative(rel: string): boolean {
  if (!rel || rel.includes('\\')) return false
  const normalized = path.posix.normalize(rel)
  // 拒绝 ”..“ 开头的路径、绝对路径、空路径
  if (normalized.startsWith('..') || normalized === '' || normalized === '.') return false
  if (path.posix.isAbsolute(normalized)) return false
  return true
}

// ── 将 index.html 中的相对路径改写为 API 路径 ────────────────────────────
function rewriteAssetPaths(html: string, projectId: string): string {
  // 改写 href="css/..." / href="./css/..." → href="/api/projects/{id}/preview?file=..."
  let result = html

  // <link href="...">
  result = result.replace(
    /(<link\b[^>]*?\bhref\s*=\s*["'])(\.\/)?((?!https?:\/\/|\/|#|data:)[^"']+)(["'])/gi,
    (_, prefix, _dot, filePath, suffix) => {
      return `${prefix}/api/projects/${projectId}/preview?file=${encodeURIComponent(filePath)}${suffix}`
    }
  )

  // <script src="...">
  result = result.replace(
    /(<script\b[^>]*?\bsrc\s*=\s*["'])(\.\/)?((?!https?:\/\/|\/|#|data:)[^"']+)(["'])/gi,
    (_, prefix, _dot, filePath, suffix) => {
      return `${prefix}/api/projects/${projectId}/preview?file=${encodeURIComponent(filePath)}${suffix}`
    }
  )

  // <img src="...">
  result = result.replace(
    /(<img\b[^>]*?\bsrc\s*=\s*["'])(\.\/)?((?!https?:\/\/|\/|#|data:)[^"']+)(["'])/gi,
    (_, prefix, _dot, filePath, suffix) => {
      return `${prefix}/api/projects/${projectId}/preview?file=${encodeURIComponent(filePath)}${suffix}`
    }
  )

  // url(...) in inline styles or CSS
  result = result.replace(
    /(url\s*\(\s*["']?)(\.\/)?((?!https?:\/\/|\/|#|data:)[^"')]+)(["']?\s*\))/gi,
    (_, prefix, _dot, filePath, suffix) => {
      return `${prefix}/api/projects/${projectId}/preview?file=${encodeURIComponent(filePath)}${suffix}`
    }
  )

  return result
}

// ── GET /api/projects/[id]/preview — 静态文件服务（iframe 预览用）─────────
export async function GET(request: NextRequest, { params }: RouteParams) {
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
  const project = await prisma.project.findFirst({ where: { id: projectId, userId } })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  const outputDir = (project as { outputDirectory?: string | null }).outputDirectory
  if (!outputDir) {
    return NextResponse.json({ error: '项目尚未构建，没有输出目录' }, { status: 400 })
  }

  if (!fs.existsSync(outputDir)) {
    return NextResponse.json({ error: '输出目录不存在' }, { status: 404 })
  }

  // 解析 ?file= 参数，无参数默认 index.html
  const url = new URL(request.url)
  const fileParam = url.searchParams.get('file')
  const targetFile = fileParam ?? 'index.html'

  // 路径穿越防护
  if (!isSafeRelative(targetFile)) {
    return NextResponse.json({ error: 'Invalid file path' }, { status: 400 })
  }

  const fullPath = path.join(outputDir, targetFile)
  // 二次确认：确保解析后的路径仍在 outputDir 内
  const resolvedOutput = path.resolve(outputDir)
  const resolvedFull = path.resolve(fullPath)
  if (!resolvedFull.startsWith(resolvedOutput + path.sep) && resolvedFull !== resolvedOutput) {
    return NextResponse.json({ error: 'Path traversal detected' }, { status: 403 })
  }

  // 拒绝目录和隐藏文件
  try {
    const stat = fs.statSync(fullPath)
    if (stat.isDirectory()) {
      return NextResponse.json({ error: 'Cannot serve a directory' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 })
  }

  const basename = path.basename(fullPath)
  if (basename.startsWith('.')) {
    return NextResponse.json({ error: 'Hidden files not allowed' }, { status: 403 })
  }

  try {
    let content = fs.readFileSync(fullPath, 'utf-8')
    const mimeType = getMimeType(targetFile)

    // 如果是 index.html，改写相对路径为 API 路径
    if (mimeType.startsWith('text/html')) {
      content = rewriteAssetPaths(content, id)
    }

    return new NextResponse(content, {
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Failed to read file' }, { status: 500 })
  }
}

// POST /api/projects/[id]/preview — 启动沙箱并返回预览 URL
export async function POST(_request: NextRequest, { params }: RouteParams) {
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
  const project = await prisma.project.findFirst({ where: { id: projectId, userId } })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  const techStack = project.techStack ?? 'vanilla'
  const outputDir = project.outputDirectory

  if (!outputDir) {
    return NextResponse.json({ error: '项目尚未构建，没有可预览的文件' }, { status: 400 })
  }

  if (techStack === 'vanilla') {
    // 单页项目：直接返回 file:// 路径
    const indexPath = path.join(outputDir, 'index.html')
    return NextResponse.json({
      url: `file:///${indexPath.replace(/\\/g, '/')}`,
      type: 'file',
    })
  }

  // 全栈项目：启动 Docker 沙箱
  const sandbox = await startSandbox(outputDir, techStack, projectId)
  if (!sandbox) {
    return NextResponse.json(
      { error: '沙箱启动失败，请检查 Docker 是否正常运行' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    url: sandbox.url,
    containerId: sandbox.containerId,
    type: 'sandbox',
  })
}

// DELETE /api/projects/[id]/preview — 停止沙箱
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)

  const { containerId } = (await request.json().catch(() => ({}))) as { containerId?: string }
  if (!containerId) {
    return NextResponse.json({ error: 'Missing containerId' }, { status: 400 })
  }

  const instance = getSandbox(containerId)
  if (!instance) {
    return NextResponse.json({ error: 'Sandbox not found' }, { status: 404 })
  }

  await stopSandbox(containerId)
  return NextResponse.json({ ok: true })
}
