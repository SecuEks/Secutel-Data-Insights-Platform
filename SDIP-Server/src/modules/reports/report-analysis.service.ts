import { randomUUID } from 'node:crypto'

import type {
  NormalizationRuleSet,
  ReportAnalysis,
} from './report-profile.service.js'

export type ReportAnalysisRow = {
  dimension: string
  value: number
}

export type NormalizationStats = {
  applied: boolean
  field: string | null
  collapsed: number
  unmatched: string[]
  unmatchedDistinctCount: number
}

export type ReportAnalysisResult = {
  analysisId: string
  analysisName: string
  dimension: string
  measure: string
  aggregation: 'COUNT' | 'SUM'
  total: number
  rows: ReportAnalysisRow[]
  visualisations: Array<'BAR' | 'COLUMN' | 'PIE' | 'TABLE'>
  normalization: NormalizationStats
}

type GenericRecord = Record<string, unknown>

// ---------------------------------------------------------------------------
// Field lookup — case/underscore/space-insensitive
// ---------------------------------------------------------------------------

function normaliseFieldName(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, '')
}

function getFieldValue(
  record: GenericRecord,
  fieldName: string,
): unknown {
  const requestedField = normaliseFieldName(fieldName)
  const matchingKey = Object.keys(record).find(
    (key) => normaliseFieldName(key) === requestedField,
  )
  if (!matchingKey) return undefined
  return record[matchingKey]
}

function rawDimensionValue(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text === '' ? null : text
}

// ---------------------------------------------------------------------------
// Exclusion rules
//
// Used by Inactive Cameras: skip every record whose Device_Name matches
// /CCTV/i before tallying. Analysis-level so VV and other profiles are
// unaffected.
// ---------------------------------------------------------------------------

function isExcluded(
  record: GenericRecord,
  analysis: ReportAnalysis,
): boolean {
  if (!analysis.excludeIf || analysis.excludeIf.length === 0) {
    return false
  }

  for (const rule of analysis.excludeIf) {
    const value = getFieldValue(record, rule.field)

    if (value === null || value === undefined) continue

    const text = String(value).trim()
    if (!text) continue

    rule.match.lastIndex = 0
    if (rule.match.test(text)) return true
  }

  return false
}

// ---------------------------------------------------------------------------
// Normalization
//
// 1. If the ruleset declares stripPrefix, remove it from the raw value first.
// 2. Run the ruleset against the stripped value.
// 3. On a miss, fall back to RAW (original value) or DISCARD (drop record).
//
// The `matched` flag drives `collapsed` counting: a value that reaches a
// rule producing a DIFFERENT canonical string counts as collapsed.
// ---------------------------------------------------------------------------

function applyNormalization(
  rawValue: string,
  rules: NormalizationRuleSet,
): { canonical: string | null; matched: boolean } {
  let working = rawValue

  if (rules.stripPrefix) {
    rules.stripPrefix.lastIndex = 0
    working = working.replace(rules.stripPrefix, '').trim()
  }

  for (const rule of rules.rules) {
    rule.match.lastIndex = 0
    if (rule.match.test(working)) {
      return { canonical: rule.canonical, matched: true }
    }
  }

  if (rules.fallback === 'DISCARD') {
    return { canonical: null, matched: false }
  }

  // Preserve the ORIGINAL raw value so nothing is lost.
  return { canonical: rawValue, matched: false }
}

function numericValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

// ---------------------------------------------------------------------------
// Counting
// ---------------------------------------------------------------------------

type CountResult = {
  counts: Map<string, number>
  collapsed: number
  unmatchedSet: Set<string>
}

function countByDimension(
  records: GenericRecord[],
  analysis: ReportAnalysis,
  normalization: NormalizationRuleSet | null,
): CountResult {
  const counts = new Map<string, number>()
  const unmatchedSet = new Set<string>()
  let collapsed = 0

  const normalizeThisField = Boolean(
    normalization &&
      normaliseFieldName(normalization.field) ===
        normaliseFieldName(analysis.dimension),
  )

  for (const record of records) {
    // -----------------------------------------------------------------
    // Exclusion rules — drop the record before tallying.
    //
    // For Inactive Cameras, any row whose Device_Name matches /CCTV/i
    // is skipped, matching Step 4 of the manual process. Non-CCTV
    // devices (ATMs, safes, doors, treasuries) pass through.
    // -----------------------------------------------------------------
    if (isExcluded(record, analysis)) {
      continue
    }

    const rawValue = rawDimensionValue(
      getFieldValue(record, analysis.dimension),
    )

    if (!rawValue) continue

    let category = rawValue

    if (normalizeThisField && normalization) {
      const result = applyNormalization(rawValue, normalization)

      if (result.canonical === null) continue // DISCARD fallback

      if (result.matched && result.canonical !== rawValue) {
        collapsed += 1
      }

      if (!result.matched) {
        unmatchedSet.add(rawValue)
      }

      category = result.canonical
    }

    const current = counts.get(category) ?? 0

    if (analysis.aggregation === 'COUNT') {
      counts.set(category, current + 1)
      continue
    }

    const measureValue = numericValue(
      getFieldValue(record, analysis.measure),
    )
    counts.set(category, current + measureValue)
  }

  return { counts, collapsed, unmatchedSet }
}

// ---------------------------------------------------------------------------
// Filter + sort
// ---------------------------------------------------------------------------

function applyFilter(
  rows: ReportAnalysisRow[],
  analysis: ReportAnalysis,
): ReportAnalysisRow[] {
  const filter = analysis.defaultFilter
  if (!filter) return rows

  if (filter.operator === 'GREATER_THAN') {
    return rows.filter((row) => row.value > filter.value)
  }

  if (filter.operator === 'TOP_N') {
    return rows.sort((a, b) => b.value - a.value).slice(0, filter.value)
  }

  return rows
}

function sortRows(rows: ReportAnalysisRow[]): ReportAnalysisRow[] {
  return [...rows].sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value
    return a.dimension.localeCompare(b.dimension)
  })
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function executeReportAnalysis(
  records: unknown[],
  analysis: ReportAnalysis,
  normalization: NormalizationRuleSet | null = null,
): ReportAnalysisResult {
  const safeRecords = records.filter(
    (record): record is GenericRecord =>
      typeof record === 'object' &&
      record !== null &&
      !Array.isArray(record),
  )

  const { counts, collapsed, unmatchedSet } = countByDimension(
    safeRecords,
    analysis,
    normalization,
  )

  const rows: ReportAnalysisRow[] = Array.from(counts.entries()).map(
    ([dimension, value]) => ({ dimension, value }),
  )

  const filteredRows = applyFilter(rows, analysis)
  const sortedRows = sortRows(filteredRows)

  const total = sortedRows.reduce((sum, row) => sum + row.value, 0)

  const unmatched = Array.from(unmatchedSet).sort()

  const normalizationApplied = Boolean(
    normalization &&
      normaliseFieldName(normalization.field) ===
        normaliseFieldName(analysis.dimension),
  )

  return {
    analysisId: randomUUID(),
    analysisName: analysis.name,
    dimension: analysis.dimension,
    measure: analysis.measure,
    aggregation: analysis.aggregation,
    total,
    rows: sortedRows,
    visualisations: analysis.visualisations,
    normalization: {
      applied: normalizationApplied,
      field: normalization?.field ?? null,
      collapsed,
      unmatched,
      unmatchedDistinctCount: unmatched.length,
    },
  }
}