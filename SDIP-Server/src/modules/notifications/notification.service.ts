import {
  countNotifications,
  countUnread,
  deleteAllRead,
  deleteNotification,
  getPreferences,
  insertNotification,
  isEnabled,
  listNotifications,
  markAllRead,
  markRead,
  setPreference,
} from './notification.repository.js'
import type { NotificationEventType } from './notification.types.js'

/**
 * Fire a notification to one or more users, respecting their preferences.
 *
 * This is THE API every other module should call. Never write to
 * `notifications` directly.
 *
 *   await notify({
 *     userIds: [user.id],
 *     eventType: 'report.generated',
 *     title: 'Report ready',
 *     body: 'Your VV Maintenance report has been generated.',
 *     link: `/reports`,
 *   })
 */
export async function notify(input: {
  userIds: string | string[]
  eventType: NotificationEventType
  title: string
  body?: string
  link?: string
}): Promise<void> {
  const userIds = Array.isArray(input.userIds)
    ? input.userIds
    : [input.userIds]

  // Dedupe so a caller passing the same user twice only sends once.
  const unique = Array.from(new Set(userIds)).filter(Boolean)

  for (const userId of unique) {
    if (!isEnabled(userId, input.eventType)) continue

    insertNotification({
      userId,
      eventType: input.eventType,
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
    })
  }
}

export function list(
  userId: string,
  opts: { limit?: number; offset?: number } = {},
) {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100)
  const offset = Math.max(opts.offset ?? 0, 0)

  return {
    notifications: listNotifications(userId, limit, offset),
    total: countNotifications(userId),
    unread: countUnread(userId),
    limit,
    offset,
  }
}

export function unreadCount(userId: string) {
  return { unread: countUnread(userId) }
}

export function readOne(userId: string, id: string) {
  const changed = markRead(userId, id)
  return { changed }
}

export function readAll(userId: string) {
  const changed = markAllRead(userId)
  return { changed }
}

export function dismiss(userId: string, id: string) {
  const removed = deleteNotification(userId, id)
  return { removed }
}

export function clearRead(userId: string) {
  const removed = deleteAllRead(userId)
  return { removed }
}

export function preferences(userId: string) {
  return { preferences: getPreferences(userId) }
}

export function updatePreferences(
  userId: string,
  updates: Array<{ eventType: NotificationEventType; enabled: boolean }>,
) {
  for (const u of updates) {
    setPreference(userId, u.eventType, u.enabled)
  }
  return { preferences: getPreferences(userId) }
}