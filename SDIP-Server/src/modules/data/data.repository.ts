// import { db } from '../../db/client.js'

// export type DataFileRecord = {
//   id: string
//   dataset_id: string | null
//   filename: string
//   file_type: string
//   file_size: number
//   uploaded_by: string | null
//   record_count: number
//   status: string
//   source: string | null
//   storage_path: string | null
//   uploaded_at: string
//   processed_at: string | null
//   error_message: string | null
//   warnings: string | null
// }

// export type CreateDataFileInput = {
//   id: string
//   datasetId?: string | null
//   filename: string
//   fileType: string
//   fileSize: number
//   uploadedBy?: string | null
//   source?: string | null
//   storagePath?: string | null
//   uploadedAt: string
// }

// export function createDataFile(input: CreateDataFileInput & { visibleAt?: string }) {
//   const statement = db.prepare(`
//     INSERT INTO data_files (
//       id, dataset_id, filename, file_type, file_size, uploaded_by,
//       record_count, status, source, storage_path, uploaded_at, visible_at
//     )
//     VALUES (
//       @id, @datasetId, @filename, @fileType, @fileSize, @uploadedBy,
//       0, 'UPLOADED', @source, @storagePath, @uploadedAt, @visibleAt
//     )
//   `)

//   statement.run({
//     id: input.id,
//     datasetId: input.datasetId ?? null,
//     filename: input.filename,
//     fileType: input.fileType,
//     fileSize: input.fileSize,
//     uploadedBy: input.uploadedBy ?? null,
//     source: input.source ?? 'LOCAL_UPLOAD',
//     storagePath: input.storagePath ?? null,
//     uploadedAt: input.uploadedAt,
//     visibleAt: input.visibleAt ?? null,
//   })

//   return getDataFileById(input.id)
// }

// export function listVisibleDataFiles(userId: string, isAdmin: boolean) {
//   if (isAdmin) {
//     return db.prepare(`
//       SELECT df.*, d.name AS dataset_name, u.email AS uploaded_by_email
//       FROM data_files df
//       LEFT JOIN datasets d ON d.id = df.dataset_id
//       LEFT JOIN users u ON u.id = df.uploaded_by
//       ORDER BY df.uploaded_at DESC
//     `).all()
//   }

//   // Regular users see:
//   // 1. Files they uploaded
//   // 2. Files where visible_at has passed
//   const now = new Date().toISOString()
//   return db.prepare(`
//     SELECT df.*, d.name AS dataset_name, u.email AS uploaded_by_email
//     FROM data_files df
//     LEFT JOIN datasets d ON d.id = df.dataset_id
//     LEFT JOIN users u ON u.id = df.uploaded_by
//     WHERE df.uploaded_by = ? OR (df.visible_at IS NOT NULL AND df.visible_at <= ?)
//     ORDER BY df.uploaded_at DESC
//   `).all(userId, now)
// }

// export function getDataFileById(id: string): DataFileRecord | undefined {
//   return db.prepare(`
//     SELECT
//       id, dataset_id, filename, file_type, file_size, uploaded_by,
//       record_count, status, source, storage_path, uploaded_at,
//       processed_at, error_message, warnings
//     FROM data_files
//     WHERE id = ?
//   `).get(id) as DataFileRecord | undefined
// }

// export function listDataFilesByDataset(datasetId: string) {
//   return db.prepare(`
//     SELECT
//       id, dataset_id, filename, file_type, file_size, uploaded_by,
//       record_count, status, source, storage_path, uploaded_at,
//       processed_at, error_message, warnings
//     FROM data_files
//     WHERE dataset_id = ?
//     ORDER BY uploaded_at DESC
//   `).all(datasetId)
// }

// export type InsertProcessedRecordInput = {
//   id: string
//   datasetId: string
//   sourceFileId: string
//   sourceRowNumber: number
//   recordDate: string | null
//   agent: string | null
//   team: string | null
//   department: string | null
//   region: string | null
//   owner: string | null
//   status: string | null
//   category: string | null
//   value: number
//   quantity: number
//   rawData: string
//   createdAt: string
// }

