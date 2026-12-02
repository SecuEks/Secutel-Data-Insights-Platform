// export type ReportType = 'VV_MAINTENANCE' | 'INACTIVE_CAMERAS' | 'CONFIGURATION_ERRORS'

// export type ReportFilter = { operator: 'GREATER_THAN'; value: number } | { operator: 'TOP_N'; value: number }
// export type NormalizationRule = { canonical: string; match: RegExp; description?: string }
// export type NormalizationRuleSet = { field: string; stripPrefix?: RegExp; rules: NormalizationRule[]; fallback: 'RAW' | 'DISCARD'; autoSuggestThreshold?: number }
// export type ExcludeRule = { field: string; match: RegExp }

// export type ReportAnalysis = {
//   id: string
//   name: string
//   dimension: string
//   measure: string
//   secondaryMeasure?: string
//   aggregation: 'COUNT' | 'SUM'
//   excludeIf?: ExcludeRule[]
//   defaultFilter?: ReportFilter
//   outputSheet: string
//   outputFields: string[]
//   visualisations: Array<'BAR' | 'COLUMN' | 'PIE' | 'TABLE'>
// }

// export type ReportProfile = {
//   type: ReportType
//   name: string
//   source: { sheetName: string }
//   processed: { sheetName: string; fields: string[] }
//   analyses: ReportAnalysis[]
//   normalization?: Record<string, NormalizationRuleSet>
// }

// export const VV_ERROR_TYPE_NORMALIZATION: NormalizationRuleSet = {
//   field: 'Error Type', fallback: 'RAW', autoSuggestThreshold: 5, stripPrefix: /^\(VV_\d+\)\s*/i,
//   rules: [
//     { canonical: 'Streaming', match: /^Streaming$/i }, { canonical: 'InactiveCamera', match: /^InactiveCamera$/i },
//     { canonical: 'Front Panel Comms Error', match: /^Front Panel Comms Error$/i }, { canonical: 'CameraError', match: /^CameraError$/i },
//     { canonical: 'VV_MainsFailure', match: /^VV_MainsFailure$/i }, { canonical: 'Battery Output: Warning', match: /^Battery Output:\s*Warning$/i },
//     { canonical: 'ConfigurationError', match: /^ConfigurationError$/i }, { canonical: 'Fluid Level: Low Fluid', match: /^Fluid Level:\s*Low Fluid$/i },
//     { canonical: 'ICCID', match: /^ICCID\b/i }, { canonical: 'VV_GSMJamming', match: /^VV_GSMJamming$/i }, { canonical: 'VV_Tamper', match: /^VV_Tamper$/i },
//     { canonical: 'ATM Protector Mains Failure', match: /^ATM Protector Mains\b/i }, { canonical: 'ATMProtector Partition not configured', match: /^ATMProtector Partition not configured\b/i },
//     { canonical: 'ATMProtector configuration incomplete', match: /^ATMProtector configuration incomplete\b/i }, { canonical: 'Invalid ATMProtector device combination', match: /^Invalid ATMProtector\b/i },
//     { canonical: 'ATMS Open Failure', match: /^ATMS Open Failure\b/i }, { canonical: 'CellTower location error', match: /^CellTower location error\b/i },
//     { canonical: 'CellTower tower', match: /^CellTower tower\b/i }, { canonical: 'Smoke Cloak Critical', match: /^Smoke Cloak Critical\b/i },
//     { canonical: 'Smoke Cloak Non Critical', match: /^Smoke Cloak Non Critical\b/i }, { canonical: 'SIM Configuration Error', match: /^SIM:\s*Primary and Secondary SIM\b/i },
//     { canonical: 'NoKeySiteRules: Invalid businesshours parameters', match: /^NoKeySiteRules:\s*Invalid businesshours parameters\b/i },
//     { canonical: 'NoKeySiteRules: Invalid number of snapshots', match: /^NoKeySiteRules:\s*Invalid number of snapshots\b/i },
//     { canonical: 'NoKeySiteRules Error reading camera', match: /^NoKeySiteRules Error reading camera\b/i },
//     { canonical: 'Not configured ibutton', match: /^Not configured ibutton\b/i }, { canonical: 'Not loaded ibutton', match: /^Not loaded ibutton\b/i },
//     { canonical: 'ICCID Change', match: /^Network\s+.*ICCID change\b/i }, { canonical: 'Network  Error', match: /^Network\b.*\bError\b/i },
//   ],
// }

