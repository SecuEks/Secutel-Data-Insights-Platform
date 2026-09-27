import { db } from '../../db/client.js'

export type DataFileRecord = {
  id: string
  dataset_id: string | null
  filename: string
  file_type: string
  file_size: number
  uploaded_by: string | null
  record_count: number
  status: string
  source: string | null
  storage_path: string | null
  uploaded_at: string
  processed_at: string | null
  error_message: string | null
}

export type CreateDataFileInput = {
  id: string
  datasetId?: string | null
  filename: string
  fileType: string
  fileSize: number
  uploadedBy?: string | null
  source?: string | null
  storagePath?: string | null
  uploadedAt: string
}

export function createDataFile(input: CreateDataFileInput) {
  const statement = db.prepare(`
    INSERT INTO data_files (
      id,
      dataset_id,
      filename,
      file_type,
      file_size,
      uploaded_by,
      record_count,
      status,
      source,
      storage_path,
      uploaded_at
    )
    VALUES (
      @id,
      @datasetId,
      @filename,
      @fileType,
      @fileSize,
      @uploadedBy,
      0,
      'UPLOADED',
      @source,
      @storagePath,
      @uploadedAt
    )
  `)

  statement.run({
    id: input.id,
    datasetId: input.datasetId ?? null,
    filename: input.filename,
    fileType: input.fileType,
    fileSize: input.fileSize,
    uploadedBy: input.uploadedBy ?? null,
    source: input.source ?? 'LOCAL_UPLOAD',
    storagePath: input.storagePath ?? null,
    uploadedAt: input.uploadedAt,
  })

  return getDataFileById(input.id)
}

export function getDataFileById(
  id: string
): DataFileRecord | undefined {
  return db
  .prepare(`
    SELECT
      id,
      dataset_id,
      filename,
      file_type,
      file_size,
      uploaded_by,
      record_count,
      status,
      source,
      storage_path,
      uploaded_at,
      processed_at,
      error_message
    FROM data_files
    WHERE id = ?
  `)
  .get(id) as DataFileRecord | undefined
}

export function listDataFilesByDataset(datasetId: string) {
  return db
    .prepare(`
      SELECT
        id,
        dataset_id,
        filename,
        file_type,
        file_size,
        uploaded_by,
        record_count,
        status,
        source,
        storage_path,
        uploaded_at,
        processed_at,
        error_message
      FROM data_files
      WHERE dataset_id = ?
      ORDER BY uploaded_at DESC
    `)
    .all(datasetId)
}

// ---------------------------------------------------------------------------
// Ingest support — status transitions + bulk insert into processed_records
// ---------------------------------------------------------------------------

export type InsertProcessedRecordInput = {
  id: string
  datasetId: string
  sourceFileId: string
  sourceRowNumber: number
  recordDate: string | null
  agent: string | null
  team: string | null
  department: string | null
  region: string | null
  status: string | null
  category: string | null
  value: number
  quantity: number
  rawData: string
  createdAt: string
}

export function markDataFileProcessing(id: string) {
  db.prepare(`
    UPDATE data_files
    SET status = 'PROCESSING',
        error_message = NULL
    WHERE id = ?
  `).run(id)
}

export function markDataFileProcessed(id: string, recordCount: number) {
  db.prepare(`
    UPDATE data_files
    SET status = 'PROCESSED',
        record_count = ?,
        processed_at = ?,
        error_message = NULL
    WHERE id = ?
  `).run(recordCount, new Date().toISOString(), id)
}

export function markDataFileFailed(id: string, message: string) {
  db.prepare(`
    UPDATE data_files
    SET status = 'FAILED',
        error_message = ?,
        processed_at = ?
    WHERE id = ?
  `).run(message, new Date().toISOString(), id)
}

export function deleteProcessedRecordsForFile(sourceFileId: string) {
  db.prepare(
    `DELETE FROM processed_records WHERE source_file_id = ?`,
  ).run(sourceFileId)
}

export function insertProcessedRecords(
  records: InsertProcessedRecordInput[],
): number {
  if (records.length === 0) return 0

  const statement = db.prepare(`
    INSERT INTO processed_records (
      id,
      dataset_id,
      source_file_id,
      source_row_number,
      record_date,
      agent,
      team,
      department,
      region,
      status,
      category,
      value,
      quantity,
      raw_data,
      created_at
    )
    VALUES (
      @id,
      @datasetId,
      @sourceFileId,
      @sourceRowNumber,
      @recordDate,
      @agent,
      @team,
      @department,
      @region,
      @status,
      @category,
      @value,
      @quantity,
      @rawData,
      @createdAt
    )
  `)

  const insertMany = db.transaction(
    (rows: InsertProcessedRecordInput[]) => {
      for (const row of rows) {
        statement.run(row)
      }
      return rows.length
    },
  )

  return insertMany(records)
}

export function setDataFileDataset(
  fileId: string,
  datasetId: string,
) {
  db.prepare(`
    UPDATE data_files
    SET dataset_id = ?
    WHERE id = ?
  `).run(datasetId, fileId)

  return getDataFileById(fileId)
}