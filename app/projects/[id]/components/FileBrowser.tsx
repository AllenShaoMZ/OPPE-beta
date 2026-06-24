'use client'

import { useState, useEffect, useCallback } from 'react'

interface FileEntry {
  path: string
  size: number
  ext: string
  modifiedAt: string
}

interface FileNode {
  name: string
  path: string
  ext: string
  isDir: boolean
  children: FileNode[]
}

interface FileContent {
  binary: boolean
  content?: string
  size: number
  ext: string
}

function buildTree(files: FileEntry[]): FileNode[] {
  const root: FileNode = { name: '', path: '', ext: '', isDir: true, children: [] }

  for (const file of files) {
    const parts = file.path.split('/')
    let current = root

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const isLast = i === parts.length - 1
      const nodePath = parts.slice(0, i + 1).join('/')

      let child = current.children.find((c) => c.name === part)
      if (!child) {
        child = {
          name: part,
          path: nodePath,
          ext: isLast ? getExt(part) : '',
          isDir: !isLast,
          children: [],
        }
        current.children.push(child)
      }
      current = child
    }
  }

  // Sort: directories first, then alphabetically
  const sortNodes = (nodes: FileNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    for (const node of nodes) {
      if (node.isDir) sortNodes(node.children)
    }
  }
  sortNodes(root.children)

  return root.children
}

function getExt(filename: string): string {
  const dot = filename.lastIndexOf('.')
  return dot > 0 ? filename.slice(dot).toLowerCase() : ''
}

