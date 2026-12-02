import type { FastifyInstance } from 'fastify'
import { authenticate } from '../../middleware/auth.js'
import { requirePermission } from '../../middleware/rbac.js'
import { PERMISSIONS, userHasPermission } from '../../config/permissions.js'
import { db } from '../../db/client.js'
import { listDatasets } from '../../db/repositories/dataset.repository.js'
import { listDataFilesByDataset } from '../data/data.repository.js'
import { buildReport, listRegionsForDataset } from './report.service.js'
import {
  createReport,
  deleteReport,
  getReportById,
  listReports,
} from './report.repository.js'
import { exportReport, type ExportFormat } from './report-export.service.js'
import type { CleaningMode, ReportFilters } from './report.types.js'
import { recordAudit } from '../audit/audit.service.js'
import { notify } from '../notifications/notification.service.js'
import { NOTIFICATION_EVENTS } from '../notifications/notification.types.js'
import { getAppSettings, type ReportFamily } from '../settings/settings.service.js'

const BUILT_IN_REPORT_TYPES = new Set([
  'VV_MAINTENANCE',
  'INACTIVE_CAMERAS',
  'CONFIGURATION_ERRORS',
])

function parseFamilySnapshot(raw: unknown): ReportFamily | undefined {
  if (!raw) return undefined
  if (typeof raw === 'object') return raw as ReportFamily
  if (typeof raw === 'string') return JSON.parse(raw) as ReportFamily
  throw new Error('Saved report family configuration is invalid')
}

function parseStoredFilters(raw: unknown): ReportFilters | undefined {
  if (!raw) return undefined
  if (typeof raw === 'object') {
    const candidate = raw as ReportFilters
    return Array.isArray(candidate?.regions) ? candidate : undefined
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as ReportFilters
      return Array.isArray(parsed?.regions) ? parsed : undefined
    } catch {
      return undefined
    }
  }
  return undefined
}

