import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { closeDatabase, db, verifyDatabaseConnection } from '../src/db/client.js'
import { ensureSchema } from '../src/db/schema.js'

const TABLE_ORDER = [
  'users',
  'datasets',
  'data_files',
  'integration_sources',
  'processed_records',
  'reports',
  'invitations',
  'user_sessions',
  'audit_logs',
  'notification_preferences',
  'notifications',
  'user_reminders',
  'site_regions',
  'system_settings',
  'app_settings',
  'weekly_report_runs',
] as const

const BATCH_SIZE = 500
const MIGRATION_ID = 'sqlite-to-postgres-v1'

type SourceRow = Record<string, unknown>
type ForeignKeyViolation = { table: string; parent: string }

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`
}

async function hashSource(filePath: string): Promise<string> {
  const hash = createHash('sha256')
  for (const candidate of [filePath, `${filePath}-wal`]) {
    hash.update(path.basename(candidate))
    if (!existsSync(candidate)) {
      hash.update('missing')
      continue
    }
    for await (const chunk of createReadStream(candidate)) hash.update(chunk)
  }
  return hash.digest('hex')
}

function getSourceCounts(source: Database.Database): Record<string, number> {
  return Object.fromEntries(TABLE_ORDER.map((table) => {
    const result = source
      .prepare(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`)
      .get() as { count: number }
    return [table, result.count]
  }))
}

function getOrphanUserIds(source: Database.Database): string[] {
  const rows = source.prepare(`
    SELECT missing.id
    FROM (
      SELECT user_id AS id FROM notifications
      UNION
      SELECT created_by AS id FROM reports WHERE created_by IS NOT NULL
    ) AS missing
    LEFT JOIN users ON users.id = missing.id
    WHERE missing.id IS NOT NULL AND users.id IS NULL
  `).all() as Array<{ id: string }>
  return rows.map(({ id }) => id)
}

function expectedTargetCounts(
  sourceCounts: Record<string, number>,
  orphanUserCount: number,
): Record<string, number> {
  return {
    ...sourceCounts,
    users: (sourceCounts.users ?? 0) + orphanUserCount,
  }
}

