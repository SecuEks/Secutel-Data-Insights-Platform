import { db } from '../../db/client.js'
import type {
  DashboardFilters,
  DashboardKpis,
  DashboardPoint,
  DashboardResponse,
} from './dashboard.types.js'

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
}

function toNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item))
}

// ---------------------------------------------------------------------------
// "Current file" subquery — one source_file_id per (dataset_id, filename).
//
// Every upload creates a NEW data_files row. When the same workbook is
// re-uploaded, the previous version remains in the table and its records
// remain in processed_records. To keep the dashboard honest we filter to
// the most recent upload per (dataset, filename).
//
// The dashboard can bypass this by passing `includeHistory: true` if we
// ever need a "every record ever ingested" view — see DashboardFilters.
// ---------------------------------------------------------------------------

const CURRENT_FILES_SUBQUERY = `
  source_file_id IN (
    SELECT id FROM (
      SELECT id,
             ROW_NUMBER() OVER (
               PARTITION BY dataset_id, filename
               ORDER BY uploaded_at DESC
             ) AS rn
      FROM data_files
      WHERE status = 'PROCESSED'
    )
    WHERE rn = 1
  )
`

function buildWhereClause(filters: DashboardFilters) {
  const conditions: string[] = []
  const params: Record<string, unknown> = {}

  // --- dataset scope ---
  const datasetIds = toStringArray(filters.datasetIds)
  if (datasetIds.length > 0) {
    conditions.push(
      `dataset_id IN (${datasetIds
        .map((_, index) => `@ds${index}`)
        .join(', ')})`,
    )
    datasetIds.forEach((id, index) => {
      params[`ds${index}`] = id
    })
  }

  // --- dedup: only current file per (dataset, filename) ---
  if (!filters.includeHistory) {
    conditions.push(CURRENT_FILES_SUBQUERY.trim())
  }

  // --- date filters ---
  const years = toNumberArray(filters.years)
  const months = toNumberArray(filters.months)
  const teams = toStringArray(filters.teams)
  const departments = toStringArray(filters.departments)
  const regions = toStringArray(filters.regions)
  const statuses = toStringArray(filters.statuses)
  const agents = toStringArray(filters.agents)

  if (years.length > 0) {
    conditions.push(
      `CAST(strftime('%Y', record_date) AS INTEGER) IN (${years
        .map((_, index) => `@year${index}`)
        .join(', ')})`,
    )
    years.forEach((year, index) => {
      params[`year${index}`] = year
    })
  }

  if (months.length > 0) {
    conditions.push(
      `CAST(strftime('%m', record_date) AS INTEGER) IN (${months
        .map((_, index) => `@month${index}`)
        .join(', ')})`,
    )
    months.forEach((month, index) => {
      params[`month${index}`] = month
    })
  }

  const stringFilters = [
    ['team', teams, 'team'],
    ['department', departments, 'department'],
    ['region', regions, 'region'],
    ['status', statuses, 'status'],
    ['agent', agents, 'agent'],
  ] as const

  for (const [field, values, prefix] of stringFilters) {
    if (values.length === 0) continue
    conditions.push(
      `${field} IN (${values
        .map((_, index) => `@${prefix}${index}`)
        .join(', ')})`,
    )
    values.forEach((value, index) => {
      params[`${prefix}${index}`] = value
    })
  }

  return {
    where:
      conditions.length > 0
        ? `WHERE ${conditions.join(' AND ')}`
        : '',
    params,
  }
}

function getDistinctValues(
  field: 'team' | 'department' | 'region' | 'status' | 'agent',
  where: string,
  params: Record<string, unknown>,
) {
  const rows = db
    .prepare(
      `
        SELECT DISTINCT ${field} AS value
        FROM processed_records
        ${where ? `${where} AND` : 'WHERE'} ${field} IS NOT NULL
          AND TRIM(${field}) <> ''
        ORDER BY ${field}
      `,
    )
    .all(params) as Array<{ value: string }>

  return rows.map((row) => row.value)
}

