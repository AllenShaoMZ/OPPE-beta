import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import fs from 'fs'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string; path: string[] }>
}

const TEXT_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.json', '.html', '.htm', '.css', '.scss', '.less',
  '.md', '.mdx', '.txt', '.svg', '.xml',
  '.yaml', '.yml', '.toml', '.env',
  '.csv', '.tsv', '.graphql', '.gql',
  '.prisma', '.sql', '.sh', '.bash', '.zsh',
  '.py', '.rb', '.php', '.go', '.rs', '.java', '.c', '.cpp', '.h', '.hpp',
  '.vue', '.svelte', '.astro',
])

const MAX_TEXT_SIZE = 2 * 1024 * 1024 // 2 MB limit for text files

// GET /api/projects/[id]/files/[...path] — 读取单个文件内容
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id, path: pathSegments } = await params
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

  // Reconstruct file path from segments, checking for traversal
  const rawPath = pathSegments.join('/')
  if (!isSafeRelative(rawPath)) {
    return NextResponse.json({ error: 'Invalid file path' }, { status: 400 })
  }

  const fullPath = path.join(outputDir, rawPath)

  // Double-check: resolved path must be within outputDir
  const resolvedOutput = path.resolve(outputDir)
  const resolvedFull = path.resolve(fullPath)
  if (!resolvedFull.startsWith(resolvedOutput + path.sep) && resolvedFull !== resolvedOutput) {
    return NextResponse.json({ error: 'Path traversal detected' }, { status: 403 })
  }

  // Reject directories and hidden files
  try {
    const stat = fs.statSync(fullPath)
    if (stat.isDirectory()) {
      return NextResponse.json({ error: 'Cannot read a directory' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 })
  }

  const basename = path.basename(fullPath)
  if (basename.startsWith('.')) {
    return NextResponse.json({ error: 'Hidden files not allowed' }, { status: 403 })
  }

  const ext = path.extname(basename).toLowerCase()

  // Check if it's a text file
  if (TEXT_EXTENSIONS.has(ext)) {
    try {
      const stat = fs.statSync(fullPath)
      if (stat.size > MAX_TEXT_SIZE) {
        return NextResponse.json({
          binary: false,
          content: `[文件过大，无法预览（${(stat.size / 1024 / 1024).toFixed(1)} MB）]`,
          size: stat.size,
          ext,
        })
      }
      const content = fs.readFileSync(fullPath, 'utf-8')
      return NextResponse.json({
        binary: false,
        content,
        size: stat.size,
        ext,
      })
    } catch {
      return NextResponse.json({ error: 'Failed to read file' }, { status: 500 })
    }
  }

  // Binary file
  try {
    const stat = fs.statSync(fullPath)
    return NextResponse.json({
      binary: true,
      size: stat.size,
      ext,
    })
  } catch {
    return NextResponse.json({ error: 'Failed to read file' }, { status: 500 })
  }
}

function isSafeRelative(rel: string): boolean {
  if (!rel || rel.includes('\\')) return false
  const normalized = path.posix.normalize(rel)
  if (normalized.startsWith('..') || normalized === '' || normalized === '.') return false
  if (path.posix.isAbsolute(normalized)) return false
  return true
}
