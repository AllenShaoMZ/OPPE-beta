'use client'

import { useState } from 'react'
import FileBrowser from './FileBrowser'

export default function OutputFilesSection({ projectId }: { projectId: number }) {
  const [collapsed, setCollapsed] = useState(true)

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm mt-6">
      {/* 标题行 */}
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-50 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2">
          <span className="text-lg">📁</span>
          <h2 className="text-base font-semibold text-gray-900">生成文件</h2>
          <span className="text-xs text-gray-400 font-normal">
            浏览构建输出目录中的文件
          </span>
        </div>
        <span className="text-xs text-gray-400 transition-transform duration-200"
          style={{ transform: collapsed ? 'rotate(0deg)' : 'rotate(180deg)' }}
        >
          ▾
        </span>
      </button>

      {!collapsed && (
        <div className="px-6 pb-6 pt-0">
          <FileBrowser projectId={projectId} />
        </div>
      )}
    </div>
  )
}
