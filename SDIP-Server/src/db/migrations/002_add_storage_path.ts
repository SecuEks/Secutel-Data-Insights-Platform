import { db } from '../client.js'

export async function migrate002AddStoragePath() {
  await db.exec(`
    ALTER TABLE data_files
    ADD COLUMN IF NOT EXISTS storage_path TEXT
  `)
}