import type { ReportAnalysis, NormalizationRuleSet } from './report-profile.service.js'
import type { ReportAnalysisResponse, ReportAnalysisRowResponse } from './report.types.js'

function applyNormalization(val: string, ruleset: NormalizationRuleSet): string {
  let cleanVal = val
  if (ruleset.stripPrefix) cleanVal = cleanVal.replace(ruleset.stripPrefix, '')
  for (const rule of ruleset.rules) {
    if (rule.match.test(cleanVal)) return rule.canonical
  }
  return ruleset.fallback === 'DISCARD' ? '' : val
}

export function executeReportAnalysis(
  records: Record<string, unknown>[],
  analysis: ReportAnalysis,
  ruleset: NormalizationRuleSet | null
): ReportAnalysisResponse {
  const tally = new Map<string, { value: number; secondaryValue: number }>()

  for (const row of records) {
    if (analysis.excludeIf?.some(({ field, match }) => {
      const value = row[field]
      return value !== null && value !== undefined && match.test(String(value))
    })) continue

    const rawDim = row[analysis.dimension]
    if (rawDim === null || rawDim === undefined || String(rawDim).trim() === '') continue

    let dim = String(rawDim).trim()
    if (ruleset) dim = applyNormalization(dim, ruleset)
    if (!dim) continue // if discarded

    let val = 1
    if (analysis.aggregation === 'SUM') {
      val = Number(row[analysis.measure]) || 0
    }

    let secVal = 0
    if (analysis.secondaryMeasure) {
      secVal = Number(row[analysis.secondaryMeasure]) || 0
    }

    const existing = tally.get(dim) || { value: 0, secondaryValue: 0 }
    tally.set(dim, {
      value: existing.value + val,
      secondaryValue: existing.secondaryValue + secVal,
    })
  }

    let rows: ReportAnalysisRowResponse[] = Array.from(tally.entries()).map(([dimension, counts]) => {
    const row: ReportAnalysisRowResponse = {
      dimension,
      value: counts.value,
    }
    // Only include secondaryValue when we're actually comparing two files
    if (analysis.secondaryMeasure) {
      row.secondaryValue = counts.secondaryValue
    }
    return row
  })

  rows.sort((a, b) => b.value - a.value)

  const defaultFilter = analysis.defaultFilter
  if (defaultFilter) {
    if (defaultFilter.operator === 'TOP_N') {
      rows = rows.slice(0, defaultFilter.value)
    } else if (defaultFilter.operator === 'GREATER_THAN') {
      rows = rows.filter((r) => r.value > defaultFilter.value)
    }
  }

  const total = rows.reduce((sum, r) => sum + r.value, 0)

  return {
    analysisId: analysis.id,
    analysisName: analysis.name,
    dimension: analysis.dimension,
    measure: analysis.measure,
    aggregation: analysis.aggregation,
    total,
    rows,
    visualisations: analysis.visualisations,
  }
}