import type { ExtractedSheet } from './data-extractor.service.js'

export type ProcessedRecord = {
  sourceSheet: string
  sourceRowNumber: number

  number: string | null
  ownerName: string | null
  siteName: string | null
  unitName: string | null
  deviceName: string | null
  errorType: string | null
  status: string | null

  timeCreated: string | null
  userCreated: string | null
  timeOpened: string | null
  userOpened: string | null
  timeResolved: string | null
  userResolved: string | null
}

function normalizeErrorType(value: unknown): string | null {
  const cleaned = cleanString(value)

  if (!cleaned) {
    return null
  }

  if (cleaned.includes('CellTower location error')) {
    return 'CellTower location error'
  }

  if (cleaned.includes('CellTower tower')) {
    return 'CellTower tower'
  }

  if (cleaned.includes('NoKeySiteRules Error reading camera')) {
    return 'NoKeySiteRules Error reading camera'
  }

  if (
    cleaned.includes(
      'NoKeySiteRules: Invalid businesshours parameters',
    )
  ) {
    return 'NoKeySiteRules: Invalid businesshours parameters'
  }

  if (
    cleaned.includes(
      'NoKeySiteRules: Invalid number of snapshots',
    )
  ) {
    return 'NoKeySiteRules: Invalid number of snapshots'
  }

  if (cleaned.startsWith('Not configured ibutton')) {
    return 'Not configured ibutton'
  }

  if (cleaned.startsWith('Not loaded ibutton')) {
    return 'Not loaded ibutton'
  }

  if (
    cleaned.includes(
      'Invalid ATMProtector device combination',
    )
  ) {
    return 'Invalid ATMProtector device combination'
  }

  if (
    cleaned.includes(
      'ATMProtector configuration incomplete',
    )
  ) {
    return 'ATMProtector configuration incomplete'
  }

  if (
    cleaned.includes(
      'ATMProtector Partition not configured',
    )
  ) {
    return 'ATMProtector Partition not configured'
  }

  if (
    cleaned.startsWith('Network') &&
    cleaned.includes('Error: RegistrationDenied')
  ) {
    return 'Network  Error'
  }

  if (cleaned.includes('ICCID')) {
  return 'ICCID'
}

  return cleaned
}

function cleanString(
  value: unknown,
): string | null {
  if (
    value === null ||
    value === undefined
  ) {
    return null
  }

  const cleaned = String(value).trim()

  return cleaned === '' ? null : cleaned
}

function cleanNumber(
  value: unknown,
): string | null {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return null
  }

  return String(value).trim()
}

export function transformMaintenanceSheet(
  sheet: ExtractedSheet,
): ProcessedRecord[] {
  return sheet.rows.map(
    (row, index) => ({
      sourceSheet: sheet.name,

      sourceRowNumber: index + 2,

      number: cleanNumber(
        row['Number'],
      ),

      ownerName: cleanString(
        row['Owner Name'],
      ),

      siteName: cleanString(
        row['Site Name'],
      ),

      unitName: cleanString(
        row['Unit Name'],
      ),

      deviceName: cleanString(
        row['Device Name'],
      ),

      errorType: normalizeErrorType(
        row['Error Type'],
      ),

      status: cleanString(
        row['Status'],
      ),

      timeCreated: cleanString(
        row['Time Created'],
      ),

      userCreated: cleanString(
        row['User Created'],
      ),

      timeOpened: cleanString(
        row['Time Opened'],
      ),

      userOpened: cleanString(
        row['User Opened'],
      ),

      timeResolved: cleanString(
        row['Time Resolved'],
      ),

      userResolved: cleanString(
        row['User Resolved'],
      ),
    }),
  )
}

export function toDatabaseRecord(
  record: ProcessedRecord,
) {
  return {
    recordDate:
      record.timeCreated,

    status:
      record.status,

    category:
      record.errorType,

    rawData: {
      sourceSheet:
        record.sourceSheet,

      sourceRowNumber:
        record.sourceRowNumber,

      number:
        record.number,

      ownerName:
        record.ownerName,

      siteName:
        record.siteName,

      unitName:
        record.unitName,

      deviceName:
        record.deviceName,

      errorType:
        record.errorType,

      status:
        record.status,

      timeCreated:
        record.timeCreated,

      userCreated:
        record.userCreated,

      timeOpened:
        record.timeOpened,

      userOpened:
        record.userOpened,

      timeResolved:
        record.timeResolved,

      userResolved:
        record.userResolved,
    },
  }
}