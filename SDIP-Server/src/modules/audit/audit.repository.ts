import { randomUUID } from 'node:crypto'
import { db } from '../../db/client.js'

import type {
  AuditLogEntry,
  AuditLogFilters,
  AuditLogInput,
} from './audit.types.js'

type AuditRow = {
  id: string
  user_id: string | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: string | null
  created_at: string
  user_email: string | null
  user_first_name: string | null
  user_last_name: string | null
}

function parseDetails(
  raw: string | null,
): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

function toEntry(row: AuditRow): AuditLogEntry {
  const name = [row.user_first_name, row.user_last_name]
    .filter(Boolean)
    .join(' ')

  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    userName: name || null,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    details: parseDetails(row.details),
    createdAt: row.created_at,
  }
}

class AuditRepository {
  async record(input: AuditLogInput): Promise<void> {
    const id = randomUUID()
    const now = new Date().toISOString()

    await db.prepare(`
      INSERT INTO audit_logs (
        id, user_id, action, entity_type, entity_id, details, created_at
      ) VALUES (
        @id, @userId, @action, @entityType, @entityId, @details, @createdAt
      )
    `).run({
      id,
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      details: input.details ? JSON.stringify(input.details) : null,
      createdAt: now,
    })
  }

  async list(filters: AuditLogFilters = {}): Promise<AuditLogEntry[]> {
    const conditions: string[] = []
    const params: Record<string, unknown> = {}

    if (filters.userId) {
      conditions.push('a.user_id = @userId')
      params.userId = filters.userId
    }
    if (filters.action) {
      conditions.push('a.action = @action')
      params.action = filters.action
    }
    if (filters.entityType) {
      conditions.push('a.entity_type = @entityType')
      params.entityType = filters.entityType
    }
    if (filters.from) {
      conditions.push('a.created_at >= @from')
      params.from = filters.from
    }
    if (filters.to) {
      conditions.push('a.created_at <= @to')
      params.to = filters.to
    }

    const where =
      conditions.length > 0
        ? `WHERE ${conditions.join(' AND ')}`
        : ''

    const limit = Math.min(
      Math.max(Math.floor(Number(filters.limit) || 100), 1),
      500,
    )
    params.limit = limit

    const rows = await db
      .prepare(`
        SELECT
          a.id,
          a.user_id,
          a.action,
          a.entity_type,
          a.entity_id,
          a.details,
          a.created_at,
          u.email      AS user_email,
          u.first_name AS user_first_name,
          u.last_name  AS user_last_name
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.user_id
        ${where}
        ORDER BY a.created_at DESC
        LIMIT @limit
      `)
      .all(params) as AuditRow[]

    return rows.map(toEntry)
  }

  async distinctActions(): Promise<string[]> {
    const rows = await db
      .prepare(
        `SELECT DISTINCT action FROM audit_logs ORDER BY action ASC`,
      )
      .all() as Array<{ action: string }>

    return rows.map((r) => r.action)
  }
}

export const auditRepository = new AuditRepository()