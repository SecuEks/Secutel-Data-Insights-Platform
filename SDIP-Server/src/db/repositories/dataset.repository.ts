import { randomUUID } from 'node:crypto'
import { db } from '../client.js'

export type CreateDatasetInput = {
  name: string
  description?: string | null
  createdBy?: string | null
}

export async function listDatasets() {
  return db
    .prepare(`
      SELECT
        id,
        name,
        description,
        status,
        created_by,
        created_at,
        updated_at
      FROM datasets
      WHERE status != 'DELETED'
      ORDER BY created_at DESC
    `)
    .all()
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
      created_by,
      created_at,
      updated_at
    )
    VALUES (
      @id,
      @name,
      @description,
      'ACTIVE',
      @createdBy,
      @createdAt,
      @updatedAt
    )
  `).run({
    id,
    name: input.name,
    description: input.description ?? null,
    createdBy: input.createdBy ?? null,
    createdAt: now,
    updatedAt: now,
  })

  return getDatasetById(id)
}

export async function getDatasetById(id: string) {
  return db
    .prepare(`
      SELECT
        id,
        name,
        description,
        status,
        created_by,
        created_at,
        updated_at
      FROM datasets
      WHERE id = ?
    `)
    .get(id)
}