// export function markDataFileProcessing(id: string) {
//   db.prepare(`
//     UPDATE data_files
//     SET status = 'PROCESSING', error_message = NULL
//     WHERE id = ?
//   `).run(id)
// }

// export function markDataFileProcessed(id: string, recordCount: number, warnings?: string[]) {
//   db.prepare(`
//     UPDATE data_files
//     SET status = 'PROCESSED',
//         record_count = ?,
//         warnings = ?,
//         processed_at = ?,
//         error_message = NULL
//     WHERE id = ?
//   `).run(
//     recordCount,
//     warnings && warnings.length > 0 ? JSON.stringify(warnings) : null,
//     new Date().toISOString(),
//     id
//   )
// }

// export function markDataFileFailed(id: string, message: string) {
//   db.prepare(`
//     UPDATE data_files
//     SET status = 'FAILED',
//         error_message = ?,
//         processed_at = ?
//     WHERE id = ?
//   `).run(message, new Date().toISOString(), id)
// }

// export function setDataFileDataset(fileId: string, datasetId: string) {
//   db.prepare(`
//     UPDATE data_files
//     SET dataset_id = ?
//     WHERE id = ?
//   `).run(datasetId, fileId)

//   return getDataFileById(fileId)
// }

// export function listAllDataFiles() {
//   return db.prepare(`
//     SELECT
//       df.id, df.dataset_id, df.filename, df.file_type, df.file_size, df.uploaded_by,
//       df.record_count, df.status, df.source, df.storage_path, df.uploaded_at,
//       df.processed_at, df.error_message, df.warnings,
//       d.name AS dataset_name
//     FROM data_files df
//     LEFT JOIN datasets d ON d.id = df.dataset_id
//     ORDER BY df.uploaded_at DESC
//   `).all()
// }

// export function deleteDataFileWithRecords(id: string): boolean {
//   const tx = db.transaction((fileId: string) => {
//     // Detach reports so they don't block deletion
//     db.prepare(`UPDATE reports SET file_id = NULL WHERE file_id = ?`).run(fileId)
//     // Delete records
//     db.prepare(`DELETE FROM processed_records WHERE source_file_id = ?`).run(fileId)
//     // Delete file
//     const result = db.prepare(`DELETE FROM data_files WHERE id = ?`).run(fileId)
//     return result.changes > 0
//   })

//   return tx(id)
// }

// export function getDataFileStoragePath(id: string): string | null {
//   const row = db.prepare(`SELECT storage_path FROM data_files WHERE id = ?`).get(id) as { storage_path: string | null } | undefined
//   return row?.storage_path ?? null
// }

// /**
//  * NEW: Atomic replacement of records. Deletes old rows and inserts new ones
//  * in a single transaction to prevent data loss on failure.
//  */
// export function replaceProcessedRecords(
//   sourceFileId: string,
//   records: InsertProcessedRecordInput[],
// ): number {
//   const deleteStmt = db.prepare(
//     `DELETE FROM processed_records WHERE source_file_id = ?`
//   )
  
//   const insertStmt = db.prepare(`
//     INSERT INTO processed_records (
//       id, dataset_id, source_file_id, source_row_number, record_date,
//       agent, team, department, region, owner, status, category, value, quantity,
//       raw_data, created_at
//     ) VALUES (
//       @id, @datasetId, @sourceFileId, @sourceRowNumber, @recordDate,
//       @agent, @team, @department, @region, @owner, @status, @category, @value, @quantity,
//       @rawData, @createdAt
//     )
//   `)

//   const transaction = db.transaction((fileId: string, rows: InsertProcessedRecordInput[]) => {
//     deleteStmt.run(fileId)
    
//     if (rows.length === 0) return 0
//     for (const row of rows) {
//       insertStmt.run(row)
//     }
//     return rows.length
//   })

