import { db } from '../../db/client.js'
import {
  buildReport,
  InvalidReportFamilyMeasureError,
} from '../reports/report.service.js'
import type { CleaningMode, ReportFilters } from '../reports/report.types.js'
import { getAppSettings, type ReportFamily } from '../settings/settings.service.js'
import type {
  DashboardFilters,
  DashboardTrendPeriod,
  ReportTrendDirection,
  ReportTrendSeries,
} from './dashboard.types.js'

export interface InactivePrioritySite {
  site: string
  inactiveCount: number
  oldestAgeHours: number
  oldestSince: string
}

const REPORTS: Array<{
  type: string
  title: string
  measure: string
}> = [
  { type: 'VV_MAINTENANCE', title: 'VV Maintenance', measure: 'Maintenance records' },
  { type: 'INACTIVE_CAMERAS', title: 'Inactive Cameras', measure: 'Inactive cameras' },
  { type: 'CONFIGURATION_ERRORS', title: 'Configuration Errors', measure: 'Reported errors' },
]

type StoredReport = {
  file_id: string
  report_type: string | null
  report_family_config: string | null
  dataset_id: string
  secondary_file_id: string | null
  filters: string | null
  cleaning_mode: CleaningMode | null
  created_at: string
  filename: string
  dataset_name: string
  uploaded_at: string
}

function parseStoredFilters(raw: string | null): ReportFilters | undefined {
  if (!raw) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return undefined
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined

  const regions = (parsed as { regions?: unknown }).regions
  return Array.isArray(regions) && regions.every((region) => typeof region === 'string')
    ? { regions }
    : undefined
}

function applyDashboardRegions(
  savedFilters: ReportFilters | undefined,
  dashboardRegions: string[] | undefined,
): ReportFilters | undefined {
  if (!dashboardRegions?.length) return savedFilters
  const regions = savedFilters?.regions?.length
    ? savedFilters.regions.filter((region) => dashboardRegions.includes(region))
    : dashboardRegions
  return { regions }
}

function bucketIndex(dateValue: string, period: DashboardTrendPeriod): number | null {
  const date = new Date(dateValue)
  if (!Number.isFinite(date.getTime())) return null

  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  if (period === 'yearly') return year
  if (period === 'quarterly') return year * 4 + Math.floor(month / 3)
  return year * 12 + month
}

function periodStart(index: number, period: DashboardTrendPeriod): Date {
  if (period === 'yearly') return new Date(Date.UTC(index, 0, 1))
  if (period === 'quarterly') {
    const year = Math.floor(index / 4)
    return new Date(Date.UTC(year, (index % 4) * 3, 1))
  }
  return new Date(Date.UTC(Math.floor(index / 12), index % 12, 1))
}