export async function reportRoutes(app: FastifyInstance) {
  /* ------------------------------------------------------------------ */
  /* Report options                                                      */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/options',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.VIEW_REPORTS)] },
    async (request, reply) => {
      try {
        const { datasetId } = request.query as { datasetId?: string }
        const settings = await getAppSettings()
        const reportTypes = [
          { id: 'VV_MAINTENANCE', name: 'VV Maintenance' },
          { id: 'INACTIVE_CAMERAS', name: 'Inactive Cameras' },
          { id: 'CONFIGURATION_ERRORS', name: 'Configuration Errors' },
          ...settings.reportFamilies
            .filter((family) => family.enabled)
            .map((family) => ({
              id: family.id,
              name: family.name,
              datasetId: family.datasetId,
              dynamic: true,
            })),
        ]
        const datasets = await listDatasets()
        const files = datasetId ? await listDataFilesByDataset(datasetId) : []
        const regions = datasetId ? await listRegionsForDataset(datasetId) : []
        return reply.send({ data: { reportTypes, datasets, files, regions } })
      } catch (error) {
        return reply.code(500).send({ error: 'Failed to load options' })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Generate and save a report                                          */
  /* ------------------------------------------------------------------ */
  app.post(
    '/api/reports/generate',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const user = request.user
      if (!user?.sub) {
        return reply.code(401).send({ error: 'Unauthorized' })
      }

      const body =
        request.body && typeof request.body === 'object'
          ? request.body as Record<string, any>
          : {}
      const previewOnly = body.preview_only === true
      const requiredPermission = previewOnly
        ? PERMISSIONS.PREVIEW_REPORTS
        : PERMISSIONS.GENERATE_REPORTS
      const permissionRow = await db.prepare(`
        SELECT role, permissions_override, is_active, deleted_at
        FROM users
        WHERE id = ?
      `).get(user.sub) as {
        role: string
        permissions_override: string | null
        is_active: number
        deleted_at: string | null
      } | undefined
      if (
        !permissionRow ||
        permissionRow.is_active !== 1 ||
        permissionRow.deleted_at !== null
      ) {
        return reply.code(401).send({ error: 'User is no longer active' })
      }
      const hasRequiredPermission = userHasPermission(
        permissionRow.role,
        permissionRow.permissions_override,
        requiredPermission,
      ) || (
        previewOnly && userHasPermission(
          permissionRow.role,
          permissionRow.permissions_override,
          PERMISSIONS.GENERATE_REPORTS,
        )
      )
      if (!hasRequiredPermission) {
        return reply.code(403).send({
          error: 'Forbidden',
          detail: `You do not have the required permission: ${requiredPermission}`,
        })
      }

      const title = body.title?.trim()
      const reportType = body.report_type?.trim()
      const datasetId = body.dataset_id?.trim()
      const fileId = body.file_id?.trim()
      const secondaryFileId = body.secondary_file_id?.trim()
      const cleaningMode: CleaningMode =
        body.cleaning_mode === 'RAW' ? 'RAW' : 'CLEAN'

      if (!title) return reply.code(400).send({ error: 'Title required' })
      if (!reportType) return reply.code(400).send({ error: 'Type required' })
      if (!datasetId) return reply.code(400).send({ error: 'Dataset required' })
      if (!fileId) return reply.code(400).send({ error: 'Primary file required' })

      if (reportType === 'CONFIGURATION_ERRORS' && !secondaryFileId) {
        return reply
          .code(400)
          .send({ error: 'Previous week file is required for Configuration Errors' })
      }

      const settings = await getAppSettings()
      const family = settings.reportFamilies.find((item) => item.id === reportType)
      if (
        !BUILT_IN_REPORT_TYPES.has(reportType) &&
        (!family?.enabled || family.datasetId !== datasetId)
      ) {
        return reply
          .code(400)
          .send({ error: `Unsupported report type or dataset for report family: ${reportType}` })
      }

      try {
        const filters = parseStoredFilters(body.filters)
        const result = await buildReport(
          reportType,
          datasetId,
          fileId,
          cleaningMode,
          filters,
          body.period_from,
          body.period_to,
          secondaryFileId,
          family,
        )

        if (previewOnly) {
          return reply.code(200).send({ data: { report: null, result } })
        }

        const savedReport = await createReport({
          name: title,
          reportType,
          datasetId,
          fileId,
          secondaryFileId: secondaryFileId || null,
          createdBy: user.sub,
          filters: filters ?? null,
          periodStart: result.periodStart || null,
          periodEnd: result.periodEnd || null,
          cleaningMode,
          reportFamilyConfig: family ?? null,
        })

        if (!savedReport) {
          return reply.code(500).send({ error: 'Failed to save report' })
        }

        await recordAudit({
          userId: user.sub,
          action: 'report.generate',
          entityType: 'report',
          entityId: savedReport.id,
          details: { name: title, reportType },
        })

        void notify({
          userIds: user.sub,
          eventType: NOTIFICATION_EVENTS.REPORT_GENERATED,
          title: 'Report generated',
          body: `Your "${title}" report is ready.`,
          link: '/reports',
        }).catch((error) => {
          request.log.error({ error }, 'Report generated but notification failed')
        })

        return reply.code(201).send({ data: { report: savedReport, result } })
      } catch (error) {
        return reply
          .code(500)
          .send({
            error: error instanceof Error ? error.message : 'Failed to generate report',
          })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* List reports                                                        */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.VIEW_REPORTS)] },
    async (request, reply) => {
      try {
        const { limit } = request.query as { limit?: string }
        const reports = await listReports(limit ? Number(limit) : 50)
        return reply.send({
          data: reports.map(({ report_family_config: familyConfig, ...report }) => {
            const family = parseFamilySnapshot(familyConfig)
            return {
              ...report,
              report_type_name: family?.name ?? report.report_type,
            }
          }),
        })
      } catch (error) {
        return reply.code(500).send({ error: 'Failed to list reports' })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Delete a report                                                     */
  /* ------------------------------------------------------------------ */
  app.delete(
    '/api/reports/:reportId',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.GENERATE_REPORTS)] },
    async (request, reply) => {
      const { reportId } = request.params as { reportId: string }
      try {
        const existing = await getReportById(reportId)
        if (!existing) return reply.code(404).send({ error: 'Not found' })
        await deleteReport(reportId)
        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'report.delete',
          entityType: 'report',
          entityId: reportId,
          details: { name: existing.name },
        })
        return reply.code(204).send()
      } catch (error) {
        return reply.code(500).send({ error: 'Failed to delete' })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Export a report                                                     */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/:reportId/export/:format',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.EXPORT_REPORTS)] },
    async (request, reply) => {
      const { reportId, format } = request.params as {
        reportId: string
        format: string
      }
      const normalizedFormat = format.toLowerCase() as ExportFormat
      if (!['pdf', 'xlsx', 'csv'].includes(normalizedFormat)) {
        return reply.code(400).send({ error: 'Invalid format' })
      }

      try {
        const savedReport = await getReportById(reportId)
        if (!savedReport) return reply.code(404).send({ error: 'Not found' })

        const report = await buildReport(
          savedReport.report_type,
          savedReport.dataset_id,
          savedReport.file_id ?? undefined,
          (savedReport.cleaning_mode as CleaningMode) || 'CLEAN',
          parseStoredFilters(savedReport.filters),
          savedReport.period_start || undefined,
          savedReport.period_end || undefined,
          savedReport.secondary_file_id || undefined,
          parseFamilySnapshot(savedReport.report_family_config),
        )

        const exportResult = await exportReport(report, normalizedFormat)

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'report.export',
          entityType: 'report',
          entityId: reportId,
          details: { name: savedReport.name, format: normalizedFormat },
        })

        return reply
          .header('Content-Type', exportResult.contentType)
          .header(
            'Content-Disposition',
            `attachment; filename="${exportResult.filename}"`,
          )
          .send(exportResult.buffer)
      } catch (error) {
        return reply
          .code(500)
          .send({
            error: error instanceof Error ? error.message : 'Failed to export',
          })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Rebuild the model for a saved report                                */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/:reportId/model',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.VIEW_REPORTS)] },
    async (request, reply) => {
      const { reportId } = request.params as { reportId: string }
      try {
        const savedReport = await getReportById(reportId)
        if (!savedReport) return reply.code(404).send({ error: 'Not found' })

        const model = await buildReport(
          savedReport.report_type,
          savedReport.dataset_id,
          savedReport.file_id ?? undefined,
          (savedReport.cleaning_mode as CleaningMode) || 'CLEAN',
          parseStoredFilters(savedReport.filters),
          savedReport.period_start || undefined,
          savedReport.period_end || undefined,
          savedReport.secondary_file_id || undefined,
          parseFamilySnapshot(savedReport.report_family_config),
        )

        return reply.send({ data: { report: savedReport, model } })
      } catch (error) {
        return reply
          .code(500)
          .send({ error: 'Failed to rebuild report model' })
      }
    },
  )
}