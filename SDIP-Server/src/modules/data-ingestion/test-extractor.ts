import { profileWorkbook } from './file-profiler.service.js'
import { extractWorkbook } from './data-extractor.service.js'
import { transformMaintenanceSheet } from './data-transformer.service.js'
import { buildMaintenanceAnalytics } from './analytics-builder.service.js'
import { toDatabaseRecord } from './data-transformer.service.js'

const filePath =
  'C:\\Users\\Xolile Nxiweni\\Downloads\\Secutel Data Insight Platform\\SDIP-Server\\data\\uploads\\27e279ee-6668-4d58-9ced-cd64bbd43401-VV_Maintenance_Report_cleaned.xlsx'

const profile = profileWorkbook(filePath)

const extracted = extractWorkbook(
  filePath,
  profile,
)

const maintenanceSheet =
  extracted.dataSheets.find(
    (sheet) => sheet.name === 'Maintenance',
  )

if (!maintenanceSheet) {
  throw new Error(
    'Maintenance sheet was not found',
  )
}

const processed =
  transformMaintenanceSheet(
    maintenanceSheet,
  )

  const analytics =
  buildMaintenanceAnalytics(
    processed,
  )

if (!processed[0]) {
  throw new Error('Expected at least one processed record')
}

const databaseRecord = toDatabaseRecord(
  processed[0],
)

console.log(
  JSON.stringify(
    {
      databaseRecord,
    },
    null,
    2,
  ),
)

  

console.log(
  JSON.stringify(
    {
      totalRecords:
        analytics.totalRecords,

      topErrorTypes:
        analytics.byErrorType.slice(0, 10),

      topOwners:
        analytics.byOwner.slice(0, 10),

      statuses:
        analytics.byStatus,
    },
    null,
    2,
  ),
)

console.log(
  JSON.stringify(
    {
      processedRecordCount:
        processed.length,

      firstRecord:
        processed[0] ?? null,

      lastRecord:
        processed[processed.length - 1] ?? null,
    },
    null,
    2,
  ),
)


console.log(
  JSON.stringify(
    {
      filename: extracted.filename,
      fileType: extracted.fileType,

      dataSheets:
        extracted.dataSheets.map(
          (sheet) => ({
            name: sheet.name,
            sheetType: sheet.sheetType,
            rowCount: sheet.rowCount,
            columns: sheet.columns,
            sampleRow:
              sheet.rows[0] ?? null,
          }),
        ),

      pivotSheets:
        extracted.pivotSheets.map(
          (sheet) => ({
            name: sheet.name,
            sheetType: sheet.sheetType,
            rowCount: sheet.rowCount,
            columns: sheet.columns,
            sampleRow:
              sheet.rows[0] ?? null,
          }),
        ),

      informationSheets:
        extracted.informationSheets.map(
          (sheet) => ({
            name: sheet.name,
            sheetType: sheet.sheetType,
            rowCount: sheet.rowCount,
            columns: sheet.columns,
            sampleRow:
              sheet.rows[0] ?? null,
          }),
        ),
    },
    null,
    2,
  ),
)