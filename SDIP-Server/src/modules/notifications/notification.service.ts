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
    if (!await isEnabled(userId, input.eventType)) continue

    await insertNotification({
      userId,
      eventType: input.eventType,
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
    })
  }
}

export async function list(
  userId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{
  notifications: Awaited<ReturnType<typeof listNotifications>>
  total: number
  unread: number
  limit: number
  offset: number
}> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100)
  const offset = Math.max(opts.offset ?? 0, 0)

  const [notifications, total, unread] = await Promise.all([
    listNotifications(userId, limit, offset),
    countNotifications(userId),
    countUnread(userId),
  ])
  return {
    notifications,
    total,
    unread,
    limit,
    offset,
  }
}

export async function unreadCount(userId: string) {
  return { unread: await countUnread(userId) }
}

export async function readOne(userId: string, id: string) {
  const changed = await markRead(userId, id)
  return { changed }
}

export async function readAll(userId: string) {
  const changed = await markAllRead(userId)
  return { changed }
}

export async function dismiss(userId: string, id: string) {
  const removed = await deleteNotification(userId, id)
  return { removed }
}

export async function clearRead(userId: string) {
  const removed = await deleteAllRead(userId)
  return { removed }
}

export async function preferences(userId: string) {
  return { preferences: await getPreferences(userId) }
}

export async function updatePreferences(
  userId: string,
  updates: Array<{ eventType: NotificationEventType; enabled: boolean }>,
) {
  for (const u of updates) {
    await setPreference(userId, u.eventType, u.enabled)
  }
  return { preferences: await getPreferences(userId) }
}