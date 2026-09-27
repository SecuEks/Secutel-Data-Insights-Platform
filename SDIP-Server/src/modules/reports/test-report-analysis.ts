import Database from 'better-sqlite3'

import {
  getReportProfile,
} from './report-profile.service.js'

import {
  executeReportAnalysis,
} from './report-analysis.service.js'

type StoredRecord = {
  raw_data: string
}

const FILE_ID =
  '27e279ee-6668-4d58-9ced-cd64bbd43401'

const db = new Database(
  './data/sdip.sqlite',
)

try {
  const storedRecords =
    db
      .prepare(`
        SELECT raw_data
        FROM processed_records
        WHERE source_file_id = ?
        ORDER BY source_row_number
      `)
      .all(FILE_ID) as StoredRecord[]

  const records = storedRecords.map(
    (record) =>
      JSON.parse(record.raw_data) as Record<
        string,
        unknown
      >,
  )

  const profile =
    getReportProfile(
      'VV_MAINTENANCE',
    )

  const analysis =
    profile.analyses.find(
      (item) =>
        item.id === 'ERROR_TYPES',
    )

  if (!analysis) {
    throw new Error(
      'VV Maintenance ERROR_TYPES analysis was not found.',
    )
  }

  const result =
    executeReportAnalysis(
      records,
      analysis,
    )

  console.log(
    JSON.stringify(
      {
        sourceRecords:
          records.length,

        analysisId:
          result.analysisId,

        analysisName:
          result.analysisName,

        total:
          result.total,

        resultCount:
          result.rows.length,

        rows:
          result.rows,

        visualisations:
          result.visualisations,
      },
      null,
      2,
    ),
  )
} finally {
  db.close()
}