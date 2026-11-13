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
  regionSeniorOwners: z.record(z.string(), z.string().trim().min(1).max(120)).optional(),
}).strict()

const siteMappingSchema = z.object({
  siteName: z.string().trim().min(1).max(180),
  region: z.string().trim().min(1).max(100),
  ownerName: z.string().trim().max(120).nullable().optional(),
}).strict()

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/api/settings', { preHandler: settingsPreHandler }, async () => ({
    data: getAppSettings(),
    updatedAt: getAppSettingsUpdatedAt(),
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
    for (const rule of updates.excludeRules?.INACTIVE_CAMERAS ?? []) {
      try {
        new RegExp(rule.match, 'i')
      } catch {
        return reply.code(400).send({ error: `Invalid exclusion pattern: ${rule.match}` })
      }
    }

    const current = getAppSettings()
    if (updates.thresholds) {
      updateAppSetting('thresholds', { ...current.thresholds, ...updates.thresholds })
    }
    if (updates.excludeRules) {
      updateAppSetting('excludeRules', { ...current.excludeRules, ...updates.excludeRules })
    }
    if (updates.regionSeniorOwners) {
      updateAppSetting('regionSeniorOwners', { ...current.regionSeniorOwners, ...updates.regionSeniorOwners })
      refreshRegionalSeniorAssignments({ ...current.regionSeniorOwners, ...updates.regionSeniorOwners })
    }

    recordAudit({
      userId: request.user?.sub ?? null,
      action: 'settings.updated',
      entityType: 'settings',
      entityId: 'application',
      details: { sections: Object.keys(updates) },
    })

    return reply.send({ success: true, data: getAppSettings(), updatedAt: getAppSettingsUpdatedAt() })
  })

  app.get('/api/settings/site-mappings', { preHandler: settingsPreHandler }, async () => ({
    data: listSiteMappings(),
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

    const mapping = updateManualSiteMapping({
      siteName: parsed.data.siteName,
      region: parsed.data.region,
      ownerName: parsed.data.ownerName?.trim() || null,
    })
    recordAudit({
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
      db.prepare('SELECT 1').get()
      const counts = {
        datasets: (db.prepare('SELECT COUNT(*) AS count FROM datasets').get() as { count: number }).count,
        files: (db.prepare('SELECT COUNT(*) AS count FROM data_files').get() as { count: number }).count,
        records: (db.prepare('SELECT COUNT(*) AS count FROM processed_records').get() as { count: number }).count,
        reports: (db.prepare('SELECT COUNT(*) AS count FROM reports').get() as { count: number }).count,
      }
      const failedUploads = db.prepare(`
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