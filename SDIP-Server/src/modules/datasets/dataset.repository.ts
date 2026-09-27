import { db } from '../../db/client.js'

export type CreateDatasetInput = {
  id: string
  name: string
  description?: string | null
  createdBy?: string | null
  createdAt: string
  updatedAt: string
}

export function listDatasets() {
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
      ORDER BY created_at DESC
    `)
    .all()
}

export function getDatasetById(id: string) {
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

export function createDataset(input: CreateDatasetInput) {
  db.prepare(`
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
    id: input.id,
    name: input.name,
    description: input.description ?? null,
    createdBy: input.createdBy ?? null,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  })

  return getDatasetById(input.id)
}