import { db } from '../../db/client.js';
import { ALL_REGIONS, REGION_TO_SENIOR } from '../dashboard/site-regions.config.js';

export type BusinessRuleOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'greater_than'
  | 'less_than'
  | 'is_empty'
  | 'is_not_empty'

export type BusinessRule = {
  id: string
  datasetId?: string
  fileId?: string
  sheetName: string | null
  field: string
  operator: BusinessRuleOperator
  value: string
  enabled: boolean
}

export type BusinessRuleSource = {
  fileId: string | null
  filename: string | null
  datasetId: string | null
  datasetName: string | null
  sheetName: string | null
  columns: string[]
}

export type ReportFamilyRule = {
  field: string
  operator: BusinessRuleOperator
  value: string
  action: 'include' | 'exclude'
}

export type ReportFamily = {
  id: string
  name: string
  datasetId: string
  sheetName: string | null
  groupBy: string
  aggregation: 'COUNT' | 'SUM'
  measure: string | null
  rules: ReportFamilyRule[]
  visualisations: Array<'BAR' | 'COLUMN' | 'PIE' | 'TABLE'>
  enabled: boolean
}

export type AppSettings = {
  thresholds: Record<string, number>;
  excludeRules: Record<string, any[]>;
  normalizationRules: Record<string, any>;
  regionSeniorOwners: Record<string, string>;
  customRules: BusinessRule[];
  reportFamilies: ReportFamily[];
};

const DEFAULT_SETTINGS: AppSettings = {
  thresholds: {
    VV_MAINTENANCE: 5,
    INACTIVE_CAMERAS: 15,
  },
  excludeRules: {
    INACTIVE_CAMERAS: [{ field: 'Device_Name', match: 'CCTV' }],
  },
  normalizationRules: {
    VV_MAINTENANCE: {} // Will be populated from the profile file fallback
  },
  regionSeniorOwners: { ...REGION_TO_SENIOR },
  customRules: [],
  reportFamilies: [],
};

export async function getAppSettings(): Promise<AppSettings> {
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    thresholds: { ...DEFAULT_SETTINGS.thresholds },
    excludeRules: { ...DEFAULT_SETTINGS.excludeRules },
    normalizationRules: { ...DEFAULT_SETTINGS.normalizationRules },
    regionSeniorOwners: { ...DEFAULT_SETTINGS.regionSeniorOwners },
    customRules: [],
    reportFamilies: [],
  };

  const rows = await db
    .prepare('SELECT key, value FROM system_settings')
    .all() as { key: string; value: string }[]
  for (const row of rows) {
    if (row.key in settings) {
      const key = row.key as keyof AppSettings
      const value: unknown = JSON.parse(row.value)
      if (key === 'customRules') {
        if (Array.isArray(value)) {
          const rules = value as BusinessRule[]
          const legacyFileIds = [...new Set(
            rules
              .filter((rule): rule is BusinessRule & { fileId: string } =>
                !rule.datasetId && typeof rule.fileId === 'string',
              )
              .map((rule) => rule.fileId),
          )]
          const datasetByFileId = new Map<string, string>()
          if (legacyFileIds.length > 0) {
            const placeholders = legacyFileIds.map(() => '?').join(', ')
            const files = await db.prepare(`
              SELECT id, dataset_id
              FROM data_files
              WHERE id IN (${placeholders}) AND dataset_id IS NOT NULL
            `).all(...legacyFileIds) as Array<{ id: string; dataset_id: string }>
            for (const file of files) datasetByFileId.set(file.id, file.dataset_id)
          }
          settings.customRules = rules.map((rule) => {
            if (rule.datasetId || !rule.fileId) return rule
            const datasetId = datasetByFileId.get(rule.fileId)
            return datasetId ? { ...rule, datasetId } : rule
          })
        }
      } else if (key === 'reportFamilies') {
        if (Array.isArray(value)) settings.reportFamilies = value as ReportFamily[]
      } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        Object.assign(settings[key], value)
      }
    }
  }

  return settings;
}

export async function listBusinessRuleSources(): Promise<BusinessRuleSource[]> {
  const rows = await db.prepare(`
    SELECT DISTINCT ON (
      df.dataset_id,
      pr.raw_data::jsonb ->> 'sourceSheet'
    )
      df.id AS file_id,
      df.filename,
      df.dataset_id,
      d.name AS dataset_name,
      pr.raw_data
    FROM data_files df
    INNER JOIN datasets d ON d.id = df.dataset_id
    INNER JOIN processed_records pr ON pr.source_file_id = df.id
    WHERE UPPER(df.status) = 'PROCESSED'
    ORDER BY
      df.dataset_id,
      pr.raw_data::jsonb ->> 'sourceSheet',
      df.uploaded_at DESC,
      pr.source_row_number
  `).all() as Array<{
    file_id: string
    filename: string
    dataset_id: string | null
    dataset_name: string | null
    raw_data: string | null
  }>

  const fileSources = rows.map((row) => {
    const data: unknown = row.raw_data ? JSON.parse(row.raw_data) : null
    const record = typeof data === 'object' && data !== null && !Array.isArray(data)
      ? data as Record<string, unknown>
      : {}
    const sheetName = typeof record.sourceSheet === 'string' ? record.sourceSheet : null

    return {
      fileId: row.file_id,
      filename: row.filename,
      datasetId: row.dataset_id,
      datasetName: row.dataset_name,
      sheetName,
      columns: Object.keys(record).filter((column) =>
        column !== 'sourceSheet' && column !== 'sourceRowNumber',
      ),
    }
  })

  const configuredDatasets = await db.prepare(`
    SELECT id, name, expected_columns
    FROM datasets
    WHERE status != 'DELETED'
  `).all() as Array<{ id: string; name: string; expected_columns: string | null }>
  const sourceDatasetIds = new Set(fileSources.map((source) => source.datasetId))
  const plannedSources = configuredDatasets.flatMap((dataset) => {
    if (sourceDatasetIds.has(dataset.id)) return []
    const columns: unknown = JSON.parse(dataset.expected_columns || '[]')
    if (!Array.isArray(columns) || !columns.every((column) => typeof column === 'string') || columns.length === 0) {
      return []
    }
    return [{
      fileId: null,
      filename: null,
      datasetId: dataset.id,
      datasetName: dataset.name,
      sheetName: null,
      columns,
    }]
  })

  return [...fileSources, ...plannedSources]
}

export async function updateAppSetting(key: keyof AppSettings, value: any) {
  await db.prepare(`
    INSERT INTO system_settings (key, value, updated_at) 
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(value), new Date().toISOString());
}

export async function getAppSettingsUpdatedAt(): Promise<string | null> {
  const row = await db.prepare(`
    SELECT MAX(updated_at) AS updated_at
    FROM system_settings
    WHERE key IN ('thresholds', 'excludeRules', 'normalizationRules', 'regionSeniorOwners', 'customRules', 'reportFamilies')
  `).get() as { updated_at: string | null };
  return row.updated_at;
}

export function getConfiguredRegions(): string[] {
  return [...ALL_REGIONS];
}