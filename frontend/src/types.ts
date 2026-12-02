/** Subset of SEKF DecideResponse / pilot JSON used by the demo dashboard. */

export type FinalAction =
  | 'PROMOTE'
  | 'ATTACH_EVIDENCE'
  | 'KEEP_EPISODIC'
  | 'QUARANTINE'
  | 'REVISE'
  | 'REJECT'
  | 'ESCALATE_FOR_REVIEW'

export interface CallMetadataBits {
  model?: string
  provider?: string
  prompt_version?: string
  temperature?: number
  latency_ms?: number
  estimated_cost_usd?: number
}

export interface HistorianAssessment extends CallMetadataBits {
  assessment_id: string
  provenance_quality: string
  temporal_relation: string
  conflict_type: string
  source_reliability_score: number
  confidence: number
  rationale: string
  related_claim_ids?: string[]
  supersedes_claim_id?: string | null
}

export interface JudgeAssessment extends CallMetadataBits {
  assessment_id: string
  label: string
  confidence: number
  rationale: string
  supporting_evidence_ids?: string[]
  refuting_evidence_ids?: string[]
  missing_information?: string[]
}

export interface SynthesizerRecommendation extends CallMetadataBits {
  recommendation_id: string
  recommended_action: FinalAction
  confidence: number
  rationale: string
  unresolved_questions?: string[]
}

export interface DecisionRecord {
  decision_id: string
  candidate_claim_id: string
  final_action: FinalAction
  rule_action: FinalAction
  policy_version: string
  rule_ids_fired: string[]
  explanation: string
  cost?: {
    llm_calls: number
    input_tokens: number
    output_tokens: number
    latency_ms: number
    estimated_cost_usd: number
  }
}

export interface RoleFailure {
  role: string
  error_type: string
  message: string
}

export interface DecideResponse {
  mode: string
  decision: DecisionRecord
  historian: HistorianAssessment | null
  judge: JudgeAssessment | null
  synthesizer: SynthesizerRecommendation | null
  memory_delta?: unknown
  role_errors: RoleFailure[]
  wall_latency_ms: number
}

export interface SystemSummary {
  n: number
  final_action_macro_f1: number
  promotion_precision: number | null
  promotion_recall: number | null
  revision_accuracy: number | null
  contradiction_f1_refuted: number | null
  median_latency_ms: number
  llm_calls: number
  tokens: number
  estimated_cost_usd: number
  predicted_actions: Record<string, number>
  errors: number
  error_rate?: number
}

export interface PilotSummary {
  generated_at: string
  git_sha: string
  split: string
  n_cases: number
  n_requested?: number
  live: boolean
  provider: string
  model: string
  historian: string
  synthesizer: string
  policy: string
  mode: string
  systems: Record<string, SystemSummary | null>
  promising?: boolean
  stop_reason?: string
  budget_s?: number
  elapsed_s?: number
  source?: string
  single_judge_fill?: string
  single_judge_n?: number
  council_fill?: string
  council_n?: number
  llm_base_url?: string
  honest?: boolean
}

export interface AgreementField {
  field: string
  n: number
  agree_pct: number
  kappa: number
}

export interface AgreementData {
  n_cases: number
  fields: AgreementField[]
  source?: string
  min_kappa_threshold?: number
  notes?: string
}

export interface PerCaseRow {
  system: string
  case_id: string
  category: string
  gold_action: string
  final_action: string | null
  error: string | null
}

export interface CoverageData {
  n_cases_dataset: number
  n_cases_pilot: number
  by_category: Record<string, number>
  by_annotator: Record<string, number>
  pilot_by_category: Record<string, number>
  n_cases_dev?: number
  n_cases_test?: number
}

export type PipelineStage =
  | 'idle'
  | 'submitting'
  | 'memory'
  | 'historian'
  | 'judge'
  | 'synthesizer'
  | 'policy'
  | 'done'
  | 'error'

export const SYSTEM_ORDER = [
  'direct_storage',
  'latest_write_wins',
  'static_rag',
  'single_judge',
  'generic_ensemble',
  'proposed_council',
] as const

export const SYSTEM_LABELS: Record<string, string> = {
  direct_storage: 'Direct storage',
  latest_write_wins: 'Latest-write-wins',
  static_rag: 'Static RAG',
  single_judge: 'Single judge',
  generic_ensemble: 'Generic ensemble',
  proposed_council: 'SEKF council',
}
