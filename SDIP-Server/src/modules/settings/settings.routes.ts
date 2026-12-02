import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { db } from '../../db/client.js'
import { authenticate } from '../../middleware/auth.js'
import { requirePermission } from '../../middleware/rbac.js'
import { PERMISSIONS } from '../../config/permissions.js'
import { recordAudit } from '../audit/audit.service.js'
import { listSiteMappings, listRegions, refreshRegionalSeniorAssignments, updateManualSiteMapping } from '../dashboard/site-regions.service.js'
import {
  getAppSettings,
  getAppSettingsUpdatedAt,
  getConfiguredRegions,
  listBusinessRuleSources,
  updateAppSetting,
} from './settings.service.js'
import { ALLOWED_UPLOAD_EXTENSIONS, FILE_VISIBILITY_DELAY_MINUTES, MAX_MULTIPART_FILES, MAX_UPLOAD_FILE_SIZE_BYTES } from '../data/upload-policy.js'

const settingsPreHandler = [authenticate, requirePermission(PERMISSIONS.MANAGE_SETTINGS)]

const settingsUpdateSchema = z.object({
  thresholds: z.object({
    VV_MAINTENANCE: z.number().int().min(0).max(1_000_000).optional(),
    INACTIVE_CAMERAS: z.number().int().min(1).max(100_000).optional(),
  }).strict().optional(),
  excludeRules: z.object({
    INACTIVE_CAMERAS: z.array(z.object({
      field: z.string().trim().min(1).max(80),
      match: z.string().trim().min(1).max(120),
    }).strict()).max(20).optional(),
  }).strict().optional(),
  customRules: z.array(z.object({
    id: z.string().trim().min(1).max(80),
    datasetId: z.string().trim().min(1).max(120).optional(),
    fileId: z.string().trim().min(1).max(120).optional(),
    sheetName: z.string().trim().min(1).max(180).nullable(),
    field: z.string().trim().min(1).max(120),
    operator: z.enum([
      'equals',
      'not_equals',
      'contains',
      'not_contains',
      'greater_than',
      'less_than',
      'is_empty',
      'is_not_empty',
    ]),
    value: z.string().max(300),
    enabled: z.boolean(),
  }).strict().superRefine((rule, context) => {
    if (!rule.datasetId && !rule.fileId) {
      context.addIssue({ code: 'custom', message: 'A dataset is required', path: ['datasetId'] })
    }
    if (!['is_empty', 'is_not_empty'].includes(rule.operator) && !rule.value.trim()) {
      context.addIssue({ code: 'custom', message: 'A comparison value is required', path: ['value'] })
    }
    if (
      ['greater_than', 'less_than'].includes(rule.operator) &&
      !Number.isFinite(Number(rule.value))
    ) {
      context.addIssue({ code: 'custom', message: 'Numeric comparisons require a number', path: ['value'] })
    }
  })).max(100).optional(),
  reportFamilies: z.array(z.object({
    id: z.string().regex(/^CUSTOM_[A-Z0-9_]{1,70}$/),
    name: z.string().trim().min(1).max(120),
    datasetId: z.string().trim().min(1).max(120),
    sheetName: z.string().trim().min(1).max(180).nullable(),
    groupBy: z.string().trim().min(1).max(120),
    aggregation: z.enum(['COUNT', 'SUM']),
    measure: z.string().trim().min(1).max(120).nullable(),
    rules: z.array(z.object({
      field: z.string().trim().min(1).max(120),
      operator: z.enum([
        'equals',
        'not_equals',
        'contains',
        'not_contains',
        'greater_than',
        'less_than',
        'is_empty',
        'is_not_empty',
      ]),
      value: z.string().max(300),
      action: z.enum(['include', 'exclude']),
    }).strict().superRefine((rule, context) => {
      if (!['is_empty', 'is_not_empty'].includes(rule.operator) && !rule.value.trim()) {
        context.addIssue({ code: 'custom', message: 'A comparison value is required', path: ['value'] })
      }
      if (
        ['greater_than', 'less_than'].includes(rule.operator) &&
        !Number.isFinite(Number(rule.value))
      ) {
        context.addIssue({ code: 'custom', message: 'Numeric comparisons require a number', path: ['value'] })
      }
    })).max(20),
    visualisations: z.array(z.enum(['BAR', 'COLUMN', 'PIE', 'TABLE'])).min(1).max(4).refine(
      (visualisations) => new Set(visualisations).size === visualisations.length,
      'Output visualisations must be unique',
    ),
    enabled: z.boolean(),
  }).strict().superRefine((family, context) => {
    if (family.aggregation === 'SUM' && !family.measure) {
      context.addIssue({ code: 'custom', message: 'A measure column is required for SUM', path: ['measure'] })
    }
  })).max(50).optional(),
  regionSeniorOwners: z.record(z.string(), z.string().trim().min(1).max(120)).optional(),
}).strict()

