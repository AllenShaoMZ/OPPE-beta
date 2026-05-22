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

export type SSEMessage =
  | { type: 'progress'; message: string }
  | { type: 'done'; feature_id: string }
  | { type: 'error'; message: string }
  | { type: 'qa_start'; feature_id: string; description: string }
  | { type: 'qa_result'; feature_id: string; passes: boolean; description: string; errorMessage?: string }
