import { db } from '../../db/client.js';
import { ALL_REGIONS, REGION_TO_SENIOR } from '../dashboard/site-regions.config.js';

export type AppSettings = {
  thresholds: Record<string, number>;
  excludeRules: Record<string, any[]>;
  normalizationRules: Record<string, any>;
  regionSeniorOwners: Record<string, string>;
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
};

export function getAppSettings(): AppSettings {
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    thresholds: { ...DEFAULT_SETTINGS.thresholds },
    excludeRules: { ...DEFAULT_SETTINGS.excludeRules },
    normalizationRules: { ...DEFAULT_SETTINGS.normalizationRules },
    regionSeniorOwners: { ...DEFAULT_SETTINGS.regionSeniorOwners },
  };

  try {
    const legacyRows = db.prepare('SELECT key, value FROM app_settings').all() as { key: string, value: string }[];
    for (const row of legacyRows) {
      if (row.key in settings) {
        const key = row.key as keyof AppSettings;
        settings[key] = { ...settings[key], ...JSON.parse(row.value) };
      }
    }
  } catch {
    // Older databases may not have the optional legacy app_settings table.
  }

  try {
    const rows = db.prepare('SELECT key, value FROM system_settings').all() as { key: string, value: string }[];
    for (const row of rows) {
      if (row.key in settings) {
        const key = row.key as keyof AppSettings;
        const value = JSON.parse(row.value);
        settings[key] = { ...settings[key], ...value };
      }
    }
  } catch {
    return settings;
  }

  return settings;
}

export function updateAppSetting(key: keyof AppSettings, value: any) {
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at) 
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(value), new Date().toISOString());
}

export function getAppSettingsUpdatedAt(): string | null {
  const row = db.prepare(`
    SELECT MAX(updated_at) AS updated_at
    FROM system_settings
    WHERE key IN ('thresholds', 'excludeRules', 'normalizationRules', 'regionSeniorOwners')
  `).get() as { updated_at: string | null };
  return row.updated_at;
}

export function getConfiguredRegions(): string[] {
  return [...ALL_REGIONS];
}