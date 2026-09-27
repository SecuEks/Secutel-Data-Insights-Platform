export type ReportType =
  | 'VV_MAINTENANCE'
  | 'INACTIVE_CAMERAS'

export type ReportFilter =
  | { operator: 'GREATER_THAN'; value: number }
  | { operator: 'TOP_N'; value: number }

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

export type NormalizationRule = {
  canonical: string
  match: RegExp
  description?: string
}

export type NormalizationRuleSet = {
  field: string
  // Optional regex stripped from the raw value BEFORE any rule matching.
  // Used to drop device-reference prefixes like "(VV_00112) ".
  stripPrefix?: RegExp
  rules: NormalizationRule[]
  fallback: 'RAW' | 'DISCARD'
  autoSuggestThreshold?: number
}

// ---------------------------------------------------------------------------
// Exclusion
//
// Used by Inactive Cameras to drop CCTV devices before tallying. A record
// is skipped when the named field's value matches any of the regexes.
// ---------------------------------------------------------------------------

export type ExcludeRule = {
  field: string
  match: RegExp
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

export type ReportAnalysis = {
  id: string
  name: string

  dimension: string
  measure: string

  aggregation: 'COUNT' | 'SUM'

  // Skip any record where the named field matches one of these regexes.
  excludeIf?: ExcludeRule[]

  defaultFilter?: ReportFilter

  outputSheet: string
  outputFields: string[]

  visualisations: Array<'BAR' | 'COLUMN' | 'PIE' | 'TABLE'>
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export type ReportProfile = {
  type: ReportType
  name: string

  source: { sheetName: string }

  processed: { sheetName: string; fields: string[] }

  analyses: ReportAnalysis[]

  normalization?: Record<string, NormalizationRuleSet>
}

// ---------------------------------------------------------------------------
// VV MAINTENANCE
//
// Rules run in order; first match wins. Two families of raw values exist:
//
//   1. Bare:     "Not configured ibutton 135473…"
//   2. Prefixed: "(VV_00276) Invalid ATMProtector device combination …"
//
// The `stripPrefix` regex removes the "(VV_XXXXX) " prefix before rules run,
// so a single `^Invalid ATMProtector` rule covers both.
// ---------------------------------------------------------------------------

const VV_ERROR_TYPE_NORMALIZATION: NormalizationRuleSet = {
  field: 'Error Type',
  fallback: 'RAW',
  autoSuggestThreshold: 5,

  stripPrefix: /^\(VV_\d+\)\s*/i,

  rules: [
    // ---- exact single-token categories ----
    { canonical: 'Streaming', match: /^Streaming$/i },
    { canonical: 'InactiveCamera', match: /^InactiveCamera$/i },
    { canonical: 'Front Panel Comms Error', match: /^Front Panel Comms Error$/i },
    { canonical: 'CameraError', match: /^CameraError$/i },
    { canonical: 'VV_MainsFailure', match: /^VV_MainsFailure$/i },
    { canonical: 'Battery Output: Warning', match: /^Battery Output:\s*Warning$/i },
    { canonical: 'ConfigurationError', match: /^ConfigurationError$/i },
    { canonical: 'Fluid Level: Low Fluid', match: /^Fluid Level:\s*Low Fluid$/i },
    { canonical: 'ICCID', match: /^ICCID\b/i },
    { canonical: 'VV_GSMJamming', match: /^VV_GSMJamming$/i },
    { canonical: 'VV_Tamper', match: /^VV_Tamper$/i },

    // ---- ATM Protector family ----
    {
      canonical: 'ATM Protector Mains Failure',
      match: /^ATM Protector Mains\b/i,
    },
    {
      canonical: 'ATMProtector Partition not configured',
      match: /^ATMProtector Partition not configured\b/i,
    },
    {
      canonical: 'ATMProtector configuration incomplete',
      match: /^ATMProtector configuration incomplete\b/i,
    },
    {
      canonical: 'Invalid ATMProtector device combination',
      match: /^Invalid ATMProtector\b/i,
    },

    // ---- ATMS ----
    {
      canonical: 'ATMS Open Failure',
      match: /^ATMS Open Failure\b/i,
    },

    // ---- CellTower family ----
    {
      canonical: 'CellTower location error',
      match: /^CellTower location error\b/i,
      description: 'Collapses ", Distance X.X km" suffix.',
    },
    {
      canonical: 'CellTower tower',
      match: /^CellTower tower\b/i,
      description: 'Collapses site names and "Invalid site coordinates".',
    },

    // ---- Smoke Cloak family ----
    {
      canonical: 'Smoke Cloak Critical',
      match: /^Smoke Cloak Critical\b/i,
    },
    {
      canonical: 'Smoke Cloak Non Critical',
      match: /^Smoke Cloak Non Critical\b/i,
    },

    // ---- SIM ----
    {
      canonical: 'SIM Configuration Error',
      match: /^SIM:\s*Primary and Secondary SIM\b/i,
    },

    // ---- NoKeySiteRules family: specific before generic ----
    {
      canonical: 'NoKeySiteRules: Invalid businesshours parameters',
      match: /^NoKeySiteRules:\s*Invalid businesshours parameters\b/i,
    },
    {
      canonical: 'NoKeySiteRules: Invalid number of snapshots',
      match: /^NoKeySiteRules:\s*Invalid number of snapshots\b/i,
    },
    {
      canonical: 'NoKeySiteRules Error reading camera',
      match: /^NoKeySiteRules Error reading camera\b/i,
    },

    // ---- iButton family ----
    {
      canonical: 'Not configured ibutton',
      match: /^Not configured ibutton\b/i,
    },
    {
      canonical: 'Not loaded ibutton',
      match: /^Not loaded ibutton\b/i,
    },

    // ---- Network family: ICCID change before the generic Error rule ----
    {
      canonical: 'ICCID Change',
      match: /^Network\s+.*ICCID change\b/i,
      description: 'SIM/ICCID change notification from the network.',
    },
    {
      canonical: 'Network  Error',
      match: /^Network\b.*\bError\b/i,
      description: 'Collapses operator names and reason codes.',
    },
  ],
}

const VV_MAINTENANCE_PROFILE: ReportProfile = {
  type: 'VV_MAINTENANCE',
  name: 'VV Maintenance',
  source: { sheetName: 'Maintenance' },
  processed: {
    sheetName: 'RAW data',
    fields: ['Error Type', 'ICCID'],
  },
  analyses: [
    {
      id: 'ERROR_TYPES',
      name: 'Error Types',
      dimension: 'Error Type',
      measure: 'Error Type',
      aggregation: 'COUNT',
      defaultFilter: { operator: 'GREATER_THAN', value: 5 },
      outputSheet: 'report',
      outputFields: ['Row Labels', 'Count of Error Type'],
      visualisations: ['BAR', 'COLUMN', 'PIE', 'TABLE'],
    },
  ],
  normalization: {
    'Error Type': VV_ERROR_TYPE_NORMALIZATION,
  },
}

// ---------------------------------------------------------------------------
// INACTIVE CAMERAS
//
// Matches the manual process:
//   Step 4: exclude CCTV devices
//   Step 5–6: count inactive cameras per owner (dedupe handled by GROUP BY)
//   Step 7: owner pivot
//   Step 8: top sites by count
//
// One row in the raw Inactive Report sheet = one inactive camera. Grouping
// by owner/site with COUNT produces the same numbers the manual COUNTIF +
// Remove Duplicates flow yields. No normalization rules needed — owner and
// site names are already canonical in this workbook.
// ---------------------------------------------------------------------------

const INACTIVE_CAMERAS_PROFILE: ReportProfile = {
  type: 'INACTIVE_CAMERAS',

  name: 'Inactive Cameras',

  source: {
    sheetName: 'Inactive Report',
  },

  processed: {
    sheetName: 'Raw Data',
    fields: ['Owner_Name', 'Site_Name', 'Unit_Name'],
  },

  analyses: [
    {
      id: 'OWNER_TOTALS',

      name: 'Total Inactive Cameras by Owner',

      dimension: 'Owner_Name',
      measure: 'Owner_Name',

      aggregation: 'COUNT',

      // Step 4 of the manual process: exclude every device whose
      // name contains "CCTV". Non-CCTV devices (ATMs, safes, doors,
      // treasuries, etc.) remain and are counted normally.
      excludeIf: [{ field: 'Device_Name', match: /CCTV/i }],

      // No defaultFilter — the operational pivot shows every owner,
      // including those with a single inactive camera.
      outputSheet: 'Final Report Of Owners',

      outputFields: ['Row Labels', 'Count of Owner_Name'],

      visualisations: ['BAR', 'COLUMN', 'PIE', 'TABLE'],
    },

    {
      id: 'TOP_SITES',

      name: 'Top Sites with Most Camera Inactivity',

      dimension: 'Site_Name',
      measure: 'Site_Name',

      aggregation: 'COUNT',

      excludeIf: [{ field: 'Device_Name', match: /CCTV/i }],

      // Secutel's sample shows 15 sites despite the sheet being
      // named "Top 10". Matches the operational output.
      defaultFilter: {
        operator: 'TOP_N',
        value: 15,
      },

      outputSheet: 'Top 10 sites',

      outputFields: ['Site_Name', 'count'],

      visualisations: ['BAR', 'COLUMN', 'TABLE'],
    },
  ],
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const REPORT_PROFILES: Record<ReportType, ReportProfile> = {
  VV_MAINTENANCE: VV_MAINTENANCE_PROFILE,
  INACTIVE_CAMERAS: INACTIVE_CAMERAS_PROFILE,
}

export function getReportProfile(type: ReportType): ReportProfile {
  const profile = REPORT_PROFILES[type]
  if (!profile) throw new Error(`Unknown report type: ${type}`)
  return profile
}

export function listReportProfiles(): ReportProfile[] {
  return Object.values(REPORT_PROFILES)
}