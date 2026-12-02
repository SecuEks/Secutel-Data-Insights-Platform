import XLSX from 'xlsx'

import {
  parseWorksheetRows,
  type FileProfile,
  type ProfileSheet,
} from './file-profiler.service.js'

export type ExtractedSheet = {
  name: string
  headerRowNumber: number
  sheetType: ProfileSheet['sheetType']
  rowCount: number
  columns: string[]
  rows: Record<string, unknown>[]
}

export type ExtractedWorkbook = {
  filename: string
  fileType: string
  sheets: ExtractedSheet[]
  dataSheets: ExtractedSheet[]
  pivotSheets: ExtractedSheet[]
  informationSheets: ExtractedSheet[]
  summarySheets: ExtractedSheet[] // <-- Added this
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
      headerRowNumber: profileSheet.headerRowNumber,
      sheetType: profileSheet.sheetType,
      rowCount: 0,
      columns: [],
      rows: [],
    }
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[][]>(
    worksheet,
    { header: 1, defval: null, blankrows: false },
  )
  const parsed = parseWorksheetRows(rawRows)

  const columns =
    parsed.rows.length > 0
      ? Object.keys(parsed.rows[0] ?? {})
      : profileSheet.columns.map(
          (column) => column.name,
        )

  return {
    name: profileSheet.name,
    headerRowNumber: parsed.headerRowNumber,
    sheetType: profileSheet.sheetType,
    rowCount: parsed.rows.length,
    columns,
    rows: parsed.rows,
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
    sheets: extractedSheets,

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