export function getDashboardData(
  filters: DashboardFilters = {},
): DashboardResponse {
  const { where, params } = buildWhereClause(filters)

  const kpis = db
    .prepare(
      `
        SELECT
          COUNT(*) AS total_records,
          COALESCE(SUM(value), 0) AS total_value,
          COALESCE(SUM(quantity), 0) AS total_quantity,
          COUNT(DISTINCT agent) AS distinct_agents,
          COUNT(DISTINCT team) AS distinct_teams,
          COUNT(DISTINCT category) AS distinct_categories,
          COUNT(DISTINCT region) AS distinct_regions,
          COUNT(DISTINCT status) AS distinct_statuses
        FROM processed_records
        ${where}
      `,
    )
    .get(params) as {
      total_records: number
      total_value: number
      total_quantity: number
      distinct_agents: number
      distinct_teams: number
      distinct_categories: number
      distinct_regions: number
      distinct_statuses: number
    }

  const trend = db
    .prepare(
      `
        SELECT
          record_date AS date,
          COUNT(*) AS records,
          COALESCE(SUM(value), 0) AS value,
          COALESCE(SUM(quantity), 0) AS quantity
        FROM processed_records
        ${where}
        GROUP BY record_date
        ORDER BY record_date
      `,
    )
    .all(params) as Array<{
      date: string | null
      records: number
      value: number
      quantity: number
    }>

  const statusBreakdown = db
    .prepare(
      `
        SELECT COALESCE(status, 'Unknown') AS name, COUNT(*) AS value
        FROM processed_records
        ${where}
        GROUP BY status
        ORDER BY value DESC
      `,
    )
    .all(params) as DashboardPoint[]

  const teamBreakdown = db
    .prepare(
      `
        SELECT COALESCE(team, 'Unknown') AS name, COUNT(*) AS value
        FROM processed_records
        ${where}
        GROUP BY team
        ORDER BY value DESC
      `,
    )
    .all(params) as DashboardPoint[]

  const regionBreakdown = db
    .prepare(
      `
        SELECT COALESCE(region, 'Unknown') AS name, COUNT(*) AS value
        FROM processed_records
        ${where}
        GROUP BY region
        ORDER BY value DESC
      `,
    )
    .all(params) as DashboardPoint[]

  const categoryBreakdown = db
    .prepare(
      `
        SELECT COALESCE(category, 'Unknown') AS name, COUNT(*) AS value
        FROM processed_records
        ${where}
        GROUP BY category
        ORDER BY value DESC
      `,
    )
    .all(params) as DashboardPoint[]

  const years = db
    .prepare(
      `
        SELECT DISTINCT
          CAST(strftime('%Y', record_date) AS INTEGER) AS value
        FROM processed_records
        ${where}
        ${where ? 'AND' : 'WHERE'} record_date IS NOT NULL
        ORDER BY value DESC
      `,
    )
    .all(params) as Array<{ value: number }>

  const months = db
    .prepare(
      `
        SELECT DISTINCT
          CAST(strftime('%m', record_date) AS INTEGER) AS value
        FROM processed_records
        ${where}
        ${where ? 'AND' : 'WHERE'} record_date IS NOT NULL
        ORDER BY value
      `,
    )
    .all(params) as Array<{ value: number }>

  const kpisOut: DashboardKpis = {
    total_records: Number(kpis.total_records),
    total_value: Number(kpis.total_value),
    total_quantity: Number(kpis.total_quantity),
    distinct_agents: Number(kpis.distinct_agents),
    distinct_teams: Number(kpis.distinct_teams),
    distinct_categories: Number(kpis.distinct_categories),
    distinct_regions: Number(kpis.distinct_regions),
    distinct_statuses: Number(kpis.distinct_statuses),
  }

  return {
    filters: {
      years: years.map((row) => String(row.value)),
      months: months.map((row) => String(row.value)),
      teams: getDistinctValues('team', where, params),
      departments: getDistinctValues('department', where, params),
      regions: getDistinctValues('region', where, params),
      statuses: getDistinctValues('status', where, params),
      agents: getDistinctValues('agent', where, params),
    },
    kpis: kpisOut,
    trend,
    statusBreakdown,
    teamBreakdown,
    regionBreakdown,
    categoryBreakdown,
    datasetIds: toStringArray(filters.datasetIds),
  }
}