function getFileIcon(ext: string): string {
  switch (ext) {
    case '.js':
    case '.jsx':
    case '.ts':
    case '.tsx':
    case '.mjs':
    case '.cjs':
      return '📄'
    case '.css':
    case '.scss':
    case '.less':
      return '🎨'
    case '.md':
    case '.mdx':
      return '📝'
    case '.json':
      return '📋'
    case '.html':
    case '.htm':
      return '🌐'
    case '.svg':
      return '🖼️'
    case '.py':
    case '.rb':
    case '.php':
    case '.go':
    case '.rs':
      return '🐍'
    default:
      return '📄'
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function TreeNode({
  node,
  depth,
  selectedPath,
  expandedDirs,
  onToggleDir,
  onSelectFile,
}: {
  node: FileNode
  depth: number
  selectedPath: string | null
  expandedDirs: Set<string>
  onToggleDir: (path: string) => void
  onSelectFile: (path: string) => void
}) {
  const isExpanded = expandedDirs.has(node.path)
  const isSelected = selectedPath === node.path

  if (node.isDir) {
    return (
      <div>
        <button
          onClick={() => onToggleDir(node.path)}
          className="w-full text-left px-2 py-1 hover:bg-gray-100 rounded transition-colors flex items-center gap-1.5 text-sm group"
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
        >
          <span className="text-xs w-4 text-center shrink-0 transition-transform duration-150"
            style={{ transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
          >
            ▸
          </span>
          <span className="shrink-0">{isExpanded ? '📂' : '📁'}</span>
          <span className="text-gray-700 truncate">{node.name}</span>
        </button>
        {isExpanded && (
          <div>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                expandedDirs={expandedDirs}
                onToggleDir={onToggleDir}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <button
      onClick={() => onSelectFile(node.path)}
      className={`w-full text-left px-2 py-1 hover:bg-gray-100 rounded transition-colors flex items-center gap-1.5 text-sm ${
        isSelected ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-600'
      }`}
      style={{ paddingLeft: `${depth * 16 + 8}px` }}
    >
      <span className="w-4 shrink-0" />
      <span className="shrink-0">{getFileIcon(node.ext)}</span>
      <span className="truncate">{node.name}</span>
    </button>
  )
}

export default function FileBrowser({ projectId }: { projectId: number }) {
  const [files, setFiles] = useState<FileEntry[]>([])
  const [tree, setTree] = useState<FileNode[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<FileContent | null>(null)
  const [contentLoading, setContentLoading] = useState(false)
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set())

  // Fetch file list
  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await fetch(`/api/projects/${projectId}/files`)
        if (!res.ok) throw new Error('Failed to load files')
        const data = await res.json()
        if (!cancelled) {
          setFiles(data.files)
          setTree(buildTree(data.files))
          // Auto-expand first level
          const firstLevelDirs = new Set<string>()
          for (const node of data.files) {
            const parts = node.path.split('/')
            if (parts.length > 1) {
              firstLevelDirs.add(parts[0])
            }
          }
          setExpandedDirs(firstLevelDirs)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unknown error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [projectId])

  // Load file content
  const loadFileContent = useCallback(async (filePath: string) => {
    setSelectedPath(filePath)
    setContentLoading(true)
    setFileContent(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/files/${encodeURIComponent(filePath)}`)
      if (!res.ok) throw new Error('Failed to load file')
      const data = await res.json()
      setFileContent(data)
    } catch (e) {
      setFileContent({ binary: false, content: `Error: ${e instanceof Error ? e.message : 'Unknown error'}`, size: 0, ext: '' })
    } finally {
      setContentLoading(false)
    }
  }, [projectId])

  const toggleDir = useCallback((dirPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev)
      if (next.has(dirPath)) {
        next.delete(dirPath)
      } else {
        next.add(dirPath)
      }
      return next
    })
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-6 w-6 border-2 border-gray-300 border-t-blue-500" />
        <span className="ml-2 text-sm text-gray-500">加载文件列表...</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm text-red-500">加载失败：{error}</p>
      </div>
    )
  }

  if (files.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm text-gray-400">输出目录为空</p>
      </div>
    )
  }

  const currentFile = files.find((f) => f.path === selectedPath)

  return (
    <div className="flex flex-col lg:flex-row gap-0 border border-gray-200 rounded-lg overflow-hidden bg-white min-h-[400px] max-h-[70vh]">
      {/* File tree — left sidebar */}
      <div className="lg:w-72 lg:min-w-[240px] border-b lg:border-b-0 lg:border-r border-gray-200 bg-gray-50 overflow-y-auto flex-shrink-0 max-h-[200px] lg:max-h-none">
        <div className="px-3 py-2 border-b border-gray-200 bg-white sticky top-0 z-10">
          <span className="text-xs font-medium text-gray-500">
            {files.length} 个文件
          </span>
        </div>
        <div className="py-1">
          {tree.map((node) => (
            <TreeNode
              key={node.path}
              node={node}
              depth={0}
              selectedPath={selectedPath}
              expandedDirs={expandedDirs}
              onToggleDir={toggleDir}
              onSelectFile={loadFileContent}
            />
          ))}
        </div>
      </div>

      {/* File content — right panel */}
      <div className="flex-1 overflow-y-auto bg-white min-h-[300px]">
        {!selectedPath && (
          <div className="flex items-center justify-center h-full py-16">
            <p className="text-sm text-gray-400">← 选择文件查看内容</p>
          </div>
        )}

        {contentLoading && (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-5 w-5 border-2 border-gray-300 border-t-blue-500" />
            <span className="ml-2 text-sm text-gray-500">加载中...</span>
          </div>
        )}

        {!contentLoading && fileContent && (
          <div className="h-full flex flex-col">
            {/* File header */}
            <div className="px-4 py-2 border-b border-gray-100 bg-gray-50 flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2 min-w-0">
                <span>{getFileIcon(fileContent.ext)}</span>
                <span className="text-sm font-mono text-gray-700 truncate">{selectedPath}</span>
              </div>
              <span className="text-xs text-gray-400 shrink-0 ml-2">
                {formatSize(fileContent.size)}
              </span>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto">
              {fileContent.binary ? (
                <div className="flex items-center justify-center py-16">
                  <div className="text-center">
                    <span className="text-4xl">📦</span>
                    <p className="mt-3 text-sm text-gray-500">无法预览二进制文件</p>
                    <p className="mt-1 text-xs text-gray-400">
                      大小：{formatSize(fileContent.size)}
                    </p>
                  </div>
                </div>
              ) : (
                <pre className="p-4 text-sm font-mono text-gray-800 leading-relaxed overflow-auto whitespace-pre">
                  <code>{fileContent.content}</code>
                </pre>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
