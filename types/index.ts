export interface FeatureItem {
  id: string
  category: 'core' | 'enhancement' | 'ux'
  priority: number
  dependencies: string[]
  description: string
  steps: string[]
  passes: boolean
}

export interface FeatureList {
  product_name: string
  product_summary: string
  generated_at: string
  features: FeatureItem[]
  assumptions: string[]
}

export interface SprintContract {
  feature_id: string
  description: string
  acceptance_criteria: string[]
  out_of_scope: string[]
  builder_self_assessment: BuilderSelfAssessment | null
}

export interface BuilderSelfAssessment {
  criteria_results: Array<{
    criterion: string
    result: 'pass' | 'fail' | 'partial'
  }>
  notes: string
}

export type FieldType = 'text' | 'number' | 'date' | 'datetime' | 'select' | 'textarea'

export interface ToolField {
  key: string
  label: string
  type: FieldType
  required: boolean
  placeholder?: string
  options?: { value: string; label: string }[]
  unit?: string
}

export interface StatConfig {
  type: 'count' | 'sum'
  fieldKey?: string
  label: string
}

// ── 显示模式 ──────────────────────────────────────────────────────────────────

export type DisplayMode = 'table' | 'cards' | 'dashboard' | 'kanban'

export interface ChartConfig {
  type: 'pie' | 'bar' | 'line'
  groupByField: string   // 按哪个字段分组
  valueField: string     // 数值字段
  title?: string
}

export interface ToolSchema {
  title: string
  description: string
  primaryField: string
  displayMode?: DisplayMode  // 根据工具类型自动选择展示形态
  chartConfig?: ChartConfig  // displayMode 为 dashboard 时的图表配置
  fields: ToolField[]
  stats: StatConfig[]
}

// ── Elicitor Agent types ─────────────────────────────────────────────────────

export interface ElicitQuestion {
  id: string
  text: string
  multi_select: boolean
  options: string[]
  has_other: boolean
}

export interface ElicitAnswer {
  question_id: string
  selected: string[]
  other_text?: string
}

export interface ElicitRound {
  questions: ElicitQuestion[]
  answers: ElicitAnswer[]
}

export interface ElicitRequest {
  initial_description: string
  rounds: ElicitRound[]
}

export interface ElicitResponse {
  status: 'needs_more' | 'complete'
  summary_so_far: string
  questions?: ElicitQuestion[]
  structured_requirements?: string
}

// ── SSE messages ─────────────────────────────────────────────────────────────

export type FailureCategory = 'code_error' | 'env_issue' | 'qa_criteria' | 'empty_output' | 'unknown'

export type SSEMessage =
  | { type: 'progress'; message: string }
  | { type: 'done'; feature_id: string }
  | { type: 'error'; message: string; code?: string; retryable?: boolean }
  | { type: 'builder_start'; feature_id: string; description: string; round: number }
  | { type: 'builder_result'; feature_id: string; report: string; selfAssessment: BuilderSelfAssessment; round: number }
  | { type: 'qa_start'; feature_id: string; description: string; round: number }
  | { type: 'qa_fail_retry'; feature_id: string; round: number; reason: string; scores: { functional: number; data_correctness: number; ux: number; visual: number } }
  | { type: 'qa_result'; feature_id: string; passes: boolean; description: string; errorMessage?: string; scores?: { functional: number; data_correctness: number; ux: number; visual: number }; failureCategory?: FailureCategory; failureSummary?: string }
  | { type: 'file_write'; feature_id: string; path: string }
  | { type: 'file_cleanup'; output_directory: string; removed: number }
  | { type: 'schema_error'; message: string }
  | { type: 'wave_plan'; message: string; waves: number[]; totalWaves: number }
  | { type: 'wave_start'; waveIndex: number; count: number; totalWaves: number }
  | { type: 'wave_done'; waveIndex: number; passed: number; failed: number }
  | { type: 'cancelled'; message: string }
  | { type: 'auto_retry_start'; message: string; total: number }
  | { type: 'auto_retry_wave'; wave: number; total: number; maxWaves: number }
  | { type: 'auto_retry_wave_done'; wave: number; passed: number; failed: number }
