import { randomUUID } from 'node:crypto'

import {
  getDataFileById,
} from '../data/data.repository.js'

import {
  db,
} from '../../db/client.js'

import {
  replaceProcessedRecordsForFile,
} from '../../db/repositories/processed-record.repository.js'

import {
  profileWorkbook,
} from './file-profiler.service.js'

import {
  extractWorkbook,
} from './data-extractor.service.js'

import {
  toDatabaseRecord,
  transformMaintenanceSheet,
} from './data-transformer.service.js'

export async function processFile(
  fileId: string,
) {
  const file = await getDataFileById(fileId)

  if (!file) {
    throw new Error(
      `Data file not found: ${fileId}`,
    )
  }

  if (!file.storage_path) {
    throw new Error(
      `Data file has no storage path: ${fileId}`,
    )
  }

  if (!file.dataset_id) {
    throw new Error(
      `Data file has no dataset: ${fileId}`,
    )
  }

  const datasetId = file.dataset_id

  const processingStartedAt =
    new Date().toISOString()

  await db.prepare(`
    UPDATE data_files
    SET
      status = 'PROCESSING',
      error_message = NULL
    WHERE id = ?
  `).run(fileId)

  try {
    const profile = profileWorkbook(
      file.storage_path,
      file.filename,
    )

    const extracted =
      extractWorkbook(
        file.storage_path,
        profile,
      )

    const maintenanceSheet =
      extracted.dataSheets.find(
        (sheet) =>
          sheet.name === 'Maintenance',
      )

    if (!maintenanceSheet) {
      throw new Error(
        'VV Maintenance report does not contain a Maintenance data sheet.',
      )
    }

    const processed =
      transformMaintenanceSheet(
        maintenanceSheet,
      )

    const databaseRecords =
      processed.map((record) => {
        const databaseRecord =
          toDatabaseRecord(record)

        return {
          id: randomUUID(),
          datasetId,
          sourceFileId: file.id,
          sourceRowNumber:
            record.sourceRowNumber,

          recordDate:
            databaseRecord.recordDate,

          status:
            databaseRecord.status,

          category:
            databaseRecord.category,

          rawData:
            databaseRecord.rawData,
        }
      })

    const processedCount =
      await replaceProcessedRecordsForFile(
        file.id,
        databaseRecords,
      )

    await db.prepare(`
      UPDATE data_files
      SET
        status = 'PROCESSED',
        record_count = ?,
        processed_at = ?,
        error_message = NULL
      WHERE id = ?
    `).run(
      processedCount,
      new Date().toISOString(),
      fileId,
    )

    return {
      fileId: file.id,
      datasetId,
      filename: file.filename,
      status: 'PROCESSED',
      processedCount,
      processingStartedAt,
      sheets: {
        data: extracted.dataSheets.map(
          (sheet) => ({
            name: sheet.name,
            rowCount: sheet.rowCount,
          }),
        ),
        pivot: extracted.pivotSheets.map(
          (sheet) => ({
            name: sheet.name,
            rowCount: sheet.rowCount,
          }),
        ),
        information:
          extracted.informationSheets.map(
            (sheet) => ({
              name: sheet.name,
              rowCount: sheet.rowCount,
            }),
          ),
      },
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unknown processing error'

    await db.prepare(`
      UPDATE data_files
      SET
        status = 'FAILED',
        error_message = ?
      WHERE id = ?
    `).run(message, fileId)

    throw error
  }
}