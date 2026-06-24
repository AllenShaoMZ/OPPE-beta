'use client'

import { useState, useCallback } from 'react'
import BuildProgress from './BuildProgress'
import PreviewFrame from './PreviewFrame'

interface BuildViewProps {
  projectId: number
  totalFeatures: number
  outputDirectory?: string | null
  techStack?: string
}

/**
 * 客户端包装组件：管理 file_write 事件触发的刷新计数，
 * 联动 BuildProgress 和 PreviewFrame。
 */
export default function BuildView({
  projectId,
  totalFeatures,
  outputDirectory,
  techStack,
}: BuildViewProps) {
  const [refreshKey, setRefreshKey] = useState(0)

  const handleFileWrite = useCallback((_path: string) => {
    setRefreshKey((prev) => prev + 1)
  }, [])

  return (
    <>
      <BuildProgress
        projectId={projectId}
        totalFeatures={totalFeatures}
        outputDirectory={outputDirectory}
        techStack={techStack}
        onFileWrite={handleFileWrite}
      />
      <PreviewFrame
        projectId={projectId}
        outputDirectory={outputDirectory}
        refreshKey={refreshKey}
      />
    </>
  )
}
