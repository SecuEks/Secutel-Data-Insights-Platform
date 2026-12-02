// // import { randomUUID } from 'node:crypto'

// // import { db } from '../../db/client.js'

// // export type StoredReport = {
// //   id: string
// //   name: string
// //   description: string | null
// //   report_type: string | null
// //   dataset_id: string | null
// //   file_id: string | null
// //   created_by: string | null
// //   filters: string | null
// //   period_start: string | null
// //   period_end: string | null
// //   version: number
// //   created_at: string
// //   updated_at: string
// //   dataset_name: string | null
// //   source_filename: string | null
// // }

// // export type CreateReportInput = {
// //   name: string
// //   description?: string | null
// //   reportType?: string | null
// //   datasetId?: string | null
// //   fileId?: string | null
// //   createdBy?: string | null
// //   filters?: Record<string, unknown> | null
// //   periodStart?: string | null
// //   periodEnd?: string | null
// // }

// // const SELECT_COLUMNS = `
// //   r.id,
// //   r.name,
// //   r.description,
// //   r.report_type,
// //   r.dataset_id,
// //   r.file_id,
// //   r.created_by,
// //   r.filters,
// //   r.period_start,
// //   r.period_end,
// //   r.version,
// //   r.created_at,
// //   r.updated_at,
// //   d.name AS dataset_name,
// //   df.filename AS source_filename
// // `

// // // ---------------------------------------------------------------------------
// // // List recent reports.
// // //
// // // Joins `datasets` and `data_files` so callers get human-readable names
// // // without a second query.
// // // ---------------------------------------------------------------------------
// // export function listReports(limit: number = 50): StoredReport[] {
// //   const safeLimit =
// //     Number.isFinite(limit) && limit > 0
// //       ? Math.min(Math.floor(limit), 500)
// //       : 50

// //   return db
// //     .prepare(`
// //       SELECT ${SELECT_COLUMNS}
// //       FROM reports r
// //       LEFT JOIN datasets d ON d.id = r.dataset_id
// //       LEFT JOIN data_files df ON df.id = r.file_id
// //       ORDER BY r.created_at DESC
// //       LIMIT ?
// //     `)
// //     .all(safeLimit) as StoredReport[]
// // }

// // // ---------------------------------------------------------------------------
// // // Look up a single report by ID with its dataset / file names joined.
// // //
// // // Used by the export and model routes so they can find a report regardless
// // // of how many exist in the database.
// // // ---------------------------------------------------------------------------
// // export function getReportById(
// //   id: string,
// // ): StoredReport | undefined {
// //   return db
// //     .prepare(`
// //       SELECT ${SELECT_COLUMNS}
// //       FROM reports r
// //       LEFT JOIN datasets d ON d.id = r.dataset_id
// //       LEFT JOIN data_files df ON df.id = r.file_id
// //       WHERE r.id = ?
// //     `)
// //     .get(id) as StoredReport | undefined
// // }

// // export function createReport(input: {
// //   name: string
// //   reportType: string
// //   datasetId: string
// //   fileId: string
// //   secondaryFileId?: string | null
// //   createdBy: string
// //   filters: ReportFilters | null
// //   periodStart: string | null
// //   periodEnd: string | null
// //   cleaningMode: CleaningMode // <-- Add this
// // }) {
// //   const id = randomUUID()
// //   const now = new Date().toISOString()

// //   db.prepare(`
// //     INSERT INTO reports (
// //       id, name, report_type, dataset_id, file_id, created_by,
// //       filters, period_start, period_end, cleaning_mode, created_at, updated_at
// //     ) VALUES (
// //       @id, @name, @reportType, @datasetId, @fileId, @createdBy,
// //       @filters, @periodStart, @periodEnd, @cleaningMode, @createdAt, @updatedAt
// //     )
// //   `).run({
// //     id,
// //     name: input.name,
// //     reportType: input.reportType,
// //     datasetId: input.datasetId,
// //     fileId: input.fileId,
// //     createdBy: input.createdBy,
// //     filters: input.filters ? JSON.stringify(input.filters) : null,
// //     periodStart: input.periodStart,
// //     periodEnd: input.periodEnd,
// //     cleaningMode: input.cleaningMode, // <-- Save it
// //     createdAt: now,
// //     updatedAt: now,
// //   })

// //   return getReportById(id)
// // }

// // export function deleteReport(id: string): boolean {
// //   const result = db
// //     .prepare(`DELETE FROM reports WHERE id = ?`)
// //     .run(id)

// //   return result.changes > 0
// // }

// import { randomUUID } from 'node:crypto'
// import { db } from '../../db/client.js'
// import type { ReportFilters } from './report.types.js'

// export type ReportRecord = {
//   id: string
//   name: string
//   report_type: string
//   dataset_id: string
//   file_id: string | null
//   secondary_file_id: string | null
//   created_by: string
//   filters: string | null
//   period_start: string | null
//   period_end: string | null
//   cleaning_mode: string | null
//   created_at: string
//   updated_at: string
// }

