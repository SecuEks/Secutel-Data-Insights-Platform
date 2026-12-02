import { db } from '../../db/client.js'
import {
  getReportProfile,
  type ReportType,
  type NormalizationRuleSet,
} from './report-profile.service.js'
import { applyBusinessRules, applyReportFamilyRules } from './business-rules.js'
import { getAppSettings } from '../settings/settings.service.js'
import type { ReportFamily } from '../settings/settings.service.js'
import { executeReportAnalysis } from './report-analysis.service.js'
import type {
  CleaningMode,
  ReportAnalysisResponse,
  ReportFilters,
  ReportResponse,
} from './report.types.js'

type StoredRecord = { raw_data: string; source_file_id?: string | null }

function buildRegionClause(regions: string[] | undefined) {
  const list = (regions ?? []).filter((r): r is string => typeof r === 'string' && r.length > 0)
  if (list.length === 0) return { clause: '', params: [] as string[] }
  const placeholders = list.map(() => '?').join(',')
  return {
    clause: ` AND region IN (SELECT site_name FROM site_regions WHERE region IN (${placeholders}))`,
    params: list,
  }
}

function getNumberFromRow(row: Record<string, any>, candidates: string[]): number {
  for (const key of candidates) {
    if (row[key] !== undefined && row[key] !== null) {
      return Number(row[key]) || 0;
    }
  }
  for (const key of Object.keys(row)) {
    for (const cand of candidates) {
      if (key.toLowerCase().includes(cand.toLowerCase())) {
        return Number(row[key]) || 0;
      }
    }
  }
  return 0;
}

function isBuiltInReportType(value: string): value is ReportType {
  return value === 'VV_MAINTENANCE' ||
    value === 'INACTIVE_CAMERAS' ||
    value === 'CONFIGURATION_ERRORS'
}

export class InvalidReportFamilyMeasureError extends Error {
  constructor(familyName: string, measureField: string) {
    super(`Report family "${familyName}" cannot sum non-numeric values in "${measureField}"`)
    this.name = 'InvalidReportFamilyMeasureError'
  }
}

