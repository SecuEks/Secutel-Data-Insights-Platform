import { VV_ERROR_TYPE_NORMALIZATION } from '../reports/report-profile.service.js'

/**
 * Collapse a raw error-message string into its canonical category.
 * Mirrors the logic used during report generation so the dashboard
 * and the reports agree on category names.
 */
export function normalizeErrorCategory(
  raw: string | null | undefined,
): string {
  if (!raw || !String(raw).trim()) return 'Uncategorized'

  const original = String(raw).trim()

  let working = original
  if (VV_ERROR_TYPE_NORMALIZATION.stripPrefix) {
    working = working
      .replace(VV_ERROR_TYPE_NORMALIZATION.stripPrefix, '')
      .trim()
  }

  for (const rule of VV_ERROR_TYPE_NORMALIZATION.rules) {
    rule.match.lastIndex = 0
    if (rule.match.test(working)) return rule.canonical
  }

  return original
}