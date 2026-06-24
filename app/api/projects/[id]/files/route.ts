import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import fs from 'fs'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string }>
}

interface FileEntry {
  path: string
  size: number
  ext: string
  modifiedAt: string
}

const EXCLUDED_DIRS = new Set(['node_modules', '.git', '.next', '__pycache__', '.venv', 'venv', 'dist'])

function isTextExtension(ext: string): boolean {
  const textExts = new Set([
    '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
    '.json', '.html', '.htm', '.css', '.scss', '.less',
    '.md', '.mdx', '.txt', '.svg', '.xml',
    '.yaml', '.yml', '.toml', '.env', '.gitignore',
    '.csv', '.tsv', '.graphql', '.gql',
    '.prisma', '.sql',
  ])
  return textExts.has(ext)
}

function getAllFiles(dir: string, baseDir: string, files: FileEntry[] = []): FileEntry[] {
  if (!fs.existsSync(dir)) return files

  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return files
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || EXCLUDED_DIRS.has(entry.name)) continue

    const fullPath = path.join(dir, entry.name)
    const relativePath = path.relative(baseDir, fullPath).replace(/\\/g, '/')

    if (entry.isDirectory()) {
      getAllFiles(fullPath, baseDir, files)
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(fullPath)
        files.push({
          path: relativePath,
          size: stat.size,
          ext: path.extname(entry.name).toLowerCase(),
          modifiedAt: stat.mtime.toISOString(),
        })
      } catch {
        // skip files we can't stat
      }
    }
  }

  return files
}

// GET /api/projects/[id]/files — 列出 outputDirectory 下所有文件
export async function GET(_request: NextRequest, { params }: RouteParams) {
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
  if (!outputDir || !fs.existsSync(outputDir)) {
    return NextResponse.json({ files: [] })
  }

  const files = getAllFiles(outputDir, outputDir)
  files.sort((a, b) => a.path.localeCompare(b.path))

  return NextResponse.json({ files })
}
