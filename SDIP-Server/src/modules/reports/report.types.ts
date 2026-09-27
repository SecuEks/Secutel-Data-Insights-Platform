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

// export type ReportResponse = {
//   reportType: ReportType
//   reportName: string
//   datasetId: string
//   fileId: string
//   sourceRecords: number
//   cleaningMode?: CleaningMode
//   analyses: ReportAnalysisResponse[]
// }

export type ReportResponse = {
  reportType: ReportType
  reportName: string
  datasetId: string
  fileId: string
  sourceRecords: number
  cleaningMode?: CleaningMode
  // Auto-computed from the source records' earliest and latest dates.
  // Falls back to null when the source has no date column.
  periodStart: string | null
  periodEnd: string | null
  analyses: ReportAnalysisResponse[]
}