// const SELECT_COLUMNS = `
//   id, name, report_type, dataset_id, file_id, secondary_file_id,
//   created_by, filters, period_start, period_end, cleaning_mode,
//   created_at, updated_at
// `

// export function createReport(input: {
//   name: string
//   reportType: string
//   datasetId: string
//   fileId: string | null
//   secondaryFileId?: string | null
//   createdBy: string
//   filters: ReportFilters | null
//   periodStart: string | null
//   periodEnd: string | null
//   cleaningMode: string
// }) {
//   const id = randomUUID()
//   const now = new Date().toISOString()

//   db.prepare(`
//     INSERT INTO reports (
//       id, name, report_type, dataset_id, file_id, secondary_file_id, created_by,
//       filters, period_start, period_end, cleaning_mode, created_at, updated_at
//     ) VALUES (
//       @id, @name, @reportType, @datasetId, @fileId, @secondaryFileId, @createdBy,
//       @filters, @periodStart, @periodEnd, @cleaningMode, @createdAt, @updatedAt
//     )
//   `).run({
//     id,
//     name: input.name,
//     reportType: input.reportType,
//     datasetId: input.datasetId,
//     fileId: input.fileId,
//     secondaryFileId: input.secondaryFileId ?? null,
//     createdBy: input.createdBy,
//     filters: input.filters ? JSON.stringify(input.filters) : null,
//     periodStart: input.periodStart,
//     periodEnd: input.periodEnd,
//     cleaningMode: input.cleaningMode,
//     createdAt: now,
//     updatedAt: now,
//   })

//   return getReportById(id)
// }

// export function getReportById(id: string): ReportRecord | undefined {
//   return db.prepare(`SELECT ${SELECT_COLUMNS} FROM reports WHERE id = ?`).get(id) as ReportRecord | undefined
// }

// export function listReports(limit = 50): ReportRecord[] {
//   return db.prepare(`SELECT ${SELECT_COLUMNS} FROM reports ORDER BY created_at DESC LIMIT ?`).all(limit) as ReportRecord[]
// }

// export function deleteReport(id: string): boolean {
//   const result = db.prepare(`DELETE FROM reports WHERE id = ?`).run(id)
//   return result.changes > 0
// }

import { randomUUID } from 'node:crypto'
import { db } from '../../db/client.js'
import type { ReportFilters } from './report.types.js'

export type ReportRecord = {
  id: string
  name: string
  report_type: string
  dataset_id: string
  file_id: string | null
  secondary_file_id: string | null
  created_by: string
  filters: string | null
  period_start: string | null
  period_end: string | null
  cleaning_mode: string | null
  report_family_config: string | null
  created_at: string
  updated_at: string
}

const SELECT_COLUMNS = `
  id, name, report_type, dataset_id, file_id, secondary_file_id,
  created_by, filters, period_start, period_end, cleaning_mode, report_family_config,
  created_at, updated_at
`

export async function createReport(input: {
  name: string
  reportType: string
  datasetId: string
  fileId: string | null
  secondaryFileId?: string | null
  createdBy: string
  filters: ReportFilters | null
  periodStart: string | null
  periodEnd: string | null
  cleaningMode: string
  reportFamilyConfig?: unknown | null
}): Promise<ReportRecord | undefined> {
  const id = randomUUID()
  const now = new Date().toISOString()

  await db.prepare(`
    INSERT INTO reports (
      id, name, report_type, dataset_id, file_id, secondary_file_id, created_by,
      filters, period_start, period_end, cleaning_mode, report_family_config, created_at, updated_at
    ) VALUES (
      @id, @name, @reportType, @datasetId, @fileId, @secondaryFileId, @createdBy,
      @filters, @periodStart, @periodEnd, @cleaningMode, @reportFamilyConfig, @createdAt, @updatedAt
    )
  `).run({
    id,
    name: input.name,
    reportType: input.reportType,
    datasetId: input.datasetId,
    fileId: input.fileId,
    secondaryFileId: input.secondaryFileId ?? null,
    createdBy: input.createdBy,
    filters: input.filters ? JSON.stringify(input.filters) : null,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    cleaningMode: input.cleaningMode,
    reportFamilyConfig: input.reportFamilyConfig ? JSON.stringify(input.reportFamilyConfig) : null,
    createdAt: now,
    updatedAt: now,
  })

  return getReportById(id)
}

export async function getReportById(id: string): Promise<ReportRecord | undefined> {
  return db.prepare(`SELECT ${SELECT_COLUMNS} FROM reports WHERE id = ?`).get<ReportRecord>(id)
}

export async function listReports(limit = 50): Promise<ReportRecord[]> {
  return db.prepare(`SELECT ${SELECT_COLUMNS} FROM reports ORDER BY created_at DESC LIMIT ?`).all<ReportRecord>(limit)
}

export async function deleteReport(id: string): Promise<boolean> {
  const r = await db.prepare(`DELETE FROM reports WHERE id = ?`).run(id)
  return r.changes > 0
}