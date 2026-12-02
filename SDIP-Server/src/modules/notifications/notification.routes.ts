import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import {
  clearRead,
  dismiss,
  list,
  preferences,
  readAll,
  readOne,
  unreadCount,
  updatePreferences,
} from './notification.service.js'
import { ALL_EVENT_TYPES, type NotificationEventType } from './notification.types.js'
import {
  createReminder,
  deleteReminder,
  listReminders,
  setReminderEnabled,
} from './reminder.service.js'

export async function notificationRoutes(app: FastifyInstance) {
  app.get(
    '/api/notifications/reminders',
    { preHandler: [authenticate] },
    async (request) => ({ data: await listReminders(request.user.sub) }),
  )

  app.post(
    '/api/notifications/reminders',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const body = request.body as {
        title?: unknown
        notes?: unknown
        repeatType?: unknown
        dueDate?: unknown
        weekday?: unknown
        dueTime?: unknown
      } | null
      const title = typeof body?.title === 'string' ? body.title.trim() : ''
      const notes = typeof body?.notes === 'string' ? body.notes.trim() : ''
      const repeatType = body?.repeatType
      const dueTime = body?.dueTime

      if (!title || title.length > 120) {
        return reply.code(400).send({ error: 'Title must be between 1 and 120 characters.' })
      }
      if (notes.length > 500) {
        return reply.code(400).send({ error: 'Notes cannot exceed 500 characters.' })
      }
      if (repeatType !== 'ONCE' && repeatType !== 'WEEKLY') {
        return reply.code(400).send({ error: 'Repeat type must be ONCE or WEEKLY.' })
      }
      if (typeof dueTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) {
        return reply.code(400).send({ error: 'Time must use 24-hour HH:MM format.' })
      }

      if (repeatType === 'ONCE') {
        const requestedDate = typeof body?.dueDate === 'string' ? body.dueDate : ''
        const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
          ? new Date(`${requestedDate}T00:00:00.000Z`)
          : null
        if (!parsedDate || !Number.isFinite(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== requestedDate) {
          return reply.code(400).send({ error: 'A valid reminder date is required.' })
        }
        const today = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Africa/Johannesburg',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date())
        if (requestedDate < today) {
          return reply.code(400).send({ error: 'Reminder date cannot be in the past.' })
        }
        return reply.code(201).send({
          data: await createReminder({
            userId: request.user.sub,
            title,
            notes: notes || null,
            repeatType,
            dueDate: requestedDate,
            dueTime,
          }),
        })
      }

      const requestedWeekday = body?.weekday
      if (typeof requestedWeekday !== 'number' ||
        !Number.isInteger(requestedWeekday) ||
        requestedWeekday < 0 ||
        requestedWeekday > 6) {
        return reply.code(400).send({ error: 'A weekday from 0 (Sunday) to 6 (Saturday) is required.' })
      }
      return reply.code(201).send({
        data: await createReminder({
          userId: request.user.sub,
          title,
          notes: notes || null,
          repeatType,
          weekday: requestedWeekday,
          dueTime,
        }),
      })
    },
  )

  app.patch(
    '/api/notifications/reminders/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const body = request.body as { enabled?: unknown } | null
      if (typeof body?.enabled !== 'boolean') {
        return reply.code(400).send({ error: 'Enabled must be a boolean.' })
      }
      if (!await setReminderEnabled(request.user.sub, id, body.enabled)) {
        return reply.code(404).send({ error: 'Reminder not found.' })
      }
      return { data: (await listReminders(request.user.sub)).find((reminder) => reminder.id === id) }
    },
  )

  app.delete(
    '/api/notifications/reminders/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      if (!await deleteReminder(request.user.sub, id)) {
        return reply.code(404).send({ error: 'Reminder not found.' })
      }
      return { data: { deleted: true } }
    },
  )

  /* List current user's notifications */
  app.get(
    '/api/notifications',
    { preHandler: [authenticate] },
    async (request) => {
      const query = request.query as {
        limit?: string
        offset?: string
      }

      const limit = query.limit ? Number(query.limit) : 20
      const offset = query.offset ? Number(query.offset) : 0

      return { data: await list(request.user.sub, { limit, offset }) }
    },
  )

  /* Cheap count for the bell badge */
  app.get(
    '/api/notifications/unread-count',
    { preHandler: [authenticate] },
    async (request) => {
      return { data: await unreadCount(request.user.sub) }
    },
  )

  /* Preferences — read */
  app.get(
    '/api/notifications/preferences',
    { preHandler: [authenticate] },
    async (request) => {
      return { data: await preferences(request.user.sub) }
    },
  )

  /* Preferences — update (batch) */
  app.patch(
    '/api/notifications/preferences',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const body = request.body as {
        preferences?: Array<{ eventType?: string; enabled?: unknown }>
      } | null

      if (!Array.isArray(body?.preferences)) {
        return reply.code(400).send({
          error: 'Body must be { preferences: [{ eventType, enabled }] }',
        })
      }

      const updates: Array<{
        eventType: NotificationEventType
        enabled: boolean
      }> = []

      for (const raw of body.preferences) {
        if (typeof raw?.eventType !== 'string') continue
        if (typeof raw?.enabled !== 'boolean') continue
        if (!ALL_EVENT_TYPES.includes(raw.eventType as NotificationEventType)) {
          return reply.code(400).send({
            error: `Unknown event type: ${raw.eventType}`,
          })
        }
        updates.push({
          eventType: raw.eventType as NotificationEventType,
          enabled: raw.enabled,
        })
      }

      return { data: await updatePreferences(request.user.sub, updates) }
    },
  )

  /* Mark all as read */
app.post(
  '/api/notifications/mark-all-read',
  { preHandler: [authenticate] },
  async (request, reply) => {
    const result = await readAll(request.user.sub)
    return reply.code(200).send({ data: result })
  },
)

  /* Delete all read */
  app.delete(
    '/api/notifications/read',
    { preHandler: [authenticate] },
    async (request) => {
      return { data: await clearRead(request.user.sub) }
    },
  )

  /* Mark one as read */
  app.post(
    '/api/notifications/:id/read',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const result = await readOne(request.user.sub, id)
      if (!result.changed) {
        return reply.code(404).send({
          error: 'Notification not found or already read',
        })
      }
      return { data: result }
    },
  )

  /* Dismiss one */
  app.delete(
    '/api/notifications/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const result = await dismiss(request.user.sub, id)
      if (!result.removed) {
        return reply.code(404).send({ error: 'Notification not found' })
      }
      return { data: result }
    },
  )
}