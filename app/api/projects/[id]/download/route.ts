import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { parseUserId } from '@/lib/utils'
import { prisma } from '@/lib/prisma'
import { ZipArchive } from 'archiver'
import fs from 'fs'
import path from 'path'

interface RouteParams {
  params: Promise<{ id: string }>
}

const EXCLUDED_DIRS = new Set([
  'node_modules', '.git', '.next', '__pycache__', '.venv', 'venv', 'dist',
  '.oppe-build', // 排除 OPPE 内部构建目录
])

function collectFiles(
  dir: string,
  baseDir: string,
  files: Array<{ relativePath: string; fullPath: string }> = []
): Array<{ relativePath: string; fullPath: string }> {
  if (!fs.existsSync(dir)) return files

  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return files
  }

  for (const entry of entries) {
    // 排除隐藏文件和排除目录
    if (entry.name.startsWith('.') || EXCLUDED_DIRS.has(entry.name)) continue

    const fullPath = path.join(dir, entry.name)
    const relativePath = path.relative(baseDir, fullPath).replace(/\\/g, '/')

    if (entry.isDirectory()) {
      collectFiles(fullPath, baseDir, files)
    } else if (entry.isFile()) {
      files.push({ relativePath, fullPath })
    }
  }

  return files
}

// GET /api/projects/[id]/download — 将 outputDirectory 打包为 ZIP 下载
export async function GET(_request: NextRequest, { params }: RouteParams) {
  // 验证登录状态
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  const projectId = parseInt(id, 10)
  if (isNaN(projectId)) {
    return NextResponse.json({ error: 'Invalid project id' }, { status: 400 })
  }

  // 验证项目归属
  const userId = parseUserId(session)
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  })

  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  const outputDir = (project as { outputDirectory?: string | null }).outputDirectory
  if (!outputDir || !fs.existsSync(outputDir)) {
    return NextResponse.json({ error: '输出目录不存在，请先构建项目' }, { status: 404 })
  }

  // 收集所有文件
  const files = collectFiles(outputDir, outputDir)
  if (files.length === 0) {
    return NextResponse.json({ error: '输出目录为空' }, { status: 404 })
  }

  // 创建项目名称（用于 ZIP 文件名）
  const projectName = project.name.replace(/[\\/:*?"<>|]/g, '_')

  // 使用 ZipArchive 流式打包 ZIP
  const archive = new ZipArchive({
    zlib: { level: 6 }, // 压缩级别
  })

  // 添加所有文件到 ZIP
  for (const file of files) {
    try {
      archive.file(file.fullPath, { name: file.relativePath })
    } catch {
      // 跳过无法读取的文件
      continue
    }
  }

  // 完成打包
  archive.finalize()

  // 将 archiver 流转换为 Web ReadableStream
  const webStream = new ReadableStream({
    start(controller) {
      archive.on('data', (chunk: Buffer) => {
        controller.enqueue(new Uint8Array(chunk))
      })
      archive.on('end', () => {
        controller.close()
      })
      archive.on('error', (err: Error) => {
        controller.error(err)
      })
    },
    cancel() {
      archive.abort()
    },
  })

  return new NextResponse(webStream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${projectName}.zip"`,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  })
}
