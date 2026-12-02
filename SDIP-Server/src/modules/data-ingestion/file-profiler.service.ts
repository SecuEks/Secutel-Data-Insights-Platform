import path from 'node:path'
import XLSX from 'xlsx'

export type ProfileColumn = {
  name: string
  dataType: 'string' | 'number' | 'date' | 'boolean' | 'empty' | 'mixed'
  totalValues: number
  emptyValues: number
  uniqueValues: number
  sampleValues: unknown[]
}

export type ProfileSheet = {
  name: string
  headerRowNumber: number
  sheetType:
    | 'DATA'
    | 'SUMMARY'
    | 'PIVOT'
    | 'INFORMATION'
    | 'EMPTY'
    | 'UNKNOWN'
  rowCount: number
  columnCount: number
  columns: ProfileColumn[]
}

export type FileProfile = {
  filename: string
  fileType: string
  sheets: ProfileSheet[]
}

function detectDataType(
  values: unknown[],
): ProfileColumn['dataType'] {
  const nonEmpty = values.filter(
    (value) =>
      value !== null &&
      value !== undefined &&
      value !== '',
  )

  if (nonEmpty.length === 0) {
    return 'empty'
  }

  const types = new Set(
    nonEmpty.map((value) => {
      if (typeof value === 'boolean') return 'boolean'
      if (typeof value === 'number') return 'number'

      if (value instanceof Date) return 'date'

      return 'string'
    }),
  )

  if (types.size === 1) {
    return [...types][0] as ProfileColumn['dataType']
  }

  return 'mixed'
}

function profileRows(
  rows: Record<string, unknown>[],
): ProfileColumn[] {
  if (rows.length === 0) {
    return []
  }

  const firstRow = rows[0]

  if (!firstRow) {
    return []
  }

  const columnNames = Object.keys(firstRow)

  return columnNames.map((name) => {
    const values = rows.map((row) => row[name])

    const nonEmpty = values.filter(
      (value) =>
        value !== null &&
        value !== undefined &&
        value !== '',
    )

    const uniqueValues = new Set(
      nonEmpty.map((value) => String(value)),
    )

    return {
      name,
      dataType: detectDataType(values),
      totalValues: values.length,
      emptyValues: values.length - nonEmpty.length,
      uniqueValues: uniqueValues.size,
      sampleValues: nonEmpty.slice(0, 5),
    }
  })
}

function isMeaningfulValue(value: unknown): boolean {
  return (
    value !== null &&
    value !== undefined &&
    String(value).trim() !== ''
  )
}

export type ParsedWorksheet = {
  headerRowNumber: number
  rows: Record<string, unknown>[]
}

function isMetadataRow(row: unknown[]): boolean {
  return /(?:^|\s)(?:creation date|description|owner)\s*:/i.test(
    row.filter(isMeaningfulValue).map(String).join(' '),
  )
}

function detectHeaderRow(rows: unknown[][]): number {
  const searchLimit = Math.min(rows.length, 20)

  let bestIndex = -1
  let bestScore = -1

  for (let index = 0; index < searchLimit; index += 1) {
    const row = rows[index] ?? []

    const nonEmptyValues = row.filter(
      isMeaningfulValue,
    )

    if (nonEmptyValues.length === 0) {
      continue
    }
    if (isMetadataRow(row)) continue

    const stringValues = nonEmptyValues.filter(
      (value) => typeof value === 'string',
    )

    const nextRow = rows[index + 1] ?? []

    const nextRowNonEmptyCount =
      nextRow.filter(isMeaningfulValue).length

    const score =
      nonEmptyValues.length * 10 +
      stringValues.length * 2 +
      Math.min(
        nextRowNonEmptyCount,
        nonEmptyValues.length,
      ) +
      new Set(stringValues.map((value) => String(value).trim().toLowerCase())).size

    if (score > bestScore) {
      bestScore = score
      bestIndex = index
    }
  }

  return bestIndex >= 0 ? bestIndex : 0
}