// const VV_MAINTENANCE_PROFILE: ReportProfile = {
//   type: 'VV_MAINTENANCE', name: 'VV Maintenance', source: { sheetName: 'Maintenance' }, processed: { sheetName: 'RAW data', fields: ['Error Type', 'ICCID'] },
//   analyses: [{ id: 'ERROR_TYPES', name: 'Error Types', dimension: 'Error Type', measure: 'Error Type', aggregation: 'COUNT', defaultFilter: { operator: 'GREATER_THAN', value: 5 }, outputSheet: 'report', outputFields: ['Row Labels', 'Count of Error Type'], visualisations: ['BAR', 'COLUMN', 'PIE', 'TABLE'] }],
//   normalization: { 'Error Type': VV_ERROR_TYPE_NORMALIZATION },
// }

// const INACTIVE_CAMERAS_PROFILE: ReportProfile = {
//   type: 'INACTIVE_CAMERAS', name: 'Inactive Cameras', source: { sheetName: 'Inactive Report' }, processed: { sheetName: 'Raw Data', fields: ['Owner_Name', 'Site_Name', 'Unit_Name'] },
//   analyses: [
//     { id: 'OWNER_TOTALS', name: 'Total Inactive Cameras by Owner', dimension: 'Owner_Name', measure: 'Owner_Name', aggregation: 'COUNT', excludeIf: [{ field: 'Device_Name', match: /CCTV/i }], outputSheet: 'Final Report Of Owners', outputFields: ['Row Labels', 'Count of Owner_Name'], visualisations: ['BAR', 'COLUMN', 'PIE', 'TABLE'] },
//     { id: 'TOP_SITES', name: 'Top Sites with Most Camera Inactivity', dimension: 'Site_Name', measure: 'Site_Name', aggregation: 'COUNT', excludeIf: [{ field: 'Device_Name', match: /CCTV/i }], defaultFilter: { operator: 'TOP_N', value: 15 }, outputSheet: 'Top 10 sites', outputFields: ['Site_Name', 'count'], visualisations: ['BAR', 'COLUMN', 'TABLE'] },
//   ],
// }

// const CONFIGURATION_ERRORS_PROFILE: ReportProfile = {
//   type: 'CONFIGURATION_ERRORS',
//   name: 'Configuration Errors',
//   source: { sheetName: 'All Live Devices Summary' },
//   processed: { sheetName: 'Data', fields: ['Report', 'Number of Records'] },
//   analyses: [
//     {
//       id: 'CONFIG_ERRORS_BY_REPORT',
//       name: 'Errors by Report Category',
//       dimension: 'Report', 
//       measure: 'Number of Records',
//       aggregation: 'SUM',
//       outputSheet: 'Config Errors',
//       outputFields: ['Category', 'Number of Records'],
//       visualisations: ['BAR', 'PIE', 'TABLE'],
//     },
//   ],
//   normalization: {},
// }

// const REPORT_PROFILES: Record<ReportType, ReportProfile> = {
//   VV_MAINTENANCE: VV_MAINTENANCE_PROFILE,
//   INACTIVE_CAMERAS: INACTIVE_CAMERAS_PROFILE,
//   CONFIGURATION_ERRORS: CONFIGURATION_ERRORS_PROFILE,
// }

// export function getReportProfile(type: ReportType): ReportProfile {
//   const profile = REPORT_PROFILES[type]
//   if (!profile) throw new Error(`Unknown report type: ${type}`)
//   return profile
// }

// export function listReportProfiles(): ReportProfile[] {
//   return Object.values(REPORT_PROFILES)
// }

import { getAppSettings } from '../settings/settings.service.js';

export type ReportType = 'VV_MAINTENANCE' | 'INACTIVE_CAMERAS' | 'CONFIGURATION_ERRORS'
export type ReportFilter = { operator: 'GREATER_THAN'; value: number } | { operator: 'TOP_N'; value: number }
export type NormalizationRule = { canonical: string; match: RegExp; description?: string }
export type NormalizationRuleSet = { field: string; stripPrefix?: RegExp; rules: NormalizationRule[]; fallback: 'RAW' | 'DISCARD'; autoSuggestThreshold?: number }
export type ExcludeRule = { field: string; match: RegExp }

