import XLSX from 'xlsx'

import {
  type FileProfile,
  type ProfileSheet,
} from './file-profiler.service.js'

export type ExtractedSheet = {
  name: string
  sheetType: ProfileSheet['sheetType']
  rowCount: number
  columns: string[]
  rows: Record<string, unknown>[]
}

export type ExtractedWorkbook = {
  filename: string
  fileType: string
  dataSheets: ExtractedSheet[]
  pivotSheets: ExtractedSheet[]
  informationSheets: ExtractedSheet[]
  summarySheets: ExtractedSheet[] // <-- Added this
}

function isMeaningfulValue(value: unknown): boolean {
  return (
    value !== null &&
    value !== undefined &&
    String(value).trim() !== ''
  )
}

function extractSheetRows(
  worksheet: XLSX.WorkSheet,
): Record<string, unknown>[] {
  const rawRows = XLSX.utils.sheet_to_json<unknown[][]>(
    worksheet,
    { header: 1, defval: null },
  )

  if (rawRows.length === 0) return []

  let headerIndex = -1
  let bestScore = -1

  for (let index = 0; index < Math.min(rawRows.length, 20); index += 1) {
    const row = rawRows[index] ?? []
    const nonEmptyValues = row.filter(isMeaningfulValue)

    if (nonEmptyValues.length === 0) continue

    // SKIP METADATA ROWS (Creation Date, Owner, Description)
    const rowText = row.join(' ').toLowerCase()
    if (
      rowText.includes('creation date') ||
      rowText.includes('description:') ||
      rowText.includes('owner:')
    ) {
      continue
    }

    const stringValues = nonEmptyValues.filter((value) => typeof value === 'string')
    const nextRow = rawRows[index + 1] ?? []
    const nextRowNonEmptyCount = nextRow.filter(isMeaningfulValue).length

    // Boost score if the row contains common header keywords
    let keywordBoost = 0
    if (rowText.includes('report') || rowText.includes('number') || rowText.includes('count')) {
      keywordBoost = 50
    }

    const score =
      nonEmptyValues.length * 10 +
      stringValues.length * 2 +
      Math.min(nextRowNonEmptyCount, nonEmptyValues.length) +
      keywordBoost

    if (score > bestScore) {
      bestScore = score
      headerIndex = index
    }
  }

  if (headerIndex === -1) return []

  const headerRow = rawRows[headerIndex] ?? []
  const headers = headerRow.map((value, index) => {
    const header = String(value ?? '').trim()
    return header || `Column ${index + 1}`
  })

  return rawRows
    .slice(headerIndex + 1)
    .filter((row) => row.some(isMeaningfulValue))
    .map((row) =>
      Object.fromEntries(
        headers.map((header, index) => [
          header,
          row[index] ?? null,
        ]),
      ),
    )
}

function extractSheet(
  workbook: XLSX.WorkBook,
  profileSheet: ProfileSheet,
): ExtractedSheet {
  const worksheet =
    workbook.Sheets[profileSheet.name]

  if (!worksheet) {
    return {
      name: profileSheet.name,
      sheetType: profileSheet.sheetType,
      rowCount: 0,
      columns: [],
      rows: [],
    }
  }

  const rows =
    extractSheetRows(worksheet)

  const columns =
    rows.length > 0
      ? Object.keys(rows[0] ?? {})
      : profileSheet.columns.map(
          (column) => column.name,
        )

  return {
    name: profileSheet.name,
    sheetType: profileSheet.sheetType,
    rowCount: rows.length,
    columns,
    rows,
  }
}

export function extractWorkbook(
  filePath: string,
  profile: FileProfile,
): ExtractedWorkbook {
  const workbook =
    XLSX.readFile(filePath, {
      cellDates: true,
    })

  const extractedSheets =
    profile.sheets.map(
      (profileSheet) =>
        extractSheet(
          workbook,
          profileSheet,
        ),
    )

  return {
    filename: profile.filename,
    fileType: profile.fileType,

    dataSheets:
      extractedSheets.filter(
        (sheet) =>
          sheet.sheetType === 'DATA',
      ),

    pivotSheets:
      extractedSheets.filter(
        (sheet) =>
          sheet.sheetType === 'PIVOT',
      ),

    informationSheets:
      extractedSheets.filter(
        (sheet) =>
          sheet.sheetType === 'INFORMATION',
      ),

    summarySheets: // <-- Added this block
      extractedSheets.filter(
        (sheet) =>
          sheet.sheetType === 'SUMMARY',
      ),
  }
}