const siteMappingSchema = z.object({
  siteName: z.string().trim().min(1).max(180),
  region: z.string().trim().min(1).max(100),
  ownerName: z.string().trim().max(120).nullable().optional(),
}).strict()

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/api/settings', { preHandler: settingsPreHandler }, async () => ({
    data: await getAppSettings(),
    updatedAt: await getAppSettingsUpdatedAt(),
  }))

  app.get('/api/settings/business-rule-sources', { preHandler: settingsPreHandler }, async () => ({
    data: await listBusinessRuleSources(),
  }))

  app.post('/api/settings/rules', { preHandler: settingsPreHandler }, async (request, reply) => {
    const parsed = settingsUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid settings', details: parsed.error.flatten() })
    }

    const updates = parsed.data
    if (!Object.keys(updates).length) {
      return reply.code(400).send({ error: 'No settings were provided' })
    }

    if (updates.regionSeniorOwners) {
      const validRegions = new Set(getConfiguredRegions())
      if (Object.keys(updates.regionSeniorOwners).some((region) => !validRegions.has(region))) {
        return reply.code(400).send({ error: 'Unknown region in senior owner settings' })
      }
    }
    const availableSources = updates.customRules
      ? await listBusinessRuleSources()
      : []
    if (updates.customRules) {
      for (const rule of updates.customRules) {
        const scopedSources = rule.datasetId
          ? availableSources.filter((source) => source.datasetId === rule.datasetId)
          : availableSources.filter((source) => source.fileId === rule.fileId)
        if (rule.datasetId && scopedSources.length === 0) {
          return reply.code(400).send({ error: `Rule '${rule.id}' refers to an unavailable dataset` })
        }
        const sheetSources = rule.sheetName
          ? scopedSources.filter((source) => source.sheetName === rule.sheetName || source.fileId === null)
          : scopedSources
        if (rule.sheetName && sheetSources.length === 0) {
          return reply.code(400).send({ error: `Rule '${rule.id}' refers to an unavailable worksheet` })
        }
        if (scopedSources.length > 0 && !sheetSources.some((source) => source.columns.includes(rule.field))) {
          return reply.code(400).send({ error: `Rule '${rule.id}' refers to an unavailable document column` })
        }
      }
    }
    if (updates.reportFamilies) {
      const familyIds = new Set<string>()
      const familyNames = new Set<string>()
      const reservedNames = new Set(['vv maintenance', 'inactive cameras', 'configuration errors'])
      const sources = await listBusinessRuleSources()
      for (const family of updates.reportFamilies) {
        const normalizedName = family.name.toLowerCase()
        if (
          familyIds.has(family.id) ||
          familyNames.has(normalizedName) ||
          reservedNames.has(normalizedName)
        ) {
          return reply.code(400).send({ error: 'Report family IDs and names must be unique, and built-in names cannot be reused' })
        }
        familyIds.add(family.id)
        familyNames.add(normalizedName)

        const familySources = sources.filter((source) =>
          source.datasetId === family.datasetId &&
          (!family.sheetName || source.sheetName === family.sheetName || source.fileId === null),
        )
        if (familySources.length === 0) {
          return reply.code(400).send({ error: `Report family '${family.name}' refers to an unavailable dataset or worksheet` })
        }
        const columns = new Set(familySources.flatMap((source) => source.columns))
        const requiredColumns = [
          family.groupBy,
          ...(family.aggregation === 'SUM' && family.measure ? [family.measure] : []),
          ...family.rules.map((rule) => rule.field),
        ]
        if (requiredColumns.some((column) => !columns.has(column))) {
          return reply.code(400).send({ error: `Report family '${family.name}' refers to an unavailable column` })
        }
        if (family.rules.some((rule) =>
          ['greater_than', 'less_than'].includes(rule.operator) &&
          (!rule.value.trim() || !Number.isFinite(Number(rule.value))),
        )) {
          return reply.code(400).send({ error: `Report family '${family.name}' has a numeric rule without a valid number` })
        }
      }
    }
    for (const rule of updates.excludeRules?.INACTIVE_CAMERAS ?? []) {
      try {
        new RegExp(rule.match, 'i')
      } catch {
        return reply.code(400).send({ error: `Invalid exclusion pattern: ${rule.match}` })
      }
    }

    const current = await getAppSettings()
    if (updates.thresholds) {
      await updateAppSetting('thresholds', { ...current.thresholds, ...updates.thresholds })
    }
    if (updates.excludeRules) {
      await updateAppSetting('excludeRules', { ...current.excludeRules, ...updates.excludeRules })
    }
    if (updates.customRules) {
      const normalizedRules = updates.customRules.map((rule) => {
        if (rule.datasetId) return rule
        const source = availableSources.find((item) => item.fileId === rule.fileId)
        return source?.datasetId ? { ...rule, datasetId: source.datasetId } : rule
      })
      await updateAppSetting('customRules', normalizedRules)
    }
    if (updates.reportFamilies) {
      await updateAppSetting('reportFamilies', updates.reportFamilies)
    }
    if (updates.regionSeniorOwners) {
      await updateAppSetting('regionSeniorOwners', { ...current.regionSeniorOwners, ...updates.regionSeniorOwners })
      await refreshRegionalSeniorAssignments({ ...current.regionSeniorOwners, ...updates.regionSeniorOwners })
    }

    await recordAudit({
      userId: request.user?.sub ?? null,
      action: 'settings.updated',
      entityType: 'settings',
      entityId: 'application',
      details: { sections: Object.keys(updates) },
    })

    return reply.send({
      success: true,
      data: await getAppSettings(),
      updatedAt: await getAppSettingsUpdatedAt(),
    })
  })

  app.get('/api/settings/site-mappings', { preHandler: settingsPreHandler }, async () => ({
    data: await listSiteMappings(),
    regions: listRegions(),
  }))

  app.put('/api/settings/site-mappings', { preHandler: settingsPreHandler }, async (request, reply) => {
    const parsed = siteMappingSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid site mapping', details: parsed.error.flatten() })
    }
    if (!listRegions().includes(parsed.data.region)) {
      return reply.code(400).send({ error: 'Unknown region' })
    }

    const mapping = await updateManualSiteMapping({
      siteName: parsed.data.siteName,
      region: parsed.data.region,
      ownerName: parsed.data.ownerName?.trim() || null,
    })
    await recordAudit({
      userId: request.user?.sub ?? null,
      action: 'settings.site_mapping.updated',
      entityType: 'site_region',
      entityId: mapping.site_name,
      details: { region: mapping.region, ownerName: mapping.owner_name },
    })
    return reply.send({ data: mapping })
  })

  app.get('/api/settings/system', { preHandler: settingsPreHandler }, async (request, reply) => {
    try {
      await db.prepare('SELECT 1').get()
      const counts = {
        datasets: (await db.prepare('SELECT COUNT(*) AS count FROM datasets').get() as { count: number }).count,
        files: (await db.prepare('SELECT COUNT(*) AS count FROM data_files').get() as { count: number }).count,
        records: (await db.prepare('SELECT COUNT(*) AS count FROM processed_records').get() as { count: number }).count,
        reports: (await db.prepare('SELECT COUNT(*) AS count FROM reports').get() as { count: number }).count,
      }

      const failedUploads = await db.prepare(`
        SELECT filename, status, error_message, uploaded_at
        FROM data_files
        WHERE UPPER(status) IN ('FAILED', 'ERROR')
        ORDER BY uploaded_at DESC
        LIMIT 10
      `).all()

      return reply.send({
        data: {
          database: 'connected',
          counts,
          failedUploads,
          uploadPolicy: {
            maxFileSizeBytes: MAX_UPLOAD_FILE_SIZE_BYTES,
            maxFilesPerRequest: MAX_MULTIPART_FILES,
            allowedExtensions: ALLOWED_UPLOAD_EXTENSIONS,
            visibilityDelayMinutes: FILE_VISIBILITY_DELAY_MINUTES,
          },
        },
      })
    } catch (error) {
      request.log.error({ error }, 'Failed to load settings system status')
      return reply.code(503).send({ error: 'System status is unavailable' })
    }
  })
}