export type ReportAnalysis = {
  id: string; name: string; dimension: string; measure: string; secondaryMeasure?: string;
  aggregation: 'COUNT' | 'SUM'; excludeIf?: ExcludeRule[]; defaultFilter?: ReportFilter;
  outputSheet: string; outputFields: string[]; visualisations: Array<'BAR' | 'COLUMN' | 'PIE' | 'TABLE'>
}

export type ReportProfile = {
  type: ReportType; name: string; source: { sheetName: string }; processed: { sheetName: string; fields: string[] };
  analyses: ReportAnalysis[]; normalization?: Record<string, NormalizationRuleSet>
}

// Fallback defaults (used if DB is empty)
export const VV_ERROR_TYPE_NORMALIZATION: NormalizationRuleSet = {
  field: 'Error Type', fallback: 'RAW', autoSuggestThreshold: 5, stripPrefix: /^\(VV_\d+\)\s*/i,
  rules: [
    { canonical: 'Streaming', match: /^Streaming$/i }, { canonical: 'InactiveCamera', match: /^InactiveCamera$/i },
    { canonical: 'Front Panel Comms Error', match: /^Front Panel Comms Error$/i }, { canonical: 'CameraError', match: /^CameraError$/i },
    { canonical: 'VV_MainsFailure', match: /^VV_MainsFailure$/i }, { canonical: 'Battery Output: Warning', match: /^Battery Output:\s*Warning$/i },
    { canonical: 'ConfigurationError', match: /^ConfigurationError$/i }, { canonical: 'Fluid Level: Low Fluid', match: /^Fluid Level:\s*Low Fluid$/i },
    { canonical: 'ICCID', match: /^ICCID\b/i }, { canonical: 'VV_GSMJamming', match: /^VV_GSMJamming$/i }, { canonical: 'VV_Tamper', match: /^VV_Tamper$/i },
    { canonical: 'ATM Protector Mains Failure', match: /^ATM Protector Mains\b/i }, { canonical: 'ATMProtector Partition not configured', match: /^ATMProtector Partition not configured\b/i },
    { canonical: 'ATMProtector configuration incomplete', match: /^ATMProtector configuration incomplete\b/i }, { canonical: 'Invalid ATMProtector device combination', match: /^Invalid ATMProtector\b/i },
    { canonical: 'ATMS Open Failure', match: /^ATMS Open Failure\b/i }, { canonical: 'CellTower location error', match: /^CellTower location error\b/i },
    { canonical: 'CellTower tower', match: /^CellTower tower\b/i }, { canonical: 'Smoke Cloak Critical', match: /^Smoke Cloak Critical\b/i },
    { canonical: 'Smoke Cloak Non Critical', match: /^Smoke Cloak Non Critical\b/i }, { canonical: 'SIM Configuration Error', match: /^SIM:\s*Primary and Secondary SIM\b/i },
    { canonical: 'NoKeySiteRules: Invalid businesshours parameters', match: /^NoKeySiteRules:\s*Invalid businesshours parameters\b/i },
    { canonical: 'NoKeySiteRules: Invalid number of snapshots', match: /^NoKeySiteRules:\s*Invalid number of snapshots\b/i },
    { canonical: 'NoKeySiteRules Error reading camera', match: /^NoKeySiteRules Error reading camera\b/i },
    { canonical: 'Not configured ibutton', match: /^Not configured ibutton\b/i }, { canonical: 'Not loaded ibutton', match: /^Not loaded ibutton\b/i },
    { canonical: 'ICCID Change', match: /^Network\s+.*ICCID change\b/i }, { canonical: 'Network  Error', match: /^Network\b.*\bError\b/i },
  ],
}

