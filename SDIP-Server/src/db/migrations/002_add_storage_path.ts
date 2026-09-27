import { db } from '../client.js'

export function migrate002AddStoragePath() {
  const columns = db
    .prepare(`PRAGMA table_info(data_files)`)
    .all() as Array<{ name: string }>

  const hasStoragePath = columns.some(
    (column) => column.name === 'storage_path',
  )

  if (!hasStoragePath) {
    db.exec(`
      ALTER TABLE data_files
      ADD COLUMN storage_path TEXT
    `)
  }
}