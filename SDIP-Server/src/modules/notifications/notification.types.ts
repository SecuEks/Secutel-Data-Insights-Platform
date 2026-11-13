export const NOTIFICATION_EVENTS = {
  REPORT_GENERATED:     'report.generated',
  REPORT_EXPORT_READY:  'report.export.ready',
  DATA_UPLOAD_SUCCEEDED:'data.upload.succeeded',
  DATA_UPLOAD_FAILED:   'data.upload.failed',
  USER_INVITED:         'user.invited',
  USER_PASSWORD_CHANGED:'user.password_changed',
  USER_ROLE_CHANGED:    'user.role_changed',
  SYSTEM_ANNOUNCEMENT:  'system.announcement',
  REMINDER_DUE:         'reminder.due',
  WEEKLY_REPORT_ASSIGNMENT: 'report.weekly.assignment',
  WEEKLY_REPORT_FAILED: 'report.weekly.failed',
} as const

export type NotificationEventType =
  (typeof NOTIFICATION_EVENTS)[keyof typeof NOTIFICATION_EVENTS]

export const ALL_EVENT_TYPES = Object.values(
  NOTIFICATION_EVENTS,
) as NotificationEventType[]

export const EVENT_TYPE_META: Record<
  NotificationEventType,
  { label: string; description: string }
> = {
  'report.generated': {
    label: 'Report generated',
    description: 'When a report you requested is ready to view',
  },
  'report.export.ready': {
    label: 'Report export ready',
    description: 'When a PDF / Excel / CSV export has finished',
  },
  'data.upload.succeeded': {
    label: 'Data upload succeeded',
    description: 'When a workbook you uploaded has been processed',
  },
  'data.upload.failed': {
    label: 'Data upload failed',
    description: 'When an upload could not be processed',
  },
  'user.invited': {
    label: 'User invited',
    description: 'When someone invites you to the platform',
  },
  'user.password_changed': {
    label: 'Password changed',
    description: 'Security notice when your password changes',
  },
  'user.role_changed': {
    label: 'Role changed',
    description: 'When your access level is updated',
  },
  'system.announcement': {
    label: 'System announcements',
    description: 'Important notices from administrators',
  },
  'reminder.due': {
    label: 'Personal reminders',
    description: 'When one of your scheduled reminders is due',
  },
  'report.weekly.assignment': {
    label: 'Weekly report assignments',
    description: 'When a Monday report is assigned or generated for you',
  },
  'report.weekly.failed': {
    label: 'Weekly report schedule issues',
    description: 'When a scheduled report could not be generated',
  },
}

export type NotificationRow = {
  id: string
  user_id: string
  event_type: string
  title: string
  body: string | null
  link: string | null
  read_at: string | null
  created_at: string
}

export type Notification = {
  id: string
  eventType: string
  title: string
  body: string | null
  link: string | null
  readAt: string | null
  createdAt: string
}

export type NotificationPreference = {
  eventType: NotificationEventType
  enabled: boolean
}

export function toNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    eventType: row.event_type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.read_at,
    createdAt: row.created_at,
  }
}