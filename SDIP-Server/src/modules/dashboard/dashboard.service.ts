import { db } from '../../db/client.js'
import { ALL_REGIONS, REGIONS } from './site-regions.config.js'
import { normalizeErrorCategory } from './category-normalizer.js'
import { listReportProfiles } from '../reports/report-profile.service.js'
import { getReportTrends } from './report-trends.service.js'
import type {
  DashboardFilters,
  DashboardTrendPeriod,
  DynamicBreakdown,
  DashboardKpis,
  DashboardPoint,
  DashboardResponse,
  TrendPoint,
} from './dashboard.types.js'

const SITE_JOIN = `
  LEFT JOIN site_regions sr ON sr.site_name = pr.region
`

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

function buildWhereClause(filters: DashboardFilters) {
  const conditions: string[] = []
  const params: Record<string, unknown> = {}

  const datasetIds = toStringArray(filters.datasetIds)
  if (datasetIds.length > 0) {
    conditions.push(
      `pr.dataset_id IN (${datasetIds.map((_, i) => `@ds${i}`).join(', ')})`,
    )
    datasetIds.forEach((id, i) => {
      params[`ds${i}`] = id
    })
  }

  if (!filters.includeHistory) {
    conditions.push(`
      pr.source_file_id IN (
        SELECT id FROM (
          SELECT id, ROW_NUMBER() OVER (
            PARTITION BY dataset_id, filename
            ORDER BY uploaded_at DESC
          ) AS rn
          FROM data_files WHERE status = 'PROCESSED'
        ) WHERE rn = 1
      )
    `)
  }

  const regions = toStringArray(filters.regions)
  if (regions.length > 0) {
    conditions.push(
      `COALESCE(sr.region, '${REGIONS.UNASSIGNED}') IN (${regions
        .map((_, i) => `@reg${i}`)
        .join(', ')})`,
    )
    regions.forEach((r, i) => {
      params[`reg${i}`] = r
    })
  }

  const sites = toStringArray(filters.sites)
  if (sites.length > 0) {
    conditions.push(
      `pr.region IN (${sites.map((_, i) => `@site${i}`).join(', ')})`,
    )
    sites.forEach((s, i) => {
      params[`site${i}`] = s
    })
  }

  const owners = toStringArray(filters.owners)
  if (owners.length > 0) {
    conditions.push(
      `pr.owner IN (${owners.map((_, i) => `@own${i}`).join(', ')})`,
    )
    owners.forEach((o, i) => {
      params[`own${i}`] = o
    })
  }

  const years = toNumberArray(filters.years)
  const months = toNumberArray(filters.months)
  const statuses = toStringArray(filters.statuses)

  if (years.length > 0) {
    conditions.push(
      `CAST(substring(pr.record_date from '^[0-9]{4}') AS INTEGER) IN (${years
        .map((_, i) => `@year${i}`)
        .join(', ')})`,
    )
    years.forEach((y, i) => {
      params[`year${i}`] = y
    })
  }

  if (months.length > 0) {
    conditions.push(
      `CAST(substring(pr.record_date from '^[0-9]{4}-([0-9]{2})') AS INTEGER) IN (${months
        .map((_, i) => `@month${i}`)
        .join(', ')})`,
    )
    months.forEach((m, i) => {
      params[`month${i}`] = m
    })
  }

  if (statuses.length > 0) {
    conditions.push(
      `pr.status IN (${statuses.map((_, i) => `@status${i}`).join(', ')})`,
    )
    statuses.forEach((s, i) => {
      params[`status${i}`] = s
    })
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  }
}

