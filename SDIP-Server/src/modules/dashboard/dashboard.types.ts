export interface DashboardFilters {
  datasetIds?: string[]
  includeHistory?: boolean
  trendPeriod?: DashboardTrendPeriod
  regions?: string[]
  sites?: string[]
  owners?: string[]
  years?: number[]
  months?: number[]
  statuses?: string[]
}

export type DashboardTrendPeriod = 'monthly' | 'quarterly' | 'yearly'
export type ReportTrendDirection = 'UP' | 'DOWN' | 'FLAT' | 'NO_COMPARISON'

export interface DashboardKpis {
  total_records: number
  in_error_count: number
  distinct_categories: number
  distinct_sites: number
  distinct_owners: number
  distinct_statuses: number
  unmapped_records: number
}

export interface DashboardPoint {
  name: string
  value: number
}

export interface TrendPoint {
  date: string | null
  records: number
  value: number
  quantity: number
}

export interface ReportTrendPoint {
  period: string
  label: string
  value: number | null
  change: number | null
  changePercent: number | null
  direction: ReportTrendDirection
}

export interface ReportTrendSeries {
  reportType: 'VV_MAINTENANCE' | 'INACTIVE_CAMERAS' | 'CONFIGURATION_ERRORS'
  title: string
  measure: string
  points: ReportTrendPoint[]
  latestValue: number | null
  latestPeriod: string | null
  previousValue: number | null
  change: number | null
  changePercent: number | null
  direction: ReportTrendDirection
}

export interface DynamicBreakdown {
  id: string
  title: string
  dimension: string
  data: DashboardPoint[]
}

export interface DashboardResponse {
  filters: {
    years: string[]
    months: string[]
    regions: string[]
    sites: string[]
    siteRegionMap: Record<string, string>
    owners: string[]
    statuses: string[]
  }
  kpis: DashboardKpis
  trend: TrendPoint[]
  statusBreakdown: DashboardPoint[]
  dynamicBreakdowns: DynamicBreakdown[]
  regionBreakdown: DashboardPoint[]
  ownerBreakdown: DashboardPoint[]
  siteBreakdown: DashboardPoint[]
  categoryBreakdown: DashboardPoint[]
  reportTrends: ReportTrendSeries[]
  datasetIds: string[]
}