function periodLabel(date: Date, period: DashboardTrendPeriod): string {
  if (period === 'yearly') return String(date.getUTCFullYear())
  if (period === 'quarterly') {
    return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`
  }
  return date.toLocaleDateString('en-ZA', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  })
}

function getChange(
  current: number | null,
  previous: number | null,
): { change: number | null; changePercent: number | null; direction: ReportTrendDirection } {
  if (current === null || previous === null) {
    return { change: null, changePercent: null, direction: 'NO_COMPARISON' }
  }

  const change = current - previous
  const changePercent =
    previous === 0 ? (current === 0 ? 0 : null) : (change / previous) * 100
  const direction = change > 0 ? 'UP' : change < 0 ? 'DOWN' : 'FLAT'
  return { change, changePercent, direction }
}

async function loadReportSources(filters: DashboardFilters): Promise<StoredReport[]> {
  const datasetIds = (filters.datasetIds ?? []).filter(
    (id): id is string => typeof id === 'string' && id.trim().length > 0,
  )
  const params: Record<string, string> = {}
  const conditions = [`df.status = 'PROCESSED'`]
  if (datasetIds.length > 0) {
    conditions.push(`df.dataset_id IN (${datasetIds.map((_, index) => `@dataset${index}`).join(', ')})`)
    datasetIds.forEach((id, index) => {
      params[`dataset${index}`] = id
    })
  }

  return await db.prepare(`
    WITH latest_report AS (
      SELECT
        r.file_id, r.report_type, r.report_family_config, r.secondary_file_id, r.filters,
        r.cleaning_mode, r.created_at,
        ROW_NUMBER() OVER (PARTITION BY r.file_id ORDER BY r.created_at DESC) AS rn
      FROM reports r
      WHERE r.report_type IN ('VV_MAINTENANCE', 'INACTIVE_CAMERAS', 'CONFIGURATION_ERRORS')
         OR r.report_family_config IS NOT NULL
    )
    SELECT
      df.id AS file_id, df.dataset_id, df.filename, df.uploaded_at,
      d.name AS dataset_name, lr.report_type, lr.report_family_config, lr.secondary_file_id,
      lr.filters, lr.cleaning_mode, COALESCE(lr.created_at, '') AS created_at
    FROM data_files df
    INNER JOIN datasets d ON d.id = df.dataset_id
    LEFT JOIN latest_report lr ON lr.file_id = df.id AND lr.rn = 1
    WHERE ${conditions.join(' AND ')}
    ORDER BY df.uploaded_at DESC
  `).all(params) as StoredReport[]
}

function inferReportType(report: StoredReport): string | null {
  if (report.report_type) return report.report_type
  const source = `${report.dataset_name} ${report.filename}`.toLowerCase()
  if (/vv[\s_-]*maintenance/.test(source)) return 'VV_MAINTENANCE'
  if (/inactive[\s_-]*cameras?/.test(source)) return 'INACTIVE_CAMERAS'
  if (/config(?:uration)?[\s_-]*errors?/.test(source)) return 'CONFIGURATION_ERRORS'
  return null
}

export async function getReportTrends(
  filters: DashboardFilters = {},
  period: DashboardTrendPeriod = 'monthly',
): Promise<ReportTrendSeries[]> {
  const selectedPeriod: DashboardTrendPeriod =
    period === 'quarterly' || period === 'yearly' ? period : 'monthly'
  const settings = await getAppSettings()
  const configuredFamilies = new Map(settings.reportFamilies.map((family) => [family.id, family]))
  const metadata = new Map(REPORTS.map(({ type, title, measure }) => [type, { title, measure }]))
  for (const family of settings.reportFamilies.filter((item) => item.enabled)) {
    metadata.set(family.id, {
      title: family.name,
      measure: family.aggregation === 'SUM' ? `Sum of ${family.measure}` : 'Records',
    })
  }

  const candidates = new Map<string, Map<number, Map<string, StoredReport>>>()
  const latestBucketByReport = new Map<string, number>()
  const warningsByReport = new Map<string, Set<string>>()

  for (const source of await loadReportSources(filters)) {
    const familySnapshot = source.report_family_config
      ? JSON.parse(source.report_family_config) as ReportFamily
      : undefined
    const types = new Set<string>()
    const inferredType = inferReportType(source)
    if (inferredType) types.add(inferredType)
    for (const family of settings.reportFamilies) {
      if (family.enabled && family.datasetId === source.dataset_id) types.add(family.id)
    }
    if (familySnapshot?.id) types.add(familySnapshot.id)

    const index = bucketIndex(source.uploaded_at, selectedPeriod)
    if (index === null) continue

    for (const type of types) {
      const family = familySnapshot?.id === type
        ? familySnapshot
        : configuredFamilies.get(type)
      if (family) {
        metadata.set(type, {
          title: family.name,
          measure: family.aggregation === 'SUM' ? `Sum of ${family.measure}` : 'Records',
        })
      }
      const report = type === source.report_type || !family
        ? source
        : { ...source, report_type: type, report_family_config: JSON.stringify(family) }
      const reportBuckets = candidates.get(type) ?? new Map()
      const datasetFiles = reportBuckets.get(index) ?? new Map()
      const existing = datasetFiles.get(report.dataset_id)
      if (!existing || report.uploaded_at > existing.uploaded_at) {
        datasetFiles.set(report.dataset_id, report)
      }
      reportBuckets.set(index, datasetFiles)
      candidates.set(type, reportBuckets)

      const latestBucket = latestBucketByReport.get(type)
      if (latestBucket === undefined || index > latestBucket) {
        latestBucketByReport.set(type, index)
      }
    }
  }

  const valuesByReport = new Map<string, Map<number, Map<string, number>>>()
  for (const [type, buckets] of candidates) {
    const latestBucket = latestBucketByReport.get(type)
    if (latestBucket === undefined) continue

    for (const [index, datasetFiles] of buckets) {
      if (index < latestBucket - 11) continue
      for (const report of datasetFiles.values()) {
        const familySnapshot = report.report_family_config
          ? JSON.parse(report.report_family_config) as ReportFamily
          : undefined
        let value: number
        try {
          const result = await buildReport(
            type,
            report.dataset_id,
            report.file_id,
            report.cleaning_mode ?? 'CLEAN',
            applyDashboardRegions(parseStoredFilters(report.filters), filters.regions),
            undefined,
            undefined,
            report.secondary_file_id ?? undefined,
            familySnapshot,
          )
          value = Number(result.analyses[0]?.total ?? 0)
        } catch (error) {
          if (!(error instanceof InvalidReportFamilyMeasureError)) throw error
          const warnings = warningsByReport.get(type) ?? new Set<string>()
          warnings.add(error.message)
          warningsByReport.set(type, warnings)
          console.warn(`[dashboard] ${error.message}`)
          continue
        }
        const values = valuesByReport.get(type) ?? new Map()
        const datasetValues = values.get(index) ?? new Map()
        datasetValues.set(report.dataset_id, value)
        values.set(index, datasetValues)
        valuesByReport.set(type, values)
      }
    }
  }

  return [...metadata.entries()].map(([type, { title, measure }]) => {
    const buckets = valuesByReport.get(type)
    const latestBucket = latestBucketByReport.get(type)
    const warnings = [...(warningsByReport.get(type) ?? [])]
    if (!buckets || latestBucket === undefined) {
      return {
        reportType: type,
        title,
        measure,
        ...(warnings.length > 0 ? { warnings } : {}),
        points: [],
        latestValue: null,
        latestPeriod: null,
        previousValue: null,
        change: null,
        changePercent: null,
        direction: 'NO_COMPARISON',
      }
    }

    const points = Array.from({ length: 12 }, (_, offset) => {
      const index = latestBucket - 11 + offset
      const date = periodStart(index, selectedPeriod)
      const currentBucket = buckets.get(index)
      const previousBucket = buckets.get(index - 1)
      const value = currentBucket
        ? [...currentBucket.values()].reduce((sum, item) => sum + item, 0)
        : null
      const previous = previousBucket
        ? [...previousBucket.values()].reduce((sum, item) => sum + item, 0)
        : null
      return {
        period: date.toISOString().slice(0, 10),
        label: periodLabel(date, selectedPeriod),
        value,
        ...getChange(value, previous),
      }
    })
    const latestPoint = points[points.length - 1]
    const previousPoint = points[points.length - 2]

    return {
      reportType: type,
      title,
      measure,
      ...(warnings.length > 0 ? { warnings } : {}),
      points,
      latestValue: latestPoint?.value ?? null,
      latestPeriod: latestPoint?.value === null ? null : latestPoint?.label ?? null,
      previousValue: previousPoint?.value ?? null,
      ...getChange(latestPoint?.value ?? null, previousPoint?.value ?? null),
    }
  })
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, '')
}

function getField(row: Record<string, unknown>, candidates: string[]): string | null {
  const keys = new Set(candidates.map(normalizeKey))
  const key = Object.keys(row).find((candidate) => keys.has(normalizeKey(candidate)))
  const value = key ? row[key] : undefined
  return value === null || value === undefined || String(value).trim() === ''
    ? null
    : String(value).trim()
}

function parseSourceDate(value: string | null): Date | null {
  if (!value) return null
  const slashDate = value.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i,
  )
  if (slashDate) {
    const [, dayText, monthText, yearText, hourText = '0', minuteText = '0', secondText = '0', meridiem] = slashDate
    if (!dayText || !monthText || !yearText) return null
    const yearValue = Number(yearText)
    const year = yearText.length === 2 ? 2000 + yearValue : yearValue
    let hour = Number(hourText)
    if (meridiem?.toUpperCase() === 'PM' && hour < 12) hour += 12
    if (meridiem?.toUpperCase() === 'AM' && hour === 12) hour = 0
    const date = new Date(year, Number(monthText) - 1, Number(dayText), hour, Number(minuteText), Number(secondText))
    return Number.isNaN(date.getTime()) ? null : date
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

async function selectedSites(filters: DashboardFilters): Promise<Set<string> | null> {
  const sites = (filters.sites ?? []).filter((site) => site.trim().length > 0)
  if (sites.length > 0) return new Set(sites)

  const regions = (filters.regions ?? []).filter((region) => region.trim().length > 0)
  if (regions.length === 0) return null
  const placeholders = regions.map(() => '?').join(', ')
  const rows = await db.prepare(`
    SELECT site_name FROM site_regions WHERE region IN (${placeholders})
  `).all(...regions) as Array<{ site_name: string }>
  return new Set(rows.map((row) => row.site_name))
}

export async function getInactivePrioritySites(
  filters: DashboardFilters = {},
  now = new Date(),
): Promise<InactivePrioritySite[]> {
  const latestFiles = new Map<string, StoredReport>()
  for (const file of await loadReportSources(filters)) {
    if (inferReportType(file) !== 'INACTIVE_CAMERAS') continue
    const current = latestFiles.get(file.dataset_id)
    if (!current || file.uploaded_at > current.uploaded_at) {
      latestFiles.set(file.dataset_id, file)
    }
  }

  const sites = await selectedSites(filters)
  const owners = new Set(
    (filters.owners ?? []).filter((owner) => owner.trim().length > 0),
  )
  const ageThreshold = now.getTime() - 24 * 60 * 60 * 1000
  const grouped = new Map<string, { count: number; oldest: Date }>()

  for (const file of latestFiles.values()) {
    const records = await db.prepare(`
      SELECT raw_data, record_date FROM processed_records
      WHERE dataset_id = ? AND source_file_id = ?
    `).all(file.dataset_id, file.file_id) as Array<{
      raw_data: string
      record_date: string | null
    }>

    for (const record of records) {
      let parsed: unknown
      try {
        parsed = JSON.parse(record.raw_data)
      } catch {
        console.warn(`[dashboard] Ignoring invalid processed row in file ${file.file_id}`)
        continue
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
      const raw = parsed as Record<string, unknown>
      if (getField(raw, ['time resolved', 'resolved at']) !== null) continue

      const site = getField(raw, ['site name', 'site', 'site_name', 'location'])
      if (!site || (sites && !sites.has(site))) continue
      const owner = getField(raw, ['owner name', 'owner', 'owner_name'])
      if (owners.size > 0 && (!owner || !owners.has(owner))) continue
      const createdAt = parseSourceDate(
        getField(raw, ['time created', 'time opened', 'created at', 'timestamp']) ??
          record.record_date,
      )
      if (!createdAt || createdAt.getTime() > ageThreshold) continue

      const existing = grouped.get(site)
      if (existing) {
        existing.count += 1
        if (createdAt < existing.oldest) existing.oldest = createdAt
      } else {
        grouped.set(site, { count: 1, oldest: createdAt })
      }
    }
  }

  return [...grouped.entries()]
    .map(([site, values]) => ({
      site,
      inactiveCount: values.count,
      oldestAgeHours: Math.floor((now.getTime() - values.oldest.getTime()) / 3_600_000),
      oldestSince: values.oldest.toISOString(),
    }))
    .sort((a, b) => b.oldestAgeHours - a.oldestAgeHours || b.inactiveCount - a.inactiveCount)
    .slice(0, 10)
}
