import { db } from '../../db/client.js'
import { getAppSettings } from '../settings/settings.service.js'
import {
  ALL_REGIONS,
  PROVINCE_TO_REGION,
  REGIONS,
  REGION_TO_SENIOR,
  detectProvince,
} from './site-regions.config.js'

import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const OVERRIDES_PATH =
  process.env.SDIP_SITE_OVERRIDES_PATH ?? join(__dirname, 'site-overrides.json')
const SITE_CONFIG_PATH =
  process.env.SDIP_SITE_CONFIG_PATH ?? join(__dirname, 'site-config.json')

type OverrideMap = Record<string, { region: string }>
type SiteConfigMap = Record<string, { owner_name: string; region: string }>

function loadOverrides(): OverrideMap {
  if (!existsSync(OVERRIDES_PATH)) return {}
  try {
    return JSON.parse(readFileSync(OVERRIDES_PATH, 'utf8'))
  } catch (e) {
    console.error('[site-regions] failed to parse site-overrides.json:', e)
    return {}
  }
}

function loadSiteConfig(): SiteConfigMap {
  if (!existsSync(SITE_CONFIG_PATH)) {
    console.warn(
      `[site-regions] site catalog not found at ${SITE_CONFIG_PATH}; using automatic region detection.`,
    )
    return {}
  }

  const parsed: unknown = JSON.parse(readFileSync(SITE_CONFIG_PATH, 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('site-config.json must contain a site mapping object.')
  }

  const validRegions = new Set<string>(ALL_REGIONS)
  const config: SiteConfigMap = {}
  for (const [siteName, value] of Object.entries(parsed)) {
    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value) ||
      !('owner_name' in value) ||
      typeof value.owner_name !== 'string' ||
      !('region' in value) ||
      typeof value.region !== 'string' ||
      !validRegions.has(value.region)
    ) {
      throw new Error(`Invalid site mapping for "${siteName}" in site-config.json.`)
    }

    config[siteName] = {
      owner_name: value.owner_name,
      region: value.region,
    }
  }
  return config
}

export type SiteRegionRow = {
  site_name: string
  owner_name: string | null
  province: string | null
  region: string | null
  senior: string | null
  source: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Import the site catalog, then auto-map any sites found only in records.
// MANUAL rows are never overwritten.
// ---------------------------------------------------------------------------

export async function syncAutoMappings(): Promise<{
  added: number
  skipped: number
  total: number
}> {
  const overrides = loadOverrides()
  const siteConfig = loadSiteConfig()

  const sites = await db
    .prepare(`
      SELECT DISTINCT region AS site_name
      FROM processed_records
      WHERE region IS NOT NULL AND TRIM(region) <> ''
    `)
    .all() as Array<{ site_name: string }>
  const siteNames = new Set([
    ...sites.map(({ site_name }) => site_name),
    ...Object.keys(siteConfig),
  ])

  // Manual region overrides always take precedence over the imported config.
  const upsert = db.prepare(`
    INSERT INTO site_regions
      (site_name, owner_name, province, region, senior, source, updated_at)
    VALUES
      (@siteName, @ownerName, @province, @region, @senior, @source, @updatedAt)
    ON CONFLICT(site_name) DO UPDATE SET
      owner_name = CASE
        WHEN site_regions.source = 'MANUAL'
          THEN COALESCE(site_regions.owner_name, excluded.owner_name)
        ELSE excluded.owner_name
      END,
      province = CASE
        WHEN site_regions.source = 'MANUAL' THEN site_regions.province
        ELSE excluded.province
      END,
      region = CASE
        WHEN site_regions.source = 'MANUAL' THEN site_regions.region
        ELSE excluded.region
      END,
      senior = CASE
        WHEN site_regions.source = 'MANUAL' THEN site_regions.senior
        ELSE excluded.senior
      END,
      source = CASE
        WHEN site_regions.source = 'MANUAL' THEN site_regions.source
        ELSE excluded.source
      END,
      updated_at = excluded.updated_at
    WHERE site_regions.source <> 'MANUAL'
      OR site_regions.owner_name IS NULL
  `)

  const now = new Date().toISOString()
  const seniorOwners = (await getAppSettings()).regionSeniorOwners
  let added = 0
  let skipped = 0

  const run = db.transaction(async () => {
    for (const site_name of siteNames) {
      const override = overrides[site_name]
      const configuredSite = siteConfig[site_name]

      let province: string | null
      let region: string
      let source: 'AUTO' | 'CONFIG' | 'MANUAL'

      if (override) {
        region = override.region
        province = null  // manual override — province derived from region
        source = 'MANUAL'
      } else if (configuredSite) {
        region = configuredSite.region
        province = null
        source = 'CONFIG'
      } else {
        province = detectProvince(site_name)
        region = province
          ? PROVINCE_TO_REGION[province] ?? REGIONS.UNASSIGNED
          : REGIONS.UNASSIGNED
        source = 'AUTO'
      }

      const senior = seniorOwners[region] ?? REGION_TO_SENIOR[region] ?? 'Unassigned'

      const result = await upsert.run({
        siteName: site_name,
        ownerName: configuredSite?.owner_name ?? null,
        province,
        region,
        senior,
        source,
        updatedAt: now,
      })

      if (result.changes > 0) added++
      else skipped++
    }
  })

  await run()

  return { added, skipped, total: siteNames.size }
}

// ---------------------------------------------------------------------------
// Lookup helpers
// ---------------------------------------------------------------------------

export async function listSiteMappings(): Promise<SiteRegionRow[]> {
  return await db
    .prepare(`
      SELECT site_name, owner_name, province, region, senior, source, updated_at
      FROM site_regions
      ORDER BY site_name ASC
    `)
    .all() as SiteRegionRow[]
}

export async function countByRegion(): Promise<Array<{
  region: string
  sites: number
}>> {
  const rows = await db
    .prepare(`
      SELECT COALESCE(region, 'Unassigned') AS region, COUNT(*) AS sites
      FROM site_regions
      GROUP BY region
      ORDER BY sites DESC
    `)
    .all() as Array<{ region: string; sites: number }>

  return rows
}

export function listRegions(): string[] {
  return [...ALL_REGIONS]
}

export async function updateManualSiteMapping(input: {
  siteName: string
  region: string
  ownerName: string | null
}): Promise<SiteRegionRow> {
  const senior = (await getAppSettings()).regionSeniorOwners[input.region] ?? REGION_TO_SENIOR[input.region] ?? 'Unassigned'
  const now = new Date().toISOString()

  await db.prepare(`
    INSERT INTO site_regions
      (site_name, owner_name, province, region, senior, source, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'MANUAL', ?)
    ON CONFLICT(site_name) DO UPDATE SET
      owner_name = excluded.owner_name,
      region = excluded.region,
      senior = excluded.senior,
      source = 'MANUAL',
      updated_at = excluded.updated_at
  `).run(input.siteName, input.ownerName, input.region, senior, now)

  return await db.prepare(`
    SELECT site_name, owner_name, province, region, senior, source, updated_at
    FROM site_regions
    WHERE site_name = ?
  `).get(input.siteName) as SiteRegionRow
}

export async function refreshRegionalSeniorAssignments(owners: Record<string, string>): Promise<void> {
  const update = db.prepare(`
    UPDATE site_regions
    SET senior = ?, updated_at = ?
    WHERE region = ?
  `)
  const now = new Date().toISOString()
  const transaction = db.transaction(async () => {
    for (const [region, owner] of Object.entries(owners)) {
      await update.run(owner, now, region)
    }
  })
  await transaction()
}