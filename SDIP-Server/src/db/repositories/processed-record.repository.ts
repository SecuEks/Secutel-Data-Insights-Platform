import { db } from '../client.js'

export type ProcessedRecordInput = {
  id: string
  datasetId: string
  sourceFileId: string
  sourceRowNumber: number

  recordDate?: string | null
  agent?: string | null
  team?: string | null
  department?: string | null
  region?: string | null
  status?: string | null
  category?: string | null

  value?: number
  quantity?: number

  rawData: Record<string, unknown>
}

export async function replaceProcessedRecordsForFile(
  sourceFileId: string,
  records: ProcessedRecordInput[],
) {
  const deleteExisting = db.prepare(`
    DELETE FROM processed_records
    WHERE source_file_id = ?
  `)

  const insert = db.prepare(`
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

  const replace = db.transaction(
    async (items: ProcessedRecordInput[]) => {
      await deleteExisting.run(sourceFileId)

      for (const record of items) {
        await insert.run({
          id: record.id,
          datasetId: record.datasetId,
          sourceFileId: record.sourceFileId,
          sourceRowNumber: record.sourceRowNumber,

          recordDate: record.recordDate ?? null,
          agent: record.agent ?? null,
          team: record.team ?? null,
          department: record.department ?? null,
          region: record.region ?? null,

          status: record.status ?? null,
          category: record.category ?? null,

          value: record.value ?? 0,
          quantity: record.quantity ?? 0,

          rawData: JSON.stringify(record.rawData),
          createdAt: new Date().toISOString(),
        })
      }
    },
  )

  await replace(records)

  return records.length
}

export async function countProcessedRecordsForFile(
  sourceFileId: string,
) {
  const result = await db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM processed_records
      WHERE source_file_id = ?
    `)
    .get(sourceFileId) as { count: number }

  return result.count
}