import { randomUUID } from 'node:crypto'

import { db } from '../../db/client.js'

export type StoredReport = {
  id: string
  name: string
  description: string | null
  report_type: string | null
  dataset_id: string | null
  file_id: string | null
  created_by: string | null
  filters: string | null
  period_start: string | null
  period_end: string | null
  version: number
  created_at: string
  updated_at: string
}

export type CreateReportInput = {
  name: string
  description?: string | null
  reportType?: string | null
  datasetId?: string | null
  fileId?: string | null
  createdBy?: string | null
  filters?: Record<string, unknown> | null
  periodStart?: string | null
  periodEnd?: string | null
}

const SELECT_COLUMNS = `
  id,
  name,
  description,
  report_type,
  dataset_id,
  file_id,
  created_by,
  filters,
  period_start,
  period_end,
  version,
  created_at,
  updated_at
`

// ---------------------------------------------------------------------------
// List recent reports.
//
// `limit` is validated and clamped to [1, 500]. Anything missing/invalid
// falls back to 50 — the historical default.
// ---------------------------------------------------------------------------
export function listReports(limit: number = 50): StoredReport[] {
  const safeLimit =
    Number.isFinite(limit) && limit > 0
      ? Math.min(Math.floor(limit), 500)
      : 50

  return db
    .prepare(`
      SELECT ${SELECT_COLUMNS}
      FROM reports
      ORDER BY created_at DESC
      LIMIT ?
    `)
    .all(safeLimit) as StoredReport[]
}

// ---------------------------------------------------------------------------
// Look up a single report by ID.
//
// Used by the export and model routes so that they can find a report
// regardless of how many exist in the database. `listReports()` is a
// paged view and must not be relied on for point lookups.
// ---------------------------------------------------------------------------
export function getReportById(
  id: string,
): StoredReport | undefined {
  return db
    .prepare(`
      SELECT ${SELECT_COLUMNS}
      FROM reports
      WHERE id = ?
    `)
    .get(id) as StoredReport | undefined
}

export function createReport(
  input: CreateReportInput,
): StoredReport | undefined {
  const id = randomUUID()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO reports (
      id,
      name,
      description,
      report_type,
      dataset_id,
      file_id,
      created_by,
      filters,
      period_start,
      period_end,
      version,
      created_at,
      updated_at
    )
    VALUES (
      @id,
      @name,
      @description,
      @reportType,
      @datasetId,
      @fileId,
      @createdBy,
      @filters,
      @periodStart,
      @periodEnd,
      1,
      @createdAt,
      @updatedAt
    )
  `).run({
    id,
    name: input.name,
    description: input.description ?? null,
    reportType: input.reportType ?? null,
    datasetId: input.datasetId ?? null,
    fileId: input.fileId ?? null,
    createdBy: input.createdBy ?? null,
    filters: input.filters
      ? JSON.stringify(input.filters)
      : null,
    periodStart: input.periodStart ?? null,
    periodEnd: input.periodEnd ?? null,
    createdAt: now,
    updatedAt: now,
  })

  return getReportById(id)
}

export function deleteReport(id: string): boolean {
  const result = db
    .prepare(`DELETE FROM reports WHERE id = ?`)
    .run(id)

  return result.changes > 0
}