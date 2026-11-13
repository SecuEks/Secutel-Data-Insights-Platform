import type { ReportType } from './report-profile.service.js'

export type ReportNormalizationStats = {
  applied: boolean
  field: string | null
  collapsed: number
  unmatched: string[]
  unmatchedDistinctCount: number
}

export type ReportAnalysisRowResponse = {
  dimension: string
  value: number
  secondaryValue?: number
}

export type ReportAnalysisResponse = {
  analysisId: string
  analysisName: string
  dimension: string
  measure: string
  aggregation: 'COUNT' | 'SUM'
  total: number
  rows: ReportAnalysisRowResponse[]
  visualisations: Array<'BAR' | 'COLUMN' | 'PIE' | 'TABLE'>
  normalization?: ReportNormalizationStats
}

export type CleaningMode = 'CLEAN' | 'RAW'

export type ReportFilters = {
  regions?: string[]
}

export type ReportResponse = {
  reportType: ReportType
  reportName: string
  datasetId: string
  fileId: string
  sourceRecords: number
  cleaningMode?: CleaningMode
  periodStart: string | null
  periodEnd: string | null
  analyses: ReportAnalysisResponse[]
  warnings?: string[]
  filters?: ReportFilters
  insights?: string[] // <-- ADDED
}