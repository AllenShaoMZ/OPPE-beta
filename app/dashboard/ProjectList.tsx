'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import ProjectActionMenu from './ProjectActionMenu'

interface ProjectListItem {
  id: number
  name: string
  description: string | null
  status: string
  createdAt: Date
  _count: { toolRecords: number }
}

const statusOptions = [
  { value: 'all', label: '全部' },
  { value: 'completed', label: '已完成' },
  { value: 'partial', label: '部分完成' },
  { value: 'building', label: '构建中' },
  { value: 'planning', label: '规划中' },
  { value: 'failed', label: '失败' },
  { value: 'cancelled', label: '已取消' },
] as const

type StatusFilterValue = (typeof statusOptions)[number]['value']

export default function ProjectList({
  projects,
  statusLabel,
  statusColor,
}: {
  projects: ProjectListItem[]
  statusLabel: Record<string, string>
  statusColor: Record<string, string>
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all')

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      // 搜索过滤：匹配项目名称或描述
      const matchesSearch =
        searchQuery === '' ||
        project.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (project.description &&
          project.description.toLowerCase().includes(searchQuery.toLowerCase()))

      // 状态过滤
      let matchesStatus = true
      if (statusFilter === 'all') {
        matchesStatus = true
      } else if (statusFilter === 'planning') {
        // "规划中" 包含 planning、planned、pending
        matchesStatus =
          project.status === 'planning' ||
          project.status === 'planned' ||
          project.status === 'pending'
      } else {
        matchesStatus = project.status === statusFilter
      }

      return matchesSearch && matchesStatus
    })
  }, [projects, searchQuery, statusFilter])

  const clearFilters = () => {
    setSearchQuery('')
    setStatusFilter('all')
  }

  return (
    <div>
      {/* 搜索和筛选栏 */}
      <div className="mb-6 space-y-4">
        {/* 搜索框 */}
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base pointer-events-none select-none">
            🔍
          </span>
          <input
            type="text"
            placeholder="搜索项目名称或描述..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
          />
        </div>

        {/* 状态筛选标签 */}
        <div className="flex flex-wrap gap-2">
          {statusOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => setStatusFilter(option.value)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                statusFilter === option.value
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {/* 搜索结果为空 */}
      {filteredProjects.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 text-lg mb-4">没有找到匹配的项目</p>
          <button
            onClick={clearFilters}
            className="text-sm text-blue-600 hover:text-blue-700 font-medium underline underline-offset-2"
          >
            清空筛选条件
          </button>
        </div>
      ) : (
        /* 项目卡片网格 — 保持与原有样式一致 */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((project) => (
            <div key={project.id} className="relative group">
              <Link
                href={
                  project.status === 'failed' || project.status === 'partial'
                    ? `/projects/${project.id}/build`
                    : `/projects/${project.id}`
                }
                className={`rounded-xl border bg-white p-5 shadow-sm hover:shadow-md transition-shadow block ${
                  project.status === 'failed'
                    ? 'border-red-300'
                    : project.status === 'partial'
                      ? 'border-orange-300'
                      : 'border-gray-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h2 className="text-base font-semibold text-gray-900 truncate flex-1">
                    {project.name}
                  </h2>
                  <span
                    className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                      statusColor[project.status] ?? 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {statusLabel[project.status] ?? project.status}
                  </span>
                </div>
                {project.description && (
                  <p className="text-sm text-gray-500 mb-2 line-clamp-2">
                    {project.description}
                  </p>
                )}
                <p className="text-xs text-gray-400">
                  {new Date(project.createdAt).toLocaleDateString('zh-CN')}
                </p>
                {project._count.toolRecords > 0 && (
                  <p className="text-xs text-gray-400 mt-1">
                    {project._count.toolRecords} 条记录
                  </p>
                )}
              </Link>
              {/* 统一操作菜单（悬浮时显示在卡片右上角） */}
              <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <ProjectActionMenu
                  projectId={project.id}
                  projectName={project.name}
                  recordCount={project._count.toolRecords}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
