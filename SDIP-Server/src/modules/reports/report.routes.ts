import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import { listDatasets } from '../../db/repositories/dataset.repository.js'
import { listDataFilesByDataset } from '../data/data.repository.js'

import { buildReport } from './report.service.js'
import type { ReportType } from './report-profile.service.js'
import {
  createReport,
  deleteReport,
  getReportById,
  listReports,
} from './report.repository.js'
import {
  exportReport,
  type ExportFormat,
} from './report-export.service.js'

import type { CleaningMode } from './report.types.js'

export async function reportRoutes(app: FastifyInstance) {
  /* ------------------------------------------------------------------ */
  /* Report options                                                      */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/options',
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const { datasetId } = request.query as { datasetId?: string }

        const reportTypes = [
          { id: 'VV_MAINTENANCE', name: 'VV Maintenance' },
          { id: 'INACTIVE_CAMERAS', name: 'Inactive Cameras' },
        ]

        const datasets = listDatasets()
        const files = datasetId ? listDataFilesByDataset(datasetId) : []

        return reply.send({ data: { reportTypes, datasets, files } })
      } catch (error) {
        logRouteError(request, error, 'Failed to load report options')
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to load report options'
        return reply.code(500).send({ error: message })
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
        return reply.code(401).send({
          error: 'Authenticated user is required',
        })
      }

      const body = request.body as {
        title?: string
        report_type?: string
        dataset_id?: string
        file_id?: string
        period_from?: string
        period_to?: string
        filters?: Record<string, unknown>
        charts?: string[]
        preview_only?: boolean
        cleaning_mode?: string
      }

      const title = body.title?.trim()
      const reportType = body.report_type?.trim()
      const datasetId = body.dataset_id?.trim()
      const fileId = body.file_id?.trim()
      const previewOnly = body.preview_only === true
      const cleaningMode: CleaningMode =
        body.cleaning_mode === 'RAW' ? 'RAW' : 'CLEAN'

      if (!title) {
        return reply.code(400).send({ error: 'Report title is required' })
      }
      if (!reportType) {
        return reply.code(400).send({ error: 'Report type is required' })
      }
      if (!datasetId) {
        return reply.code(400).send({ error: 'Dataset is required' })
      }
      if (!fileId) {
        return reply.code(400).send({ error: 'Source file is required' })
      }

      const validReportTypes: ReportType[] = [
        'VV_MAINTENANCE',
        'INACTIVE_CAMERAS',
      ]

      if (!validReportTypes.includes(reportType as ReportType)) {
        return reply.code(400).send({
          error: `Unsupported report type: ${reportType}`,
        })
      }

      try {
        const result = buildReport(
          reportType as ReportType,
          datasetId,
          fileId,
          cleaningMode,
        )

        // -------------------------------------------------------------
        // PREVIEW ONLY — return the model but do NOT create a row.
        // -------------------------------------------------------------
        if (previewOnly) {
          return reply.code(200).send({
            data: { report: null, result },
          })
        }

        // Use client-supplied period if present, otherwise fall back to
        // the range computed from the source records.
        const periodStart = body.period_from || result.periodStart || null
        const periodEnd = body.period_to || result.periodEnd || null

        const savedReport = createReport({
          name: title,
          reportType,
          datasetId,
          fileId,
          createdBy: user.sub,
          filters: body.filters || null,
          periodStart,
          periodEnd,
        })

        return reply.code(201).send({
          data: { report: savedReport, result },
        })
      } catch (error) {
        logRouteError(request, error, 'Failed to generate report', {
          reportType,
          datasetId,
          fileId,
          userId: user.sub,
        })
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to generate report'
        return reply.code(500).send({ error: message })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* List reports (paged)                                                */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports',
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const { limit } = request.query as { limit?: string }
        const parsedLimit = limit ? Number(limit) : 50
        const reports = listReports(parsedLimit)
        return reply.send({ data: reports })
      } catch (error) {
        logRouteError(request, error, 'Failed to list reports')
        const message =
          error instanceof Error ? error.message : 'Failed to list reports'
        return reply.code(500).send({ error: message })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Delete a report                                                     */
  /* ------------------------------------------------------------------ */
  app.delete(
    '/api/reports/:reportId',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { reportId } = request.params as { reportId: string }

      try {
        const deleted = deleteReport(reportId)
        if (!deleted) {
          return reply.code(404).send({ error: 'Report not found' })
        }
        return reply.code(204).send()
      } catch (error) {
        logRouteError(request, error, 'Failed to delete report', {
          reportId,
        })
        const message =
          error instanceof Error ? error.message : 'Failed to delete report'
        return reply.code(500).send({ error: message })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Export a saved report (pdf / xlsx / csv)                            */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/:reportId/export/:format',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { reportId, format } = request.params as {
        reportId: string
        format: string
      }

      const normalizedFormat = format.toLowerCase() as ExportFormat

      if (!['pdf', 'xlsx', 'csv'].includes(normalizedFormat)) {
        return reply.code(400).send({
          error: 'Unsupported export format. Use pdf, xlsx, or csv.',
        })
      }

      try {
        const savedReport = getReportById(reportId)

        if (!savedReport) {
          return reply.code(404).send({ error: 'Report not found' })
        }

        if (
          !savedReport.report_type ||
          !savedReport.dataset_id ||
          !savedReport.file_id
        ) {
          return reply.code(400).send({
            error:
              'Saved report is missing report type, dataset, or source file information',
          })
        }

        const report = buildReport(
          savedReport.report_type as ReportType,
          savedReport.dataset_id,
          savedReport.file_id,
          'CLEAN',
        )

        const exportResult = await exportReport(
          { ...report, reportName: savedReport.name },
          normalizedFormat,
        )

        return reply
          .header('Content-Type', exportResult.contentType)
          .header(
            'Content-Disposition',
            `attachment; filename="${exportResult.filename}"`,
          )
          .send(exportResult.buffer)
      } catch (error) {
        logRouteError(request, error, 'Failed to export report')
        const message =
          error instanceof Error ? error.message : 'Failed to export report'
        return reply.code(500).send({ error: message })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Rebuild the model for a saved report                                */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/:reportId/model',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { reportId } = request.params as { reportId: string }

      try {
        const savedReport = getReportById(reportId)

        if (!savedReport) {
          return reply.code(404).send({ error: 'Report not found' })
        }

        if (
          !savedReport.report_type ||
          !savedReport.dataset_id ||
          !savedReport.file_id
        ) {
          return reply.code(400).send({
            error:
              'Saved report is missing report type, dataset, or source file information and cannot be rebuilt',
          })
        }

        const model = buildReport(
          savedReport.report_type as ReportType,
          savedReport.dataset_id,
          savedReport.file_id,
          'CLEAN',
        )

        return reply.send({ data: { report: savedReport, model } })
      } catch (error) {
        logRouteError(request, error, 'Failed to rebuild report model', {
          reportId,
        })
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to rebuild report model'
        return reply.code(500).send({ error: message })
      }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Ad-hoc report build (no save)                                       */
  /*                                                                     */
  /*   GET /api/reports/VV_MAINTENANCE?datasetId=…&fileId=…              */
  /*   GET /api/reports/VV_MAINTENANCE?datasetId=…&fileId=…&cleaningMode=RAW */
  /* ------------------------------------------------------------------ */
  app.get(
    '/api/reports/:reportType',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { reportType } = request.params as { reportType: string }

      const { datasetId, fileId, cleaningMode } = request.query as {
        datasetId?: string
        fileId?: string
        cleaningMode?: string
      }

      if (!datasetId || !fileId) {
        return reply.code(400).send({
          error: 'datasetId and fileId query parameters are required',
        })
      }

      const validReportTypes: ReportType[] = [
        'VV_MAINTENANCE',
        'INACTIVE_CAMERAS',
      ]

      if (!validReportTypes.includes(reportType as ReportType)) {
        return reply.code(400).send({
          error: `Unsupported report type: ${reportType}`,
        })
      }

      try {
        const report = buildReport(
          reportType as ReportType,
          datasetId,
          fileId,
          cleaningMode === 'RAW' ? 'RAW' : 'CLEAN',
        )
        return reply.send({ data: report })
      } catch (error) {
        logRouteError(request, error, 'Failed to build report')
        const message =
          error instanceof Error ? error.message : 'Failed to build report'
        return reply.code(400).send({ error: message })
      }
    },
  )
}

/* -------------------------------------------------------------------- */
/* Error logger                                                          */
/* -------------------------------------------------------------------- */
function logRouteError(
  request: {
    log: {
      error: (object: Record<string, unknown>, message: string) => void
    }
  },
  error: unknown,
  message: string,
  context: Record<string, unknown> = {},
) {
  if (error instanceof Error) {
    request.log.error(
      {
        ...context,
        error: {
          name: error.name,
          message: error.message,
          stack: error.stack,
          ...(error as unknown as Record<string, unknown>),
        },
      },
      message,
    )
    return
  }
  request.log.error({ ...context, error }, message)
}