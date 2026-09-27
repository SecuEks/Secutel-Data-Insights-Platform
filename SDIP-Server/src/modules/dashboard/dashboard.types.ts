export interface DashboardFilters {
  datasetIds?: string[]
  includeHistory?: boolean
  years?: number[]
  months?: number[]
  teams?: string[]
  departments?: string[]
  regions?: string[]
  statuses?: string[]
  agents?: string[]
}

export interface DashboardKpis {
  total_records: number
  distinct_categories: number
  distinct_regions: number
  distinct_statuses: number
  distinct_agents: number
  distinct_teams: number
  total_value: number
  total_quantity: number
}

// Generic { name, value } shape used by breakdown charts.
export interface DashboardPoint {
  name: string
  value: number
}

// Trend rows carry more fields so the frontend can chart both records
// and the (optional) value/quantity sums over time.
export interface TrendPoint {
  date: string | null
  records: number
  value: number
  quantity: number
}

export interface DashboardResponse {
  filters: {
    years: string[]
    months: string[]
    teams: string[]
    departments: string[]
    regions: string[]
    statuses: string[]
    agents: string[]
  }
  kpis: DashboardKpis
  trend: TrendPoint[]
  statusBreakdown: DashboardPoint[]
  teamBreakdown: DashboardPoint[]
  regionBreakdown: DashboardPoint[]
  categoryBreakdown: DashboardPoint[]
  datasetIds: string[]
}