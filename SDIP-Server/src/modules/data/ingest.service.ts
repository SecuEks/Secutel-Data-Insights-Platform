import { randomUUID } from 'node:crypto'
import { getDatasetById } from '../../db/repositories/dataset.repository.js'
import { profileWorkbook } from '../data-ingestion/file-profiler.service.js'
import { extractWorkbook } from '../data-ingestion/data-extractor.service.js'
import {
  replaceProcessedRecords,
  markDataFileProcessing,
  markDataFileProcessed,
  markDataFileFailed,
  type InsertProcessedRecordInput,
} from './data.repository.js'

const DATE_HEADERS = [/time[\s_\-.]*created/i, /sensor[\s_\-.]*(?:alarm[\s_\-.]*)?time/i, /time[\s_\-.]*opened/i, /^date$/i, /created[\s_\-.]*at/i, /^timestamp$/i, /^datetime$/i]
const CATEGORY_HEADERS = [/error[\s_\-.]*type/i, /^category$/i, /^error$/i, /^type$/i, /^reason$/i, /row[\s_\-.]*labels/i, /^report$/i]
const STATUS_HEADERS = [/^status$/i, /^state$/i]
const OWNER_HEADERS = [/owner[\s_\-.]*name/i, /^owner$/i]
const AGENT_HEADERS = [/^agent$/i, /agent[\s_\-.]*name/i, /user[\s_\-.]*created/i, /user[\s_\-.]*opened/i]
const TEAM_HEADERS = [/^team$/i]
const DEPARTMENT_HEADERS = [/^department$/i]
const REGION_HEADERS = [/^region$/i, /site[\s_\-.]*name/i, /^site$/i]
const VALUE_HEADERS = [/^value$/i, /^amount$/i, /number[\s_\-.]*of[\s_\-.]*records/i]
const QUANTITY_HEADERS = [/^quantity$/i, /^qty$/i, /^count$/i]

function normalizeHeaderForMatch(header: string): string {
  return String(header).replace(/[\s_\-.]+/g, ' ').trim().toLowerCase()
}

function findHeader(headers: string[], patterns: RegExp[]): string | null {
  const normalized = headers.map((h) => ({ original: h, normal: normalizeHeaderForMatch(h) }))
  for (const pattern of patterns) {
    const rawHit = headers.find((h) => pattern.test(h))
    if (rawHit) return rawHit
    const normHit = normalized.find((h) => pattern.test(h.normal))
    if (normHit) return normHit.original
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
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return value.toISOString()
  const text = String(value).trim()
  if (text === '') return null
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  return text
}

export type IngestSummary = {
  fileId: string
  datasetId: string
  sheets: Array<{ name: string; sheetType: string; rowCount: number }>
  selectedSheet: string | null
  rawRowCount: number
  processedRowCount: number
  warnings: string[]
}

export async function ingestUploadedFile(params: {
  fileId: string
  datasetId: string
  filePath: string
  originalFilename: string
}): Promise<IngestSummary> {
  const { fileId, datasetId, filePath, originalFilename } = params
  const warnings: string[] = []

  await markDataFileProcessing(fileId)

  try {
    const profile = profileWorkbook(filePath, originalFilename)
    const extraction = extractWorkbook(filePath, profile)

    const sheetSummary = profile.sheets.map((s) => ({ name: s.name, sheetType: s.sheetType, rowCount: s.rowCount }))
    const dataSheets = extraction.sheets.filter((sheet) =>
      sheet.rows.length > 0 &&
      sheet.columns.length > 0 &&
      sheet.sheetType !== 'PIVOT' &&
      sheet.sheetType !== 'INFORMATION' &&
      sheet.sheetType !== 'EMPTY',
    )

    if (dataSheets.length === 0) {
      await markDataFileFailed(fileId, 'No usable sheet found.')
      return { fileId, datasetId, sheets: sheetSummary, selectedSheet: null, rawRowCount: 0, processedRowCount: 0, warnings: ['No sheet had enough rows.'] }
    }

    const dataset = await getDatasetById(datasetId)
    const expectedColumns = dataset?.expectedColumns ?? []
    if (expectedColumns.length > 0) {
      const actualColumns = new Set(dataSheets.flatMap((sheet) => sheet.columns))
      const missingColumns = expectedColumns.filter((column) => !actualColumns.has(column))
      if (missingColumns.length > 0) {
        const message = `Uploaded file is missing configured column${missingColumns.length === 1 ? '' : 's'}: ${missingColumns.join(', ')}`
        await markDataFileFailed(fileId, message)
        return {
          fileId,
          datasetId,
          sheets: sheetSummary,
          selectedSheet: null,
          rawRowCount: dataSheets.reduce((total, sheet) => total + sheet.rowCount, 0),
          processedRowCount: 0,
          warnings: [message],
        }
      }
    }

    const primary = dataSheets.reduce((best, current) => current.rowCount > best.rowCount ? current : best)

    const now = new Date().toISOString()

    const records: InsertProcessedRecordInput[] = dataSheets.flatMap((sheet) => {
      const dateHeader = findHeader(sheet.columns, DATE_HEADERS)
      const categoryHeader = findHeader(sheet.columns, CATEGORY_HEADERS)
      const statusHeader = findHeader(sheet.columns, STATUS_HEADERS)
      const ownerHeader = findHeader(sheet.columns, OWNER_HEADERS)
      const agentHeader = findHeader(sheet.columns, AGENT_HEADERS)
      const teamHeader = findHeader(sheet.columns, TEAM_HEADERS)
      const departmentHeader = findHeader(sheet.columns, DEPARTMENT_HEADERS)
      const regionHeader = findHeader(sheet.columns, REGION_HEADERS)
      const valueHeader = findHeader(sheet.columns, VALUE_HEADERS)
      const quantityHeader = findHeader(sheet.columns, QUANTITY_HEADERS)

      return sheet.rows.map((row, index) => {
        const sourceRowNumber = sheet.headerRowNumber + index + 1
        return {
          id: randomUUID(),
          datasetId,
          sourceFileId: fileId,
          sourceRowNumber,
          recordDate: dateHeader ? toIsoDateOrNull(row[dateHeader]) : null,
          agent: agentHeader ? toStringOrNull(row[agentHeader]) : null,
          team: teamHeader ? toStringOrNull(row[teamHeader]) : null,
          department: departmentHeader ? toStringOrNull(row[departmentHeader]) : null,
          region: regionHeader ? toStringOrNull(row[regionHeader]) : null,
          owner: ownerHeader ? toStringOrNull(row[ownerHeader]) : null,
          status: statusHeader ? toStringOrNull(row[statusHeader]) : null,
          category: categoryHeader ? toStringOrNull(row[categoryHeader]) : null,
          value: valueHeader ? toNumberOrZero(row[valueHeader]) : 0,
          quantity: quantityHeader ? toNumberOrZero(row[quantityHeader]) : 0,
          rawData: JSON.stringify({ ...row, sourceSheet: sheet.name, sourceRowNumber }),
          createdAt: now,
        }
      })
    })

    const inserted = await replaceProcessedRecords(fileId, records)
    await markDataFileProcessed(fileId, inserted, warnings)

    return {
      fileId, datasetId, sheets: sheetSummary, selectedSheet: primary.name,
      rawRowCount: dataSheets.reduce((total, sheet) => total + sheet.rowCount, 0),
      processedRowCount: inserted, warnings,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ingest failed'
    await markDataFileFailed(fileId, message)
    throw error
  }
}