export async function buildReport(
  reportType: string,
  datasetId: string,
  fileId: string | undefined,
  cleaningMode: CleaningMode = 'CLEAN',
  filters?: ReportFilters,
  periodStart?: string,
  periodEnd?: string,
  secondaryFileId?: string,
  familySnapshot?: ReportFamily,
): Promise<ReportResponse> {
  const settings = await getAppSettings()
  const family = familySnapshot?.id === reportType
    ? familySnapshot
    : settings.reportFamilies.find((item) => item.id === reportType)
  if (family && family.datasetId !== datasetId) {
    throw new Error(`Report family "${family.name}" is configured for a different dataset`)
  }
  let profile
  if (family) {
    profile = {
        type: family.id,
        name: family.name,
        source: { sheetName: family.sheetName ?? '' },
        processed: { sheetName: family.sheetName ?? 'Records', fields: [] },
        analyses: [{
          id: family.id,
          name: family.name,
          dimension: family.groupBy,
          measure: family.aggregation === 'SUM' ? family.measure ?? family.groupBy : family.groupBy,
          aggregation: family.aggregation,
          outputSheet: family.name,
          outputFields: [family.groupBy, family.measure || 'Count'],
          visualisations: family.visualisations,
        }],
      }
  } else if (isBuiltInReportType(reportType)) {
    profile = await getReportProfile(reportType)
  } else {
    throw new Error(`Unknown report type: ${reportType}`)
  }
  const regionFilter = buildRegionClause(filters?.regions)
  const dateClauses: string[] = []
  const dateParams: string[] = []
  if (periodStart) { dateClauses.push('AND record_date >= ?'); dateParams.push(periodStart) }
  if (periodEnd) { dateClauses.push('AND record_date <= ?'); dateParams.push(periodEnd) }
  const isConfigurationComparison =
    reportType === 'CONFIGURATION_ERRORS' && Boolean(fileId && secondaryFileId)
  const warnings: string[] = []
  if (
    isConfigurationComparison &&
    (filters?.regions?.length || periodStart || periodEnd)
  ) {
    warnings.push(
      'Date and region filters are not applied to Configuration Errors summary comparisons; choose the appropriate source files instead.',
    )
  }

  let records: Record<string, unknown>[] = []

  // Merge logic for Configuration Errors (Present Week vs Previous Week)
  if (reportType === 'CONFIGURATION_ERRORS' && fileId && secondaryFileId) {
    const primaryAnalysis = profile.analyses[0]
    if (!primaryAnalysis) throw new Error('Configuration Errors profile has no analyses')
    const dimKey = primaryAnalysis.dimension
    const measureKey = primaryAnalysis.measure

    const storedA = await db.prepare(`
      SELECT raw_data FROM processed_records
      WHERE dataset_id = ? AND source_file_id = ?
    `).all(datasetId, fileId) as StoredRecord[]
    const rowsA = applyBusinessRules(
      storedA.map((row) => ({ datasetId, fileId, record: JSON.parse(row.raw_data) as Record<string, unknown> })),
      settings.customRules,
    ).map(({ record }) => record)

    const storedB = await db.prepare(`
      SELECT raw_data FROM processed_records
      WHERE dataset_id = ? AND source_file_id = ?
    `).all(datasetId, secondaryFileId) as StoredRecord[]
    const rowsB = applyBusinessRules(
      storedB.map((row) => ({ datasetId, fileId: secondaryFileId, record: JSON.parse(row.raw_data) as Record<string, unknown> })),
      settings.customRules,
    ).map(({ record }) => record)

    const map = new Map<string, { value: number, secondaryValue: number }>()

    // Process Current Week
    for (const row of rowsA) {
      const dim = String(row[dimKey] || 'Unknown')
      const val = getNumberFromRow(row, ['Number of Records Of Present Week', 'Number of Records'])
      const existing = map.get(dim) || { value: 0, secondaryValue: 0 }
      map.set(dim, { ...existing, value: existing.value + val })
    }

    // Process Previous Week
    for (const row of rowsB) {
      const dim = String(row[dimKey] || 'Unknown')
      const val = getNumberFromRow(row, ['Number of Records Of Previous Week', 'Number of Records'])
      const existing = map.get(dim) || { value: 0, secondaryValue: 0 }
      map.set(dim, { ...existing, secondaryValue: existing.secondaryValue + val })
    }

    records = Array.from(map.entries()).map(([dim, counts]) => ({
      [dimKey]: dim,
      [measureKey]: counts.value,
      secondaryValue: counts.secondaryValue
    }))

  } else {
    // Standard logic for single file / VV / Inactive
    const fileClause = fileId ? 'AND source_file_id = ?' : ''

    const baseParams: any[] = [datasetId]
    if (fileId) baseParams.push(fileId)
    if (regionFilter.params.length > 0) baseParams.push(...regionFilter.params)
    if (dateParams.length > 0) baseParams.push(...dateParams)

    const storedRecords = await db.prepare(`
      SELECT raw_data, source_file_id FROM processed_records WHERE dataset_id = ? ${fileClause} ${regionFilter.clause} ${dateClauses.join(' ')} ORDER BY source_row_number
    `).all(...baseParams) as StoredRecord[]

    records = applyBusinessRules(
      storedRecords.map((row) => ({
        datasetId,
        fileId: row.source_file_id ?? null,
        record: JSON.parse(row.raw_data) as Record<string, unknown>,
      })),
      settings.customRules,
    ).map(({ record }) => record).filter((record) =>
      !family?.sheetName || record.sourceSheet === family.sheetName,
    )
  }
  if (family) records = applyReportFamilyRules(records, family.rules)
  if (family?.aggregation === 'SUM' && family.measure) {
    const measureField = family.measure
    const hasInvalidMeasure = records.some((record) => {
      const value = record[measureField]
      return value !== null &&
        value !== undefined &&
        String(value).trim() !== '' &&
        !Number.isFinite(Number(value))
    })
    if (hasInvalidMeasure) {
      throw new InvalidReportFamilyMeasureError(family.name, measureField)
    }
  }

  const rangeFileClause = fileId
    ? reportType === 'CONFIGURATION_ERRORS' && secondaryFileId
      ? 'AND source_file_id IN (?, ?)'
      : 'AND source_file_id = ?'
    : ''
  const rangeParams: unknown[] = [datasetId]
  if (fileId) {
    rangeParams.push(fileId)
    if (reportType === 'CONFIGURATION_ERRORS' && secondaryFileId) {
      rangeParams.push(secondaryFileId)
    }
  }
  const rangeRegionFilter = isConfigurationComparison
    ? { clause: '', params: [] as string[] }
    : regionFilter
  const rangeDateClauses = isConfigurationComparison ? [] : dateClauses
  const familySheetClause = family?.sheetName
    ? `AND raw_data::jsonb ->> 'sourceSheet' = ?`
    : ''
  if (rangeRegionFilter.params.length > 0) rangeParams.push(...rangeRegionFilter.params)
  if (rangeDateClauses.length > 0) rangeParams.push(...dateParams)
  if (family?.sheetName) rangeParams.push(family.sheetName)

  const range = await db.prepare(`
      SELECT MIN(record_date) AS min_date, MAX(record_date) AS max_date
      FROM processed_records
      WHERE dataset_id = ? ${rangeFileClause} ${rangeRegionFilter.clause}
        AND record_date IS NOT NULL ${rangeDateClauses.join(' ')} ${familySheetClause}
  `).get(...rangeParams) as any

  const analyses: ReportAnalysisResponse[] = profile.analyses.map((analysis) => {
    let ruleset: NormalizationRuleSet | null = null;
    if (cleaningMode === 'CLEAN' && profile.normalization) {
      ruleset = profile.normalization[analysis.dimension] || null;
    }

    let activeAnalysis = analysis;
    if (reportType === 'CONFIGURATION_ERRORS' && fileId && secondaryFileId) {
      activeAnalysis = { ...analysis, secondaryMeasure: 'secondaryValue' };
    }

    const result = executeReportAnalysis(records, activeAnalysis, ruleset)

    // FILTER OUT ZEROS: If both value and secondaryValue are 0, drop the row
    const filteredRows = result.rows.filter(r => {
      const hasPrimary = r.value > 0;
      const hasSecondary = (r.secondaryValue || 0) > 0;
      return hasPrimary || hasSecondary;
    });

    const newTotal = filteredRows.reduce((sum, r) => sum + r.value, 0);

    return {
      analysisId: result.analysisId,
      analysisName: result.analysisName,
      dimension: result.dimension,
      measure: result.measure,
      aggregation: result.aggregation,
      total: newTotal,
      rows: filteredRows,
      visualisations: result.visualisations,
      ...(result.normalization ? { normalization: result.normalization } : {}),
    }
  })

  for (const analysis of analyses) {
    if (analysis.rows.length === 0 && records.length > 0) {
      warnings.push(`Analysis "${analysis.analysisName}" produced no results. Check column mappings.`)
    }
  }

  // Generate insights
  const insights = generateInsights(reportType, analyses);

  return {
    reportType: profile.type,
    reportName: profile.name,
    datasetId,
    fileId: fileId || '',
    sourceRecords: records.length,
    cleaningMode,
    periodStart: range?.min_date ?? (isConfigurationComparison ? null : periodStart ?? null),
    periodEnd: range?.max_date ?? (isConfigurationComparison ? null : periodEnd ?? null),
    analyses,
    warnings,
    insights, // <-- ADDED
    ...(filters?.regions?.length ? { filters: { regions: filters.regions } } : {}),
  }
}

