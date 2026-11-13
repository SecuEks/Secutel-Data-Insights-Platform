import { randomUUID } from 'node:crypto'
import { db } from '../../db/client.js'
import { insertNotification, isEnabled } from './notification.repository.js'
import { NOTIFICATION_EVENTS } from './notification.types.js'

export type ReminderRecord = {
  id: string
  user_id: string
  title: string
  notes: string | null
  repeat_type: 'ONCE' | 'WEEKLY'
  due_date: string | null
  weekday: number | null
  due_time: string
  enabled: number
  completed_at: string | null
  last_fired_for: string | null
  created_at: string
  updated_at: string
}

export function listReminders(userId: string): ReminderRecord[] {
  return db.prepare(`
    SELECT id, user_id, title, notes, repeat_type, due_date, weekday, due_time,
           enabled, completed_at, last_fired_for, created_at, updated_at
    FROM user_reminders
    WHERE user_id = ?
    ORDER BY enabled DESC, due_date, weekday, due_time, created_at DESC
  `).all(userId) as ReminderRecord[]
}

export function createReminder(input: {
  userId: string
  title: string
  notes?: string | null
  repeatType: 'ONCE' | 'WEEKLY'
  dueDate?: string | null
  weekday?: number | null
  dueTime: string
}): ReminderRecord {
  const id = randomUUID()
  const now = new Date().toISOString()
  db.prepare(`
    INSERT INTO user_reminders (
      id, user_id, title, notes, repeat_type, due_date, weekday, due_time,
      created_at, updated_at
    ) VALUES (
      @id, @userId, @title, @notes, @repeatType, @dueDate, @weekday, @dueTime,
      @now, @now
    )
  `).run({
    id,
    userId: input.userId,
    title: input.title,
    notes: input.notes ?? null,
    repeatType: input.repeatType,
    dueDate: input.repeatType === 'ONCE' ? input.dueDate ?? null : null,
    weekday: input.repeatType === 'WEEKLY' ? input.weekday ?? null : null,
    dueTime: input.dueTime,
    now,
  })
  return db.prepare('SELECT * FROM user_reminders WHERE id = ?').get(id) as ReminderRecord
}

export function setReminderEnabled(userId: string, id: string, enabled: boolean): boolean {
  const result = db.prepare(`
    UPDATE user_reminders
    SET enabled = ?, updated_at = ?
    WHERE id = ? AND user_id = ? AND completed_at IS NULL
  `).run(enabled ? 1 : 0, new Date().toISOString(), id, userId)
  return result.changes > 0
}

export function deleteReminder(userId: string, id: string): boolean {
  const result = db.prepare(
    'DELETE FROM user_reminders WHERE id = ? AND user_id = ?',
  ).run(id, userId)
  return result.changes > 0
}

export function listEnabledReminders(): ReminderRecord[] {
  return db.prepare(`
    SELECT id, user_id, title, notes, repeat_type, due_date, weekday, due_time,
           enabled, completed_at, last_fired_for, created_at, updated_at
    FROM user_reminders
    WHERE enabled = 1 AND completed_at IS NULL
  `).all() as ReminderRecord[]
}

export function fireReminder(reminder: ReminderRecord, occurrenceDate: string): boolean {
  const transaction = db.transaction(() => {
    const result = reminder.repeat_type === 'ONCE'
      ? db.prepare(`
          UPDATE user_reminders
          SET enabled = 0, completed_at = ?, last_fired_for = ?, updated_at = ?
          WHERE id = ? AND enabled = 1 AND completed_at IS NULL
        `).run(new Date().toISOString(), occurrenceDate, new Date().toISOString(), reminder.id)
      : db.prepare(`
          UPDATE user_reminders
          SET last_fired_for = ?, updated_at = ?
          WHERE id = ? AND enabled = 1 AND completed_at IS NULL
            AND (last_fired_for IS NULL OR last_fired_for < ?)
        `).run(occurrenceDate, new Date().toISOString(), reminder.id, occurrenceDate)

    if (result.changes === 0) return false

    if (isEnabled(reminder.user_id, NOTIFICATION_EVENTS.REMINDER_DUE)) {
      insertNotification({
        userId: reminder.user_id,
        eventType: NOTIFICATION_EVENTS.REMINDER_DUE,
        title: reminder.title,
        body: reminder.notes || 'Your scheduled reminder is due.',
        link: '/profile?tab=notifications',
      })
    }
    return true
  })
  return transaction()
}
