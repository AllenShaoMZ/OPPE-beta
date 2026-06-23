/**
 * Build Coordinator — 构建调度器
 *
 * 分析功能依赖图，将独立功能分组为波次（wave），
 * 同波内可并行构建，波间按依赖关系串行。
 */

/** 构建协调所需的最小功能信息 */
export interface BuildFeature {
  id: number
  featureId: string
  description: string
  steps: string
  acceptanceCriteria: string | null
  passes: boolean
  dependencies: string[] // featureId 数组
}

/** 一个波次：一组可并行构建的功能 */
export interface BuildWave {
  waveIndex: number
  features: BuildFeature[]
  /** 此波开始前已完成的功能 featureId 集合 */
  completedBefore: Set<string>
}

/**
 * 根据依赖关系计算波次分组
 *
 * 规则：
 * - 没有依赖（或所有依赖已位于前一波）的功能可放入当前波
 * - 同一波内的功能互不依赖，可安全并行
 * - 如果出现循环依赖（无法找到下一波），剩余功能放入最后一个警告波
 *
 * @param features 按 priority 排序的功能列表
 * @returns 波次分组结果
 */
export function computeWaves(features: BuildFeature[]): BuildWave[] {
  const completed = new Set<string>()
  const remaining = [...features]
  const waves: BuildWave[] = []

  while (remaining.length > 0) {
    const waveFeatures = remaining.filter((f) =>
      f.dependencies.every((depId) => completed.has(depId))
    )

    if (waveFeatures.length === 0) {
      // 循环依赖或数据异常：剩余功能无法找到可构建的波次
      // 放入最后一个警告波（串行执行，已是最安全的兜底）
      waves.push({
        waveIndex: waves.length,
        features: [...remaining],
        completedBefore: new Set(completed),
      })
      break
    }

    waves.push({
      waveIndex: waves.length,
      features: waveFeatures,
      completedBefore: new Set(completed),
    })

    // 标记本波功能为已完成，从剩余列表中移除
    for (const f of waveFeatures) {
      completed.add(f.featureId)
      const idx = remaining.findIndex((r) => r.featureId === f.featureId)
      if (idx !== -1) remaining.splice(idx, 1)
    }
  }

  return waves
}

/**
 * 计算并行度统计
 */
export function parallelismStats(waves: BuildWave[]): {
  totalFeatures: number
  totalWaves: number
  maxParallelism: number
  avgParallelism: number
} {
  const totalFeatures = waves.reduce((sum, w) => sum + w.features.length, 0)
  const parallelisms = waves.map((w) => w.features.length)
  return {
    totalFeatures,
    totalWaves: waves.length,
    maxParallelism: Math.max(1, ...parallelisms),
    avgParallelism: Math.round((parallelisms.reduce((a, b) => a + b, 0) / waves.length) * 10) / 10,
  }
}
