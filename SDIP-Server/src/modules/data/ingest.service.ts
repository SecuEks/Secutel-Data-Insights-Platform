import { randomUUID } from 'node:crypto'
import { profileWorkbook } from '../data-ingestion/file-profiler.service.js'
import { extractWorkbook } from '../data-ingestion/data-extractor.service.js'
import {
  replaceProcessedRecords,
  markDataFileProcessing,
  markDataFileProcessed,
  markDataFileFailed,
  type InsertProcessedRecordInput,
} from './data.repository.js'

const DATE_HEADERS = [/time[\s_\-.]*created/i, /sensor[\s_\-.]*time/i, /^date$/i, /created[\s_\-.]*at/i, /^timestamp$/i, /^datetime$/i]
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

  markDataFileProcessing(fileId)

  try {
    const profile = profileWorkbook(filePath, originalFilename)
    const extraction = extractWorkbook(filePath, profile)

    const sheetSummary = profile.sheets.map((s) => ({ name: s.name, sheetType: s.sheetType, rowCount: s.rowCount }))
    
    let dataSheets = extraction.dataSheets

    // FORCE CONFIGURATION ERRORS TO USE "All Live Devices Summary"
    if (datasetId === 'ds-configuration-errors') {
      const allSheets = [
        ...(extraction.dataSheets || []),
        ...(extraction.summarySheets || []),
        ...(extraction.pivotSheets || []),
        ...(extraction.informationSheets || []),
      ]
      
      const targetSheet = allSheets.find((s: any) => /all live devices summary/i.test(s.name))
      
      if (targetSheet) {
        dataSheets = [targetSheet]
        warnings.push(`Custom Rule: Using "${targetSheet.name}" for Configuration Errors.`)
      }
    }

    if (dataSheets.length === 0) {
      const fallbackSheets = extraction.summarySheets?.filter((s) => s.rowCount >= 5 && Array.isArray(s.columns) && s.columns.length > 0) || []
      if (fallbackSheets.length > 0) {
        dataSheets = fallbackSheets
        warnings.push(`Fallback: Using "${fallbackSheets[0]?.name}".`)
      }
    }

    if (dataSheets.length === 0) {
      markDataFileFailed(fileId, 'No usable sheet found.')
      return { fileId, datasetId, sheets: sheetSummary, selectedSheet: null, rawRowCount: 0, processedRowCount: 0, warnings: ['No sheet had enough rows.'] }
    }

    const primary = dataSheets.reduce((best, current) => current.rowCount > best.rowCount ? current : best)

    const headers = primary.columns
    const dateHeader = findHeader(headers, DATE_HEADERS)
    const categoryHeader = findHeader(headers, CATEGORY_HEADERS)
    const statusHeader = findHeader(headers, STATUS_HEADERS)
    const ownerHeader = findHeader(headers, OWNER_HEADERS)
    const agentHeader = findHeader(headers, AGENT_HEADERS)
    const teamHeader = findHeader(headers, TEAM_HEADERS)
    const departmentHeader = findHeader(headers, DEPARTMENT_HEADERS)
    const regionHeader = findHeader(headers, REGION_HEADERS)
    const valueHeader = findHeader(headers, VALUE_HEADERS)
    const quantityHeader = findHeader(headers, QUANTITY_HEADERS)

    const unmatched: string[] = []
    for (const [key, hit] of Object.entries({ date: dateHeader, category: categoryHeader, status: statusHeader, owner: ownerHeader, agent: agentHeader, team: teamHeader, department: departmentHeader, region: regionHeader, value: valueHeader, quantity: quantityHeader })) {
      if (!hit) unmatched.push(key)
    }
    if (unmatched.length > 0) {
      warnings.push(`Missing columns: ${unmatched.join(', ')}. Available: ${headers.join(', ')}`)
    }

    const now = new Date().toISOString()

    const records: InsertProcessedRecordInput[] = primary.rows.map((row, index) => ({
      id: randomUUID(),
      datasetId,
      sourceFileId: fileId,
      sourceRowNumber: index + 2,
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
      rawData: JSON.stringify(row),
      createdAt: now,
    }))

    const inserted = replaceProcessedRecords(fileId, records)
    markDataFileProcessed(fileId, inserted, warnings)

    return {
      fileId, datasetId, sheets: sheetSummary, selectedSheet: primary.name,
      rawRowCount: primary.rowCount, processedRowCount: inserted, warnings,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ingest failed'
    markDataFileFailed(fileId, message)
    throw error
  }
}