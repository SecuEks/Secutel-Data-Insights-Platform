import { db } from '../../db/client.js'
import {
  getReportProfile,
  type ReportType,
  type NormalizationRuleSet,
} from './report-profile.service.js'
import { executeReportAnalysis } from './report-analysis.service.js'
import type {
  CleaningMode,
  ReportAnalysisResponse,
  ReportResponse,
} from './report.types.js'

type StoredRecord = {
  raw_data: string
}

export function buildReport(
  reportType: ReportType,
  datasetId: string,
  fileId: string,
  cleaningMode: CleaningMode = 'CLEAN',
): ReportResponse {
  const profile = getReportProfile(reportType)

  const storedRecords = db
    .prepare(`
      SELECT raw_data
      FROM processed_records
      WHERE dataset_id = ?
        AND source_file_id = ?
      ORDER BY source_row_number
    `)
    .all(datasetId, fileId) as StoredRecord[]

  const records = storedRecords.map(
    (record) =>
      JSON.parse(record.raw_data) as Record<string, unknown>,
  )

  // -----------------------------------------------------------------
  // Auto-period: read the earliest and latest record_date for this file.
  // These are ISO date strings (YYYY-MM-DD) written during ingest.
  // -----------------------------------------------------------------
  const range = db
    .prepare(`
      SELECT
        MIN(record_date) AS min_date,
        MAX(record_date) AS max_date
      FROM processed_records
      WHERE dataset_id = ?
        AND source_file_id = ?
        AND record_date IS NOT NULL
    `)
    .get(datasetId, fileId) as {
      min_date: string | null
      max_date: string | null
    }

  const periodStart = range?.min_date ?? null
  const periodEnd = range?.max_date ?? null

  const analyses: ReportAnalysisResponse[] =
    profile.analyses.map((analysis) => {
      const ruleset: NormalizationRuleSet | null =
        cleaningMode === 'CLEAN'
          ? profile.normalization?.[analysis.dimension] ?? null
          : null

      const result = executeReportAnalysis(
        records,
        analysis,
        ruleset,
      )

      return {
        analysisId: result.analysisId,
        analysisName: result.analysisName,
        dimension: result.dimension,
        measure: result.measure,
        aggregation: result.aggregation,
        total: result.total,
        rows: result.rows,
        visualisations: result.visualisations,
        normalization: result.normalization,
      }
    })

  return {
    reportType: profile.type,
    reportName: profile.name,
    datasetId,
    fileId,
    sourceRecords: records.length,
    cleaningMode,
    periodStart,
    periodEnd,
    analyses,
  }
}