export async function getDashboardData(
  filters: DashboardFilters = {},
): Promise<DashboardResponse> {
  const { where, params } = buildWhereClause(filters)

  // -------------------------------------------------------------------------
  // KPIs
  // -------------------------------------------------------------------------
  const kpis = await db
    .prepare(`
      SELECT
        COUNT(*) AS total_records,
        SUM(CASE WHEN pr.status LIKE 'In Error%' THEN 1 ELSE 0 END) AS in_error_count,
        COUNT(DISTINCT pr.region) AS distinct_sites,
        COUNT(DISTINCT pr.owner) AS distinct_owners,
        COUNT(DISTINCT pr.status) AS distinct_statuses,
        COUNT(DISTINCT pr.category) AS distinct_categories,
        SUM(CASE WHEN sr.region IS NULL THEN 1 ELSE 0 END) AS unmapped_records
      FROM processed_records pr
      ${SITE_JOIN}
      ${where}
    `)
    .get(params) as {
      total_records: number
      in_error_count: number
      distinct_sites: number
      distinct_owners: number
      distinct_statuses: number
      distinct_categories: number
      unmapped_records: number
    }

  // -------------------------------------------------------------------------
  // Trend
  // -------------------------------------------------------------------------
  const trend = await db
    .prepare(`
      SELECT pr.record_date AS date, COUNT(*) AS records,
             COALESCE(SUM(pr.value), 0) AS value,
             COALESCE(SUM(pr.quantity), 0) AS quantity
      FROM processed_records pr ${SITE_JOIN} ${where}
      GROUP BY pr.record_date ORDER BY pr.record_date
    `)
    .all<TrendPoint>(params)

  // -------------------------------------------------------------------------
  // Dynamic Top 10 Breakdowns based on Report Profiles
  // -------------------------------------------------------------------------
  const dynamicBreakdowns: DynamicBreakdown[] = []
  const profiles = await listReportProfiles()

  for (const profile of profiles) {
    for (const analysis of profile.analyses) {
      // Map the report dimension to the actual DB column
      let dbCol = analysis.dimension
      if (dbCol === 'Error Type' || dbCol === 'Report') dbCol = 'category'
      else if (dbCol === 'Owner_Name') dbCol = 'owner'
      else if (dbCol === 'Site_Name') dbCol = 'region'

      const rows = await db.prepare(`
        SELECT COALESCE(pr.${dbCol}, 'Unknown') AS name, COUNT(*) AS value
        FROM processed_records pr
        ${SITE_JOIN}
        ${where}
        ${where ? 'AND' : 'WHERE'} pr.${dbCol} IS NOT NULL AND TRIM(pr.${dbCol}) <> ''
        GROUP BY pr.${dbCol}
        ORDER BY value DESC LIMIT 10
      `).all<DashboardPoint>(params)

      if (rows.length > 0) {
        dynamicBreakdowns.push({
          id: analysis.id,
          title: `Top 10 ${analysis.name}`,
          dimension: analysis.dimension,
          data: rows
        })
      }
    }
  }

  // -------------------------------------------------------------------------
  // Standard Breakdowns (Status, Region, Owner, Site)
  // -------------------------------------------------------------------------
  let statusBreakdown = await db
    .prepare(`
      SELECT COALESCE(pr.status, 'Unknown') AS name, COUNT(*) AS value
      FROM processed_records pr ${SITE_JOIN} ${where}
      GROUP BY pr.status ORDER BY value DESC LIMIT 10
    `)
    .all<DashboardPoint>(params)

  if (statusBreakdown.length === 1 && statusBreakdown[0]?.name === 'Unknown') {
    statusBreakdown = []
  }

  const rawRegionRows = await db
    .prepare(`
      SELECT COALESCE(sr.region, 'Unassigned') AS name, COUNT(*) AS value
      FROM processed_records pr ${SITE_JOIN} ${where}
      GROUP BY COALESCE(sr.region, 'Unassigned')
      ORDER BY value DESC LIMIT 10
    `)
    .all<DashboardPoint>(params)

  const hasMappedRegions = rawRegionRows.some((r) => r.name !== 'Unassigned')
  let regionBreakdown = hasMappedRegions
    ? rawRegionRows.filter((r) => r.name !== 'Unassigned')
    : rawRegionRows

  if (regionBreakdown.length === 1 && regionBreakdown[0]?.name === 'Unassigned') {
    regionBreakdown = []
  }

  // Filter options
  const years = await db
    .prepare(`
      SELECT DISTINCT CAST(substring(pr.record_date from '^[0-9]{4}') AS INTEGER) AS value
      FROM processed_records pr ${SITE_JOIN}
      WHERE pr.record_date IS NOT NULL ORDER BY value DESC
    `)
    .all() as Array<{ value: number }>

  const siteOptions = await db
    .prepare(`
      SELECT DISTINCT pr.region AS site, COALESCE(sr.region, 'Unassigned') AS region
      FROM processed_records pr ${SITE_JOIN}
      WHERE pr.region IS NOT NULL AND TRIM(pr.region) <> ''
      ORDER BY pr.region ASC
    `)
    .all() as Array<{ site: string; region: string }>

  const ownerOptions = await db
    .prepare(`
      SELECT DISTINCT pr.owner AS value FROM processed_records pr ${SITE_JOIN}
      WHERE pr.owner IS NOT NULL AND TRIM(pr.owner) <> ''
      ORDER BY pr.owner ASC
    `)
    .all() as Array<{ value: string }>

  const statuses = await db
    .prepare(`
      SELECT DISTINCT pr.status AS value FROM processed_records pr ${SITE_JOIN}
      WHERE pr.status IS NOT NULL AND TRIM(pr.status) <> ''
      ORDER BY pr.status ASC
    `)
    .all() as Array<{ value: string }>

  const getBreakdownByDimension = (dimension: string): DashboardPoint[] =>
    dynamicBreakdowns.find((breakdown) => breakdown.dimension === dimension)?.data ?? []

  const kpisOut: DashboardKpis = {
    total_records: Number(kpis.total_records),
    in_error_count: Number(kpis.in_error_count ?? 0),
    distinct_categories: Number(kpis.distinct_categories ?? 0),
    distinct_sites: Number(kpis.distinct_sites),
    distinct_owners: Number(kpis.distinct_owners),
    distinct_statuses: Number(kpis.distinct_statuses),
    unmapped_records: Number(kpis.unmapped_records ?? 0),
  }

  return {
    filters: {
      years: years.map((r) => String(r.value)),
      months: ['1','2','3','4','5','6','7','8','9','10','11','12'],
      regions: [...ALL_REGIONS],
      sites: siteOptions.map((r) => r.site),
      siteRegionMap: Object.fromEntries(
        siteOptions.map((r) => [r.site, r.region]),
      ),
      owners: ownerOptions.map((r) => r.value),
      statuses: statuses.map((r) => r.value),
    },
    kpis: kpisOut,
    trend,
    statusBreakdown,
    regionBreakdown,
    ownerBreakdown: getBreakdownByDimension('Owner_Name'),
    siteBreakdown: getBreakdownByDimension('Site_Name'),
    categoryBreakdown:
      getBreakdownByDimension('Error Type').length > 0
        ? getBreakdownByDimension('Error Type')
        : getBreakdownByDimension('Report'),
    dynamicBreakdowns,
    reportTrends: await getReportTrends(
      filters,
      (filters.trendPeriod as DashboardTrendPeriod | undefined) ?? 'monthly',
    ),
    datasetIds: toStringArray(filters.datasetIds),
  }
}