const BASE_PROFILES: Record<ReportType, ReportProfile> = {
  VV_MAINTENANCE: {
    type: 'VV_MAINTENANCE', name: 'VV Maintenance', source: { sheetName: 'Maintenance' }, processed: { sheetName: 'RAW data', fields: ['Error Type', 'ICCID'] },
    analyses: [{ id: 'ERROR_TYPES', name: 'Error Types', dimension: 'Error Type', measure: 'Error Type', aggregation: 'COUNT', outputSheet: 'report', outputFields: ['Row Labels', 'Count of Error Type'], visualisations: ['BAR', 'COLUMN', 'PIE', 'TABLE'] }],
    normalization: { 'Error Type': VV_ERROR_TYPE_NORMALIZATION },
  },
  INACTIVE_CAMERAS: {
    type: 'INACTIVE_CAMERAS', name: 'Inactive Cameras', source: { sheetName: 'Inactive Report' }, processed: { sheetName: 'Raw Data', fields: ['Owner_Name', 'Site_Name', 'Unit_Name'] },
    analyses: [
      { id: 'OWNER_TOTALS', name: 'Total Inactive Cameras by Owner', dimension: 'Owner_Name', measure: 'Owner_Name', aggregation: 'COUNT', outputSheet: 'Final Report Of Owners', outputFields: ['Row Labels', 'Count of Owner_Name'], visualisations: ['BAR', 'COLUMN', 'PIE', 'TABLE'] },
      { id: 'TOP_SITES', name: 'Top Sites with Most Camera Inactivity', dimension: 'Site_Name', measure: 'Site_Name', aggregation: 'COUNT', outputSheet: 'Top 10 sites', outputFields: ['Site_Name', 'count'], visualisations: ['BAR', 'COLUMN', 'TABLE'] },
    ],
  },
  CONFIGURATION_ERRORS: {
    type: 'CONFIGURATION_ERRORS', name: 'Configuration Errors', source: { sheetName: 'All Live Devices Summary' }, processed: { sheetName: 'Data', fields: ['Report', 'Number of Records'] },
    analyses: [{ id: 'CONFIG_ERRORS_BY_REPORT', name: 'Errors by Report Category', dimension: 'Report', measure: 'Number of Records', aggregation: 'SUM', outputSheet: 'Config Errors', outputFields: ['Category', 'Number of Records'], visualisations: ['BAR', 'PIE', 'TABLE'] }],
    normalization: {},
  },
}

export async function getReportProfile(type: ReportType): Promise<ReportProfile> {
  const baseProfile = Object.prototype.hasOwnProperty.call(BASE_PROFILES, type)
    ? BASE_PROFILES[type as keyof typeof BASE_PROFILES]
    : undefined
  if (!baseProfile) throw new Error(`Unknown report type: ${type}`)

  const profile: ReportProfile = {
    ...baseProfile,
    analyses: baseProfile.analyses.map((analysis) => ({
      ...analysis,
      outputFields: [...analysis.outputFields],
      visualisations: [...analysis.visualisations],
      ...(analysis.excludeIf ? { excludeIf: analysis.excludeIf.map((rule) => ({ ...rule })) } : {}),
    })),
  }

  const settings = await getAppSettings()
  const vvAnalysis = profile.analyses.find((analysis) => analysis.id === 'ERROR_TYPES')
  const inactiveSiteAnalysis = profile.analyses.find((analysis) => analysis.id === 'TOP_SITES')
  const inactiveOwnerAnalysis = profile.analyses.find((analysis) => analysis.id === 'OWNER_TOTALS')

  if (type === 'VV_MAINTENANCE' && vvAnalysis && settings.thresholds.VV_MAINTENANCE !== undefined) {
    vvAnalysis.defaultFilter = { operator: 'GREATER_THAN', value: settings.thresholds.VV_MAINTENANCE }
  }
  if (type === 'INACTIVE_CAMERAS' && inactiveSiteAnalysis && settings.thresholds.INACTIVE_CAMERAS !== undefined) {
    inactiveSiteAnalysis.defaultFilter = { operator: 'TOP_N', value: settings.thresholds.INACTIVE_CAMERAS }
  }

  if (type === 'INACTIVE_CAMERAS' && settings.excludeRules.INACTIVE_CAMERAS) {
    const dbRules = settings.excludeRules.INACTIVE_CAMERAS.map((r: any) => ({
      field: r.field,
      match: new RegExp(r.match, 'i')
    }))
    if (inactiveOwnerAnalysis) inactiveOwnerAnalysis.excludeIf = dbRules
    if (inactiveSiteAnalysis) inactiveSiteAnalysis.excludeIf = dbRules
  }

  return profile
}

export async function listReportProfiles(): Promise<ReportProfile[]> {
  return Promise.all(
    (Object.keys(BASE_PROFILES) as Array<keyof typeof BASE_PROFILES>).map(getReportProfile),
  )
}