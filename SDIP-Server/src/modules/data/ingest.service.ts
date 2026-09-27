import { randomUUID } from 'node:crypto'

import { profileWorkbook } from '../data-ingestion/file-profiler.service.js'
import { extractWorkbook } from '../data-ingestion/data-extractor.service.js'
import {
  deleteProcessedRecordsForFile,
  insertProcessedRecords,
  markDataFileProcessing,
  markDataFileProcessed,
  markDataFileFailed,
  type InsertProcessedRecordInput,
} from './data.repository.js'

// ---------------------------------------------------------------------------
// Header heuristics — auto-map workbook columns into the standard shape
// that dashboard queries expect. Reports run off raw_data, so this is
// purely for the dashboard/analytics layer.
// ---------------------------------------------------------------------------

const DATE_HEADERS = [
  /time created/i,
  /sensor.*time/i,      // ← add this
  /^date$/i,
  /created at/i,
  /timestamp/i,
  /^datetime$/i,
]

const CATEGORY_HEADERS = [
  /error type/i,
  /^category$/i,
  /^error$/i,
  /^type$/i,
]

const STATUS_HEADERS = [/^status$/i, /^state$/i]

const AGENT_HEADERS = [/owner name/i, /^agent$/i, /^owner$/i]

const TEAM_HEADERS = [/^team$/i]

const DEPARTMENT_HEADERS = [/^department$/i]

const REGION_HEADERS = [/^region$/i, /site name/i, /^site$/i]

const VALUE_HEADERS = [/^value$/i, /^amount$/i]

const QUANTITY_HEADERS = [/^quantity$/i, /^qty$/i, /^count$/i]

function findHeader(
  headers: string[],
  patterns: RegExp[],
): string | null {
  for (const pattern of patterns) {
    const hit = headers.find((h) => pattern.test(h))
    if (hit) return hit
  }
  return null
}

function toStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  const text = String(value).trim()
  return text === '' ? null : text
}

function toNumberOrZero(value: unknown): number {
  if (value === null || value === undefined) return 0
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : 0
}

function toIsoDateOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  if (value instanceof Date) return value.toISOString()
  const text = String(value).trim()
  if (text === '') return null
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString()
  }
  // Store raw if unparseable so nothing is lost.
  return text
}

// ---------------------------------------------------------------------------
// Ingest summary returned to the upload route
// ---------------------------------------------------------------------------

export type IngestSummary = {
  fileId: string
  datasetId: string
  sheets: Array<{
    name: string
    sheetType: string
    rowCount: number
  }>
  selectedSheet: string | null
  rawRowCount: number
  processedRowCount: number
  warnings: string[]
}

// ---------------------------------------------------------------------------
// Main orchestrator
// ---------------------------------------------------------------------------

export async function ingestUploadedFile(params: {
  fileId: string
  datasetId: string
  filePath: string
  originalFilename: string
}): Promise<IngestSummary> {
  const { fileId, datasetId, filePath, originalFilename } = params
  const warnings: string[] = []

  markDataFileProcessing(fileId)

  try {
    const profile = profileWorkbook(filePath, originalFilename)
    const extraction = extractWorkbook(filePath, profile)

    const sheetSummary = profile.sheets.map((s) => ({
      name: s.name,
      sheetType: s.sheetType,
      rowCount: s.rowCount,
    }))

    const dataSheets = extraction.dataSheets

    if (dataSheets.length === 0) {
      markDataFileFailed(
        fileId,
        'No DATA-classified sheet found in the uploaded workbook',
      )
      return {
        fileId,
        datasetId,
        sheets: sheetSummary,
        selectedSheet: null,
        rawRowCount: 0,
        processedRowCount: 0,
        warnings: [
          'No sheet was classified as DATA — nothing was ingested.',
        ],
      }
    }

    // Pick the sheet with the most rows as primary. Multi-sheet
    // workbooks like the VV report (Maintenance + RAW + Report) have
    // exactly one DATA sheet, so this is deterministic in practice.
    const primary = dataSheets.reduce((best, current) =>
      current.rowCount > best.rowCount ? current : best,
    )

    if (dataSheets.length > 1) {
      warnings.push(
        `Multiple DATA sheets detected (${dataSheets
          .map((s) => s.name)
          .join(', ')}). Using "${primary.name}" as the primary source.`,
      )
    }

    const headers = primary.columns

    const dateHeader = findHeader(headers, DATE_HEADERS)
    const categoryHeader = findHeader(headers, CATEGORY_HEADERS)
    const statusHeader = findHeader(headers, STATUS_HEADERS)
    const agentHeader = findHeader(headers, AGENT_HEADERS)
    const teamHeader = findHeader(headers, TEAM_HEADERS)
    const departmentHeader = findHeader(headers, DEPARTMENT_HEADERS)
    const regionHeader = findHeader(headers, REGION_HEADERS)
    const valueHeader = findHeader(headers, VALUE_HEADERS)
    const quantityHeader = findHeader(headers, QUANTITY_HEADERS)

    const now = new Date().toISOString()

    const records: InsertProcessedRecordInput[] = primary.rows.map(
      (row, index) => ({
        id: randomUUID(),
        datasetId,
        sourceFileId: fileId,
        // Header occupies sheet row 1; data starts at row 2.
        sourceRowNumber: index + 2,
        recordDate: dateHeader
          ? toIsoDateOrNull(row[dateHeader])
          : null,
        agent: agentHeader ? toStringOrNull(row[agentHeader]) : null,
        team: teamHeader ? toStringOrNull(row[teamHeader]) : null,
        department: departmentHeader
          ? toStringOrNull(row[departmentHeader])
          : null,
        region: regionHeader
          ? toStringOrNull(row[regionHeader])
          : null,
        status: statusHeader
          ? toStringOrNull(row[statusHeader])
          : null,
        category: categoryHeader
          ? toStringOrNull(row[categoryHeader])
          : null,
        value: valueHeader ? toNumberOrZero(row[valueHeader]) : 0,
        quantity: quantityHeader
          ? toNumberOrZero(row[quantityHeader])
          : 0,
        rawData: JSON.stringify(row),
        createdAt: now,
      }),
    )

    // Idempotency: remove any rows from a prior ingest of the same
    // file so re-uploads don't double-count.
    deleteProcessedRecordsForFile(fileId)

    const inserted = insertProcessedRecords(records)

    markDataFileProcessed(fileId, inserted)

    return {
      fileId,
      datasetId,
      sheets: sheetSummary,
      selectedSheet: primary.name,
      rawRowCount: primary.rowCount,
      processedRowCount: inserted,
      warnings,
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Ingest failed'
    markDataFileFailed(fileId, message)
    throw error
  }
}