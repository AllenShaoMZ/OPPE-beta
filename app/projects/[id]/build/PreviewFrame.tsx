'use client'

import { useEffect, useRef, useState } from 'react'

interface PreviewFrameProps {
  projectId: number
  outputDirectory?: string | null
  /** 每次文件写入时递增，触发 iframe 刷新 */
  refreshKey?: number
}

export default function PreviewFrame({
  projectId,
  outputDirectory,
  refreshKey = 0,
}: PreviewFrameProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview')
  const [fileContent, setFileContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const prevRefreshKeyRef = useRef(refreshKey)

  const hasOutput = !!outputDirectory

  // 加载 index.html 源代码（代码模式用）
  const loadSourceCode = async () => {
    if (!hasOutput) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/preview?file=index.html`)
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`)
      }
      const text = await res.text()
      setFileContent(text)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
      setFileContent(null)
    } finally {
      setLoading(false)
    }
  }

  // 模式切换到代码时加载源代码
  useEffect(() => {
    if (viewMode === 'code' && hasOutput) {
      loadSourceCode()
    }
  }, [viewMode, hasOutput, refreshKey])

  // 刷新 iframe
  useEffect(() => {
    if (refreshKey !== prevRefreshKeyRef.current && hasOutput && viewMode === 'preview') {
      prevRefreshKeyRef.current = refreshKey
      if (iframeRef.current) {
        iframeRef.current.src = iframeRef.current.src // 直接刷新
      }
    }
  }, [refreshKey, hasOutput, viewMode])

  // 无输出目录时显示占位
  if (!hasOutput) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">实时预览</h2>
        </div>
        <div className="px-6 py-12 text-center">
          <svg
            className="mx-auto h-12 w-12 text-gray-300 mb-3"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
            />
          </svg>
          <p className="text-sm text-gray-400">等待构建输出...</p>
          <p className="text-xs text-gray-300 mt-1">
            构建开始后，生成的文件将在此处实时预览
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      {/* 头部：标题 + 模式切换 */}
      <div className="px-6 py-4 border-b border-gray-100">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">实时预览</h2>
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
            <button
              onClick={() => setViewMode('preview')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'preview'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              预览
            </button>
            <button
              onClick={() => setViewMode('code')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'code'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              代码
            </button>
          </div>
        </div>
      </div>

      {/* 预览模式：iframe */}
      {viewMode === 'preview' && (
        <div className="relative" style={{ height: '500px' }}>
          <iframe
            ref={iframeRef}
            src={`/api/projects/${projectId}/preview?t=${refreshKey}`}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin"
            title="项目预览"
            loading="lazy"
          />
          {/* 刷新指示器 */}
          {refreshKey > 0 && (
            <div className="absolute top-2 right-2 bg-green-500 text-white text-xs px-2 py-1 rounded-full opacity-80 pointer-events-none animate-pulse">
              已更新
            </div>
          )}
        </div>
      )}

      {/* 代码模式：源代码展示 */}
      {viewMode === 'code' && (
        <div className="relative" style={{ maxHeight: '500px', overflow: 'auto' }}>
          {loading && (
            <div className="flex items-center justify-center py-12">
              <svg
                className="animate-spin h-6 w-6 text-blue-500"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              <span className="ml-2 text-sm text-gray-400">加载源代码...</span>
            </div>
          )}
          {error && (
            <div className="px-6 py-8 text-center">
              <svg
                className="mx-auto h-8 w-8 text-red-300 mb-2"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                />
              </svg>
              <p className="text-sm text-red-400">{error}</p>
              <button
                onClick={loadSourceCode}
                className="mt-2 text-xs text-blue-500 hover:text-blue-600 underline"
              >
                重试
              </button>
            </div>
          )}
          {!loading && !error && fileContent !== null && (
            <pre className="p-6 text-xs font-mono text-gray-700 whitespace-pre-wrap break-all leading-relaxed bg-gray-50 min-h-[200px]">
              <code>{fileContent}</code>
            </pre>
          )}
          {!loading && !error && fileContent === null && (
            <div className="px-6 py-8 text-center text-sm text-gray-400">
              点击上方「代码」标签加载源代码
            </div>
          )}
        </div>
      )}
    </div>
  )
}