// ADDED: Insight Generator
function generateInsights(reportType: string, analyses: ReportAnalysisResponse[]): string[] {
  const insights: string[] = []
  const primary = analyses[0]

  if (!primary || primary.rows.length === 0) {
    return ["No data available to generate insights for this period."]
  }

  const total = primary.total || 1
  const topRow = primary.rows[0]
  if (!topRow) return ['No data available to generate insights for this period.']
  const topPercent = Math.round((topRow.value / total) * 100)

  // 1. Top Category Insight
  insights.push(`**${topRow.dimension}** was the most significant category, accounting for **${topPercent}%** (${topRow.value} records) of the total volume.`)

  // 2. Comparison Insights (Only for Config Errors)
  if (topRow.secondaryValue !== undefined) {
    const prevTotal = primary.rows.reduce((sum, r) => sum + (r.secondaryValue || 0), 0)
    
    if (prevTotal > 0) {
      const change = total - prevTotal
      const pctChange = Math.abs(Math.round((change / prevTotal) * 100))
      
      if (change > 0) {
        insights.push(`Overall reported errors **increased by ${pctChange}%** (from ${prevTotal} to ${total}) compared to the previous week.`)
      } else if (change < 0) {
        insights.push(`Overall reported errors **decreased by ${pctChange}%** (from ${prevTotal} to ${total}) compared to the previous week.`)
      } else {
        insights.push(`Overall reported errors remained **flat** at ${total} records compared to the previous week.`)
      }
    }

    let biggestIncrease = { name: '', diff: 0 }
    let biggestDecrease = { name: '', diff: 0 }

    for (const row of primary.rows) {
      const diff = row.value - (row.secondaryValue || 0)
      if (diff > biggestIncrease.diff) biggestIncrease = { name: row.dimension, diff }
      if (diff < biggestDecrease.diff) biggestDecrease = { name: row.dimension, diff }
    }

    if (biggestIncrease.diff > 0) {
      insights.push(`The largest increase occurred in **${biggestIncrease.name}**, rising by **${biggestIncrease.diff}** records.`)
    }
    if (biggestDecrease.diff < 0) {
      insights.push(`The largest improvement occurred in **${biggestDecrease.name}**, dropping by **${Math.abs(biggestDecrease.diff)}** records.`)
    }
  } else {
    // For VV or IC, just show the second biggest category
    if (primary.rows.length > 1) {
      const secondRow = primary.rows[1]
      if (!secondRow) return insights
      const secondPercent = Math.round((secondRow.value / total) * 100)
      insights.push(`The second largest contributor was **${secondRow.dimension}**, making up **${secondPercent}%** (${secondRow.value} records).`)
    }
  }

  return insights
}

export async function listRegionsForDataset(datasetId: string): Promise<string[]> {
  if (!datasetId) return []
  const rows = await db.prepare(`
      SELECT DISTINCT sr.region AS region FROM processed_records pr
      INNER JOIN site_regions sr ON sr.site_name = pr.region
      WHERE pr.dataset_id = ? AND sr.region IS NOT NULL AND sr.region != '' AND LOWER(sr.region) != 'unassigned'
      ORDER BY sr.region ASC
    `).all(datasetId) as Array<{ region: string }>
  return rows.map((r) => r.region)
}