export function parseWorksheetRows(rawRows: unknown[][]): ParsedWorksheet {
  if (rawRows.length === 0) return { headerRowNumber: 1, rows: [] }

  const headerIndex = detectHeaderRow(rawRows)
  const headerRow = rawRows[headerIndex] ?? []
  const dataRows = rawRows
    .slice(headerIndex + 1)
    .filter((row) =>
      row.some(isMeaningfulValue),
    )
  let lastColumnIndex = -1
  for (const row of [headerRow, ...dataRows]) {
    row.forEach((value, index) => {
      if (isMeaningfulValue(value)) lastColumnIndex = Math.max(lastColumnIndex, index)
    })
  }
  if (lastColumnIndex < 0) return { headerRowNumber: headerIndex + 1, rows: [] }

  const usedHeaders = new Map<string, number>()
  const headers = Array.from({ length: lastColumnIndex + 1 }, (_, index) => {
    const base = String(headerRow[index] ?? '').trim() || `Column ${index + 1}`
    const count = (usedHeaders.get(base) ?? 0) + 1
    usedHeaders.set(base, count)
    return count === 1 ? base : `${base} (${count})`
  })

  return {
    headerRowNumber: headerIndex + 1,
    rows: dataRows.map((row) =>
      Object.fromEntries(
        headers.map((header, index) => [header, row[index] ?? null]),
      ),
    ),
  }
}

function classifySheet(
  rows: Record<string, unknown>[],
  columns: ProfileColumn[],
): ProfileSheet['sheetType'] {
  if (rows.length === 0 || columns.length === 0) {
    return 'EMPTY'
  }

  const columnNames = columns.map((column) =>
    column.name.toLowerCase(),
  )

  const hasPivotColumns =
    columnNames.some(
      (name) => name === 'row labels',
    ) &&
    columnNames.some((name) =>
      name.startsWith('count of'),
    )

  if (hasPivotColumns) {
    return 'PIVOT'
  }

  const hasInformationColumn =
    columnNames.some((name) =>
      name.includes('important detail'),
    )

  if (hasInformationColumn) {
    return 'INFORMATION'
  }

  if (
    rows.length <= 50 &&
    columns.length <= 10
  ) {
    return 'SUMMARY'
  }

  if (
  rows.length > 50 &&
  columns.length >= 2
) {
  return 'DATA'
}

if (
  rows.length > 50 &&
  columns.length === 1
) {
  return 'DATA'
}

return 'UNKNOWN'
}

export function profileWorkbook(
  filePath: string,
  originalFilename?: string,
): FileProfile {
  const workbook = XLSX.readFile(filePath, {
    cellDates: true,
  })

  const filename =
    originalFilename ?? path.basename(filePath)

  const extension = path
    .extname(filename)
    .toLowerCase()
    .replace('.', '')

  const sheets: ProfileSheet[] =
    workbook.SheetNames.map(
      (sheetName) => {
        const worksheet =
          workbook.Sheets[sheetName]

        if (!worksheet) {
          return {
            name: sheetName,
            headerRowNumber: 1,
            sheetType: 'EMPTY',
            rowCount: 0,
            columnCount: 0,
            columns: [],
          }
        }

        const rawRows =
          XLSX.utils.sheet_to_json<unknown[]>(
            worksheet,
            {
              header: 1,
              defval: null,
              blankrows: false,
            },
          )

        const parsed = parseWorksheetRows(rawRows)
        const rows = parsed.rows

        const columns =
          profileRows(rows)

        return {
          name: sheetName,
          headerRowNumber: parsed.headerRowNumber,
          sheetType: classifySheet(
            rows,
            columns,
          ),
          rowCount: rows.length,
          columnCount: columns.length,
          columns,
        }
      },
    )

  return {
    filename,
    fileType: extension,
    sheets,
  }
}