async function getTargetCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const table of TABLE_ORDER) {
    const result = await db
      .prepare(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`)
      .get<{ count: number }>()
    counts[table] = result?.count ?? 0
  }
  return counts
}

function countsMatch(
  left: Record<string, number>,
  right: Record<string, number>,
): boolean {
  return TABLE_ORDER.every((table) => left[table] === right[table])
}

async function importTable(
  source: Database.Database,
  table: typeof TABLE_ORDER[number],
): Promise<void> {
  const tableInfo = source.pragma(
    `table_info(${quoteIdentifier(table)})`,
  ) as Array<{ name: string }>
  const columns = tableInfo.map((column) => column.name)
  if (columns.length === 0) throw new Error(`SQLite table has no columns: ${table}`)

  const targetColumns = await db.prepare(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ?
  `).all<{ column_name: string }>(table)
  const available = new Set(targetColumns.map((column) => column.column_name))
  const missing = columns.filter((column) => !available.has(column))
  if (missing.length > 0) {
    throw new Error(`PostgreSQL table ${table} is missing columns: ${missing.join(', ')}`)
  }

  const selectSql = `SELECT ${columns.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(table)}`
  const iterator = source.prepare(selectSql).iterate() as IterableIterator<SourceRow>
  const quotedColumns = columns.map(quoteIdentifier).join(', ')
  let batch: SourceRow[] = []

  const insertBatch = async () => {
    if (batch.length === 0) return
    const rowPlaceholders = batch.map(() =>
      `(${columns.map(() => '?').join(', ')})`,
    ).join(', ')
    const values = batch.flatMap((row) => columns.map((column) => row[column] ?? null))
    await db.query(
      `INSERT INTO ${quoteIdentifier(table)} (${quotedColumns}) VALUES ${rowPlaceholders}`,
      values,
    )
    batch = []
  }

  for (const row of iterator) {
    batch.push(row)
    if (batch.length === BATCH_SIZE) await insertBatch()
  }
  await insertBatch()
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('Set DATABASE_URL in SDIP-Server/.env before running the migration.')
  }
  const targetUrl = new URL(connectionString)
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(targetUrl.hostname.toLowerCase()) ||
    (targetUrl.port || '5432') !== '5432'
  ) {
    throw new Error('DATABASE_URL must point to the confirmed local PostgreSQL server on port 5432.')
  }
  const sourcePath = path.resolve(process.argv[2] ?? 'data/sdip.sqlite')
  const source = new Database(sourcePath, { readonly: true, fileMustExist: true })

  try {
    const integrity = source.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') throw new Error('The SQLite source failed its integrity check.')
    const foreignKeyViolations = source.pragma('foreign_key_check') as ForeignKeyViolation[]
    const unsupportedViolations = foreignKeyViolations.filter(
      ({ table, parent }) =>
        !(
          (table === 'notifications' || table === 'reports') &&
          parent === 'users'
        ),
    )
    if (unsupportedViolations.length > 0) {
      throw new Error(
        `The SQLite source has ${unsupportedViolations.length} unsupported foreign-key violations.`,
      )
    }

    const sourceTables = source.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    `).all() as Array<{ name: string }>
    const sourceTableNames = new Set(sourceTables.map(({ name }) => name))
    const unsupportedTables = [...sourceTableNames].filter(
      (table) => !TABLE_ORDER.includes(table as typeof TABLE_ORDER[number]),
    )
    const missingTables = TABLE_ORDER.filter((table) => !sourceTableNames.has(table))
    if (unsupportedTables.length > 0 || missingTables.length > 0) {
      throw new Error(
        `SQLite schema differs from the supported migration set. Missing: ${missingTables.join(', ') || 'none'}; unsupported: ${unsupportedTables.join(', ') || 'none'}.`,
      )
    }

    await verifyDatabaseConnection()
    const target = await db.prepare(`
      SELECT current_database() AS name, current_setting('port') AS port
    `).get<{ name: string; port: string }>()
    if (target?.name !== 'sdip' || target.port !== '5432') {
      throw new Error('The connected PostgreSQL database is not sdip on port 5432.')
    }

    await ensureSchema()
    await db.exec(`
      CREATE TABLE IF NOT EXISTS sdip_import_migrations (
        id TEXT PRIMARY KEY,
        source_sha256 TEXT NOT NULL,
        row_counts JSONB NOT NULL,
        imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)

    const sourceFingerprint = await hashSource(sourcePath)
    const sourceCounts = getSourceCounts(source)
    const orphanUserIds = getOrphanUserIds(source)
    const expectedCounts = expectedTargetCounts(sourceCounts, orphanUserIds.length)
    const previousImport = await db.prepare(`
      SELECT source_sha256, row_counts
      FROM sdip_import_migrations
      WHERE id = ?
    `).get<{ source_sha256: string; row_counts: Record<string, number> }>(MIGRATION_ID)

    if (previousImport) {
      if (
        previousImport.source_sha256 !== sourceFingerprint ||
        !countsMatch(previousImport.row_counts, expectedCounts)
      ) {
        throw new Error('A prior import exists but its source fingerprint or imported row counts do not match; refusing to alter data.')
      }
      console.log('[migration] This SQLite source was already imported; no data changes were made.')
      return
    }

    const currentCounts = await getTargetCounts()
    const occupiedTables = TABLE_ORDER.filter((table) => currentCounts[table] !== 0)
    if (occupiedTables.length > 0) {
      throw new Error(
        `Target tables are not empty (${occupiedTables.join(', ')}); refusing to merge or overwrite data.`,
      )
    }

    const importedCounts = await db.transaction(async () => {
      for (const table of TABLE_ORDER) {
        if (table === 'datasets') {
          for (const id of orphanUserIds) {
            const emailHash = createHash('sha256').update(id).digest('hex')
            const now = new Date().toISOString()
            await db.prepare(`
              INSERT INTO users (
                id, email, role, is_active, deleted_at, deletion_reason,
                created_at, updated_at
              ) VALUES (?, ?, 'AGENT', 0, ?, ?, ?, ?)
            `).run(
              id,
              `legacy-orphan-${emailHash}@migration.invalid`,
              now,
              'Inactive placeholder created to preserve an orphaned SQLite reference.',
              now,
              now,
            )
          }
        }
        await importTable(source, table)
      }
      const importedCounts = await getTargetCounts()
      if (!countsMatch(importedCounts, expectedCounts)) {
        throw new Error('Imported PostgreSQL row counts do not match the SQLite source.')
      }
      if (await hashSource(sourcePath) !== sourceFingerprint) {
        throw new Error('The SQLite source changed during import; the PostgreSQL transaction was rolled back.')
      }
      await db.prepare(`
        INSERT INTO sdip_import_migrations (id, source_sha256, row_counts)
        VALUES (?, ?, ?)
      `).run(MIGRATION_ID, sourceFingerprint, JSON.stringify(importedCounts))
      return importedCounts
    })()

    console.log('[migration] SQLite data imported and row counts verified.')
    console.log(JSON.stringify(importedCounts, null, 2))
  } finally {
    source.close()
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  console.error('[migration] Failed:', error instanceof Error ? error.message : 'Unexpected migration error.')
  process.exitCode = 1
})
