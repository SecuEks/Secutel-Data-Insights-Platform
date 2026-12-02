import type { BusinessRule, ReportFamilyRule } from '../settings/settings.service.js'

export type BusinessRuleRecord = {
  datasetId: string
  fileId: string | null
  record: Record<string, unknown>
}

export function matchesRule(
  value: unknown,
  rule: Pick<BusinessRule, 'operator' | 'value'>,
): boolean {
  const text = value === null || value === undefined ? '' : String(value).trim()
  const expected = rule.value.trim()

  switch (rule.operator) {
    case 'equals':
      return text.toLowerCase() === expected.toLowerCase()
    case 'not_equals':
      return text.toLowerCase() !== expected.toLowerCase()
    case 'contains':
      return text.toLowerCase().includes(expected.toLowerCase())
    case 'not_contains':
      return !text.toLowerCase().includes(expected.toLowerCase())
    case 'greater_than': {
      if (!text) return false
      const actualNumber = Number(text)
      const expectedNumber = Number(expected)
      return Number.isFinite(actualNumber) && Number.isFinite(expectedNumber) && actualNumber > expectedNumber
    }
    case 'less_than': {
      if (!text) return false
      const actualNumber = Number(text)
      const expectedNumber = Number(expected)
      return Number.isFinite(actualNumber) && Number.isFinite(expectedNumber) && actualNumber < expectedNumber
    }
    case 'is_empty':
      return text === ''
    case 'is_not_empty':
      return text !== ''
  }
}

export function applyReportFamilyRules(
  records: Record<string, unknown>[],
  rules: ReportFamilyRule[],
): Record<string, unknown>[] {
  return records.filter((record) => rules.every((rule) => {
    if (!Object.prototype.hasOwnProperty.call(record, rule.field)) {
      return rule.action === 'exclude'
    }
    const matches = matchesRule(record[rule.field], rule)
    return rule.action === 'include' ? matches : !matches
  }))
}

export function applyBusinessRules(
  rows: BusinessRuleRecord[],
  rules: BusinessRule[],
): BusinessRuleRecord[] {
  const activeRules = rules.filter((rule) => rule.enabled)
  if (activeRules.length === 0) return rows

  return rows.filter(({ datasetId, fileId, record }) => !activeRules.some((rule) => {
    if (rule.datasetId ? rule.datasetId !== datasetId : rule.fileId !== fileId) return false
    if (rule.sheetName && rule.sheetName !== record.sourceSheet) return false
    if (!Object.prototype.hasOwnProperty.call(record, rule.field)) return false
    return matchesRule(record[rule.field], rule)
  }))
}
