import { randomUUID } from 'node:crypto'
import { db } from '../client.js'

export type CreateDatasetInput = {
  name: string
  description?: string | null
  expectedColumns?: string[]
  createdBy?: string | null
}

type DatasetRow = {
  id: string
  name: string
  description: string | null
  status: string
  created_by: string | null
  created_at: string
  updated_at: string
  expected_columns: string
}

function mapDataset(row: DatasetRow) {
  const { expected_columns: expectedColumnsJson, ...dataset } = row
  const expectedColumns: unknown = JSON.parse(expectedColumnsJson || '[]')
  if (!Array.isArray(expectedColumns) || !expectedColumns.every((column) => typeof column === 'string')) {
    throw new Error(`Dataset ${row.id} has invalid expected column configuration`)
  }
  return { ...dataset, expectedColumns }
}

export async function listDatasets() {
  const rows = await db
    .prepare(`
      SELECT
        id,
        name,
        description,
        status,
        expected_columns,
        created_by,
        created_at,
        updated_at
      FROM datasets
      WHERE status != 'DELETED'
      ORDER BY created_at DESC
    `)
    .all<DatasetRow>()
  return rows.map(mapDataset)
}

export async function createDataset(input: CreateDatasetInput) {
  const id = randomUUID()
  const now = new Date().toISOString()

  await db.prepare(`
    INSERT INTO datasets (
      id,
      name,
      description,
      status,
      expected_columns,
      created_by,
      created_at,
      updated_at
    )
    VALUES (
      @id,
      @name,
      @description,
      'ACTIVE',
      @expectedColumns,
      @createdBy,
      @createdAt,
      @updatedAt
    )
  `).run({
    id,
    name: input.name,
    description: input.description ?? null,
    expectedColumns: JSON.stringify(input.expectedColumns ?? []),
    createdBy: input.createdBy ?? null,
    createdAt: now,
    updatedAt: now,
  })

  return getDatasetById(id)
}

export async function getDatasetById(id: string) {
  const row = await db
    .prepare(`
      SELECT
        id,
        name,
        description,
        status,
        expected_columns,
        created_by,
        created_at,
        updated_at
      FROM datasets
      WHERE id = ?
    `)
    .get<DatasetRow>(id)
  return row ? mapDataset(row) : undefined
}