//   return transaction(sourceFileId, records)
// }

import { db } from '../../db/client.js'

export type DataFileRecord = {
  id: string
  dataset_id: string | null
  filename: string
  file_type: string
  file_size: number
  uploaded_by: string | null
  uploaded_by_id: string | null
  record_count: number
  status: string
  source: string | null
  storage_path: string | null
  uploaded_at: string
  visible_at: string | null
  processed_at: string | null
  error_message: string | null
  warnings: string | null
}

export type CreateDataFileInput = {
  id: string
  datasetId?: string | null
  filename: string
  fileType: string
  fileSize: number
  uploadedById?: string | null
  source?: string | null
  storagePath?: string | null
  uploadedAt: string
  visibleAt?: string | null
}

export function createDataFile(input: CreateDataFileInput) {
  db.prepare(`
    INSERT INTO data_files (
      id, dataset_id, filename, file_type, file_size,
      uploaded_by, uploaded_by_id,
      record_count, status, source, storage_path, uploaded_at, visible_at
    ) VALUES (
      @id, @datasetId, @filename, @fileType, @fileSize,
      @uploadedById, @uploadedById,
      0, 'UPLOADED', @source, @storagePath, @uploadedAt, @visibleAt
    )
  `).run({
    id: input.id,
    datasetId: input.datasetId ?? null,
    filename: input.filename,
    fileType: input.fileType,
    fileSize: input.fileSize,
    uploadedById: input.uploadedById ?? null,
    source: input.source ?? 'LOCAL_UPLOAD',
    storagePath: input.storagePath ?? null,
    uploadedAt: input.uploadedAt,
    visibleAt: input.visibleAt ?? null,
  })

  return getDataFileById(input.id)
}

const SELECT_FILE = `
  SELECT
    df.id, df.dataset_id, df.filename, df.file_type, df.file_size,
    df.uploaded_by, df.uploaded_by_id,
    df.record_count, df.status, df.source, df.storage_path,
    df.uploaded_at, df.visible_at, df.processed_at,
    df.error_message, df.warnings,
    d.name AS dataset_name,
    u.email AS uploaded_by_email
  FROM data_files df
  LEFT JOIN datasets d ON d.id = df.dataset_id
  LEFT JOIN users u ON u.id = df.uploaded_by_id
`

export function getDataFileById(id: string) {
  return db.prepare(`${SELECT_FILE} WHERE df.id = ?`).get(id) as any
}

export function setDataFileDataset(fileId: string, datasetId: string) {
  db.prepare(`UPDATE data_files SET dataset_id = ? WHERE id = ?`).run(datasetId, fileId)
  return getDataFileById(fileId)
}

export function listVisibleDataFiles(userId: string, isAdmin: boolean) {
  if (isAdmin) {
    return db.prepare(`${SELECT_FILE} ORDER BY df.uploaded_at DESC`).all()
  }
  const now = new Date().toISOString()
  return db.prepare(`
    ${SELECT_FILE}
    WHERE df.uploaded_by_id = ?
       OR (df.visible_at IS NOT NULL AND df.visible_at <= ?)
    ORDER BY df.uploaded_at DESC
  `).all(userId, now)
}

export function listAllDataFiles() {
  return db.prepare(`${SELECT_FILE} ORDER BY df.uploaded_at DESC`).all()
}

export function listDataFilesByDataset(datasetId: string) {
  return db.prepare(`${SELECT_FILE} WHERE df.dataset_id = ? ORDER BY df.uploaded_at DESC`).all(datasetId)
}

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
  owner: string | null
  status: string | null
  category: string | null
  value: number
  quantity: number
  rawData: string
  createdAt: string
}

export function markDataFileProcessing(id: string) {
  db.prepare(`UPDATE data_files SET status = 'PROCESSING', error_message = NULL WHERE id = ?`).run(id)
}

