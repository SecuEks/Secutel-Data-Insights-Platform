import { randomUUID } from 'node:crypto'
import { db } from '../../db/client.js'
import {
  ALL_EVENT_TYPES,
  type NotificationEventType,
  type NotificationPreference,
  type NotificationRow,
  toNotification,
  type Notification,
} from './notification.types.js'

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function insertNotification(input: {
  userId: string
  eventType: string
  title: string
  body?: string | null
  link?: string | null
}): Notification {
  const id = randomUUID()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO notifications
      (id, user_id, event_type, title, body, link, read_at, created_at)
    VALUES
      (@id, @userId, @eventType, @title, @body, @link, NULL, @createdAt)
  `).run({
    id,
    userId: input.userId,
    eventType: input.eventType,
    title: input.title,
    body: input.body ?? null,
    link: input.link ?? null,
    createdAt: now,
  })

  const row = db
    .prepare(`SELECT * FROM notifications WHERE id = ?`)
    .get(id) as NotificationRow

  return toNotification(row)
}

export function listNotifications(
  userId: string,
  limit: number,
  offset: number,
): Notification[] {
  const rows = db
    .prepare(`
      SELECT * FROM notifications
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(userId, limit, offset) as NotificationRow[]

  return rows.map(toNotification)
}

export function countNotifications(userId: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?`)
    .get(userId) as { c: number }
  return row.c
}

export function countUnread(userId: string): number {
  const row = db
    .prepare(`
      SELECT COUNT(*) AS c FROM notifications
      WHERE user_id = ? AND read_at IS NULL
    `)
    .get(userId) as { c: number }
  return row.c
}

export function markRead(userId: string, id: string): boolean {
  const result = db
    .prepare(`
      UPDATE notifications
      SET read_at = ?
      WHERE id = ? AND user_id = ? AND read_at IS NULL
    `)
    .run(new Date().toISOString(), id, userId)

  return result.changes > 0
}

export function markAllRead(userId: string): number {
  const result = db
    .prepare(`
      UPDATE notifications
      SET read_at = ?
      WHERE user_id = ? AND read_at IS NULL
    `)
    .run(new Date().toISOString(), userId)

  return result.changes
}

export function deleteNotification(userId: string, id: string): boolean {
  const result = db
    .prepare(`DELETE FROM notifications WHERE id = ? AND user_id = ?`)
    .run(id, userId)

  return result.changes > 0
}

export function deleteAllRead(userId: string): number {
  const result = db
    .prepare(`DELETE FROM notifications WHERE user_id = ? AND read_at IS NOT NULL`)
    .run(userId)

  return result.changes
}

// ---------------------------------------------------------------------------
// Preferences
//
// A row only exists for event types the user has explicitly toggled.
// getPreferences() fills in the default (enabled=true) for anything missing.
// ---------------------------------------------------------------------------

export function getPreferences(userId: string): NotificationPreference[] {
  const rows = db
    .prepare(`
      SELECT event_type, enabled
      FROM notification_preferences
      WHERE user_id = ?
    `)
    .all(userId) as Array<{ event_type: string; enabled: number }>

  const stored = new Map(
    rows.map((r) => [r.event_type, r.enabled === 1]),
  )

  return ALL_EVENT_TYPES.map((eventType) => ({
    eventType,
    enabled: stored.has(eventType)
      ? (stored.get(eventType) as boolean)
      : true, // default: enabled
  }))
}

export function isEnabled(
  userId: string,
  eventType: NotificationEventType,
): boolean {
  const row = db
    .prepare(`
      SELECT enabled FROM notification_preferences
      WHERE user_id = ? AND event_type = ?
    `)
    .get(userId, eventType) as { enabled: number } | undefined

  return row ? row.enabled === 1 : true
}

export function setPreference(
  userId: string,
  eventType: NotificationEventType,
  enabled: boolean,
): void {
  db.prepare(`
    INSERT INTO notification_preferences (user_id, event_type, enabled, updated_at)
    VALUES (@userId, @eventType, @enabled, @updatedAt)
    ON CONFLICT(user_id, event_type)
    DO UPDATE SET enabled = @enabled, updated_at = @updatedAt
  `).run({
    userId,
    eventType,
    enabled: enabled ? 1 : 0,
    updatedAt: new Date().toISOString(),
  })
}