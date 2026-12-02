import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { db } from '../../db/client.js'

const UPLOAD_DIRECTORY = path.resolve(process.cwd(), 'data', 'uploads')

export function getRetentionCutoff(now: Date): string {
  const cutoff = new Date(now)
  const day = cutoff.getUTCDate()
  cutoff.setUTCDate(1)
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 6)
  const lastDay = new Date(Date.UTC(
    cutoff.getUTCFullYear(),
    cutoff.getUTCMonth() + 1,
    0,
  )).getUTCDate()
  cutoff.setUTCDate(Math.min(day, lastDay))
  return cutoff.toISOString()
}

function resolveUploadPath(storagePath: string): string {
  const resolvedPath = path.resolve(storagePath)
  const relativePath = path.relative(UPLOAD_DIRECTORY, resolvedPath)
  if (
    !relativePath ||
    relativePath === '..' ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error(`Refusing to delete upload outside the uploads directory: ${storagePath}`)
  }
  return resolvedPath
}

async function removeUpload(storagePath: string): Promise<void> {
  try {
    await unlink(resolveUploadPath(storagePath))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return
    throw error
  }
}

type ExpiredDataFile = { id: string; storage_path: string | null }

export async function runDataRetention(now = new Date()) {
  const cutoff = getRetentionCutoff(now)
  const expiredFiles = await db.prepare(`
    SELECT id, storage_path
    FROM data_files
    WHERE uploaded_at < ? AND status <> 'PROCESSING'
  `).all<ExpiredDataFile>(cutoff)

  const prune = db.transaction(async () => {
    const reports = await db.prepare(`
      DELETE FROM reports
      WHERE created_at < ?
    `).run(cutoff)

    await db.prepare(`
      UPDATE reports
      SET file_id = NULL
      WHERE file_id IN (
        SELECT id FROM data_files
        WHERE uploaded_at < ? AND status <> 'PROCESSING'
      )
    `).run(cutoff)
    await db.prepare(`
      UPDATE reports
      SET secondary_file_id = NULL
      WHERE secondary_file_id IN (
        SELECT id FROM data_files
        WHERE uploaded_at < ? AND status <> 'PROCESSING'
      )
    `).run(cutoff)

    const records = await db.prepare(`
      DELETE FROM processed_records
      WHERE CASE
        WHEN record_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN record_date
        ELSE created_at
      END < ?
      OR source_file_id IN (
        SELECT id FROM data_files
        WHERE uploaded_at < ? AND status <> 'PROCESSING'
      )
    `).run(cutoff, cutoff)
    const auditLogs = await db.prepare(`
      DELETE FROM audit_logs WHERE created_at < ?
    `).run(cutoff)
    const notifications = await db.prepare(`
      DELETE FROM notifications WHERE created_at < ?
    `).run(cutoff)
    const invitations = await db.prepare(`
      DELETE FROM invitations WHERE created_at < ?
    `).run(cutoff)
    const sessions = await db.prepare(`
      DELETE FROM user_sessions WHERE last_used_at < ?
    `).run(cutoff)
    const weeklyRuns = await db.prepare(`
      DELETE FROM weekly_report_runs WHERE started_at < ?
    `).run(cutoff)

    return {
      cutoff,
      records: records.changes,
      reports: reports.changes,
      auditLogs: auditLogs.changes,
      notifications: notifications.changes,
      invitations: invitations.changes,
      sessions: sessions.changes,
      weeklyRuns: weeklyRuns.changes,
    }
  })

  const result = await prune()
  let files = 0
  for (const file of expiredFiles) {
    if (file.storage_path) await removeUpload(file.storage_path)
    const deleted = await db.prepare(`
      DELETE FROM data_files
      WHERE id = ? AND uploaded_at < ? AND status <> 'PROCESSING'
    `).run(file.id, cutoff)
    files += deleted.changes
  }

  return { ...result, files }
}