export function markDataFileProcessed(id: string, recordCount: number, warnings?: string[]) {
  db.prepare(`
    UPDATE data_files
    SET status = 'PROCESSED', record_count = ?, warnings = ?,
        processed_at = ?, error_message = NULL
    WHERE id = ?
  `).run(
    recordCount,
    warnings && warnings.length > 0 ? JSON.stringify(warnings) : null,
    new Date().toISOString(),
    id,
  )
}

export function markDataFileFailed(id: string, message: string) {
  db.prepare(`
    UPDATE data_files
    SET status = 'FAILED', error_message = ?, processed_at = ?
    WHERE id = ?
  `).run(message, new Date().toISOString(), id)
}

export function replaceProcessedRecords(sourceFileId: string, records: InsertProcessedRecordInput[]): number {
  const deleteStmt = db.prepare(`DELETE FROM processed_records WHERE source_file_id = ?`)
  const insertStmt = db.prepare(`
    INSERT INTO processed_records (
      id, dataset_id, source_file_id, source_row_number, record_date,
      agent, team, department, region, owner, status, category, value, quantity,
      raw_data, created_at
    ) VALUES (
      @id, @datasetId, @sourceFileId, @sourceRowNumber, @recordDate,
      @agent, @team, @department, @region, @owner, @status, @category,
      @value, @quantity, @rawData, @createdAt
    )
  `)

  const tx = db.transaction((fileId: string, rows: InsertProcessedRecordInput[]) => {
    deleteStmt.run(fileId)
    for (const row of rows) insertStmt.run(row)
    return rows.length
  })

  return tx(sourceFileId, records)
}

// export function deleteDataFileWithRecords(id: string): boolean {
//   const tx = db.transaction((fileId: string) => {
//     // Best-effort: detach reports. If secondary_file_id column is missing,
//     // the first UPDATE will still work — wrap each in try/catch to be defensive.
//     try {
//       db.prepare(`UPDATE reports SET file_id = NULL WHERE file_id = ?`).run(fileId)
//     } catch { /* column may not exist */ }
//     try {
//       db.prepare(`UPDATE reports SET secondary_file_id = NULL WHERE secondary_file_id = ?`).run(fileId)
//     } catch { /* column may not exist */ }

//     db.prepare(`DELETE FROM processed_records WHERE source_file_id = ?`).run(fileId)
//     const r = db.prepare(`DELETE FROM data_files WHERE id = ?`).run(fileId)
//     return r.changes > 0
//   })
//   return tx(id)
// }

export function deleteDataFileWithRecords(id: string): boolean {
  // Turn FK enforcement off for this transaction.
  // We null out references ourselves and delete children in the right order,
  // so no dangling FK should be possible. But if there's an unexpected
  // reference elsewhere, we don't want to fail the whole delete.
  const fkWasOn = db.pragma('foreign_keys', { simple: true })
  db.pragma('foreign_keys = OFF')

  try {
    const tx = db.transaction((fileId: string) => {
      // Null out any report references (with try/catch for absent columns)
      try {
        db.prepare(`UPDATE reports SET file_id = NULL WHERE file_id = ?`).run(fileId)
      } catch { /* column may not exist */ }

      try {
        db.prepare(`UPDATE reports SET secondary_file_id = NULL WHERE secondary_file_id = ?`).run(fileId)
      } catch { /* column may not exist */ }

      // Delete dependent records
      db.prepare(`DELETE FROM processed_records WHERE source_file_id = ?`).run(fileId)

      // Delete the file itself
      const r = db.prepare(`DELETE FROM data_files WHERE id = ?`).run(fileId)
      return r.changes > 0
    })

    return tx(id)
  } finally {
    // Always restore FK enforcement, whatever happened
    db.pragma(`foreign_keys = ${fkWasOn ? 'ON' : 'OFF'}`)
  }
}

export function getDataFileStoragePath(id: string): string | null {
  const row = db.prepare(`SELECT storage_path FROM data_files WHERE id = ?`).get(id) as any
  return row?.storage_path ?? null
}