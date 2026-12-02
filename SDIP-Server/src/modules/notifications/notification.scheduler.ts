import { db } from '../../db/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { buildReport } from '../reports/report.service.js'
import { createReport } from '../reports/report.repository.js'
import type { ReportType } from '../reports/report-profile.service.js'
import { notify } from './notification.service.js'
import { NOTIFICATION_EVENTS } from './notification.types.js'
import { runDataRetention } from '../data/retention.service.js'
import {
  fireReminder,
  listEnabledReminders,
  type ReminderRecord,
} from './reminder.service.js'

const TIME_ZONE = 'Africa/Johannesburg'
const REPORTS = [
  { type: 'INACTIVE_CAMERAS', dataset: 'Inactive Cameras', title: 'Inactive Cameras' },
  { type: 'VV_MAINTENANCE', dataset: 'VV Maintenance', title: 'VV Maintenance' },
  { type: 'CONFIGURATION_ERRORS', dataset: 'Configuration Errors', title: 'Configuration Errors' },
] as const satisfies ReadonlyArray<{ type: ReportType; dataset: string; title: string }>

type LocalTime = { date: string; time: string; weekday: number }

function getLocalTime(now: Date): LocalTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? ''
  const date = `${part('year')}-${part('month')}-${part('day')}`
  const weekdayText = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    weekday: 'short',
  }).format(now)
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekdayText)
  return { date, time: `${part('hour')}:${part('minute')}`, weekday }
}

function dateOffset(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const result = new Date(Date.UTC(year, month - 1, day + days))
  return result.toISOString().slice(0, 10)
}

function getDueReminderOccurrence(
  reminder: ReminderRecord,
  local: LocalTime,
): string | null {
  if (reminder.repeat_type === 'ONCE') {
    if (!reminder.due_date || reminder.due_date > local.date) return null
    if (reminder.due_date === local.date && local.time < reminder.due_time) return null
    return reminder.due_date
  }
  if (reminder.weekday === null) return null
  let daysSince = (local.weekday - reminder.weekday + 7) % 7
  if (daysSince === 0 && local.time < reminder.due_time) daysSince = 7
  const occurrenceDate = dateOffset(local.date, -daysSince)
  const created = getLocalTime(new Date(reminder.created_at))
  if (created.date > occurrenceDate ||
    (created.date === occurrenceDate && created.time >= reminder.due_time)) {
    return null
  }
  return reminder.last_fired_for && reminder.last_fired_for >= occurrenceDate
    ? null
    : occurrenceDate
}

function mondayDate(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const current = new Date(Date.UTC(year, month - 1, day))
  const offset = (current.getUTCDay() + 6) % 7
  current.setUTCDate(current.getUTCDate() - offset)
  return current.toISOString().slice(0, 10)
}

async function findLatestFiles(datasetName: string) {
  const dataset = await db.prepare(`
    SELECT id FROM datasets
    WHERE lower(trim(name)) = lower(trim(?)) AND status = 'ACTIVE'
    LIMIT 1
  `).get(datasetName) as { id: string } | undefined
  if (!dataset) return null
  const files = await db.prepare(`
    SELECT id, filename
    FROM data_files
    WHERE dataset_id = ? AND status = 'PROCESSED' AND record_count > 0
    ORDER BY COALESCE(processed_at, uploaded_at) DESC, uploaded_at DESC
    LIMIT 2
  `).all(dataset.id) as Array<{ id: string; filename: string }>
  return { datasetId: dataset.id, files }
}

async function activeServiceDeskUsers(): Promise<Array<{ id: string }>> {
  return await db.prepare(`
    SELECT id FROM users
    WHERE upper(role) = 'SERVICE_DESK' AND is_active = 1 AND deleted_at IS NULL
    ORDER BY lower(email), id
  `).all() as Array<{ id: string }>
}

function weekNumber(monday: string): number {
  const [year = 0, month = 1, day = 1] = monday.split('-').map(Number)
  return Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(2024, 0, 1)) / 604800000)
}

async function runMondayReports(local: LocalTime): Promise<void> {
  if (local.weekday !== 1 || local.time < '09:00') return
  const weekStart = mondayDate(local.date)
  const now = new Date().toISOString()
  const claimed = await db.prepare(`
    INSERT INTO weekly_report_runs (week_start, status, started_at)
    VALUES (?, 'RUNNING', ?)
    ON CONFLICT(week_start) DO UPDATE SET
      status = 'RUNNING', started_at = ?, completed_at = NULL, detail = NULL
    WHERE weekly_report_runs.status = 'FAILED'
      OR (weekly_report_runs.status = 'RUNNING'
        AND weekly_report_runs.started_at < NOW() - INTERVAL '15 minutes')
  `).run(weekStart, now, now)
  if (claimed.changes === 0) return

  const details: string[] = []
  try {
  const users = await activeServiceDeskUsers()
  const mondayIndex = weekNumber(weekStart)

  if (users.length === 0) {
    const message = 'No active Service Desk users were available for assignment.'
    details.push(message)
    const admins = await db.prepare(`
      SELECT id FROM users
      WHERE upper(role) IN ('SUPER_ADMIN', 'ADMIN') AND is_active = 1 AND deleted_at IS NULL
    `).all() as Array<{ id: string }>
    if (admins.length) {
      await notify({
        userIds: admins.map((user) => user.id),
        eventType: NOTIFICATION_EVENTS.WEEKLY_REPORT_FAILED,
        title: 'Weekly reports were not assigned',
        body: message,
        link: '/reports',
      })
    }
  } else {
    for (const [index, report] of REPORTS.entries()) {
      const assigneeIndex = ((mondayIndex + index) % users.length + users.length) % users.length
      const assignee = users[assigneeIndex]
      if (!assignee) continue
      const source = await findLatestFiles(report.dataset)
      const files = source?.files ?? []
      const requiredFiles = report.type === 'CONFIGURATION_ERRORS' ? 2 : 1
      if (files.length < requiredFiles) {
        const message = files.length === 0
          ? `No eligible processed file was found in the ${report.dataset} dataset.`
          : `A second eligible processed file is required for ${report.title}.`
        details.push(`${report.title}: skipped; ${message}`)
        await notify({
          userIds: assignee.id,
          eventType: NOTIFICATION_EVENTS.WEEKLY_REPORT_FAILED,
          title: `${report.title} report skipped`,
          body: message,
          link: '/reports',
        })
        continue
      }

      try {
        const primaryFile = files[0]
        const secondaryFile = report.type === 'CONFIGURATION_ERRORS' ? files[1] : undefined
        if (!source || !primaryFile || (report.type === 'CONFIGURATION_ERRORS' && !secondaryFile)) {
          throw new Error('Required processed source files are unavailable.')
        }
        const reportName = `${report.title} - Weekly ${weekStart}`
        const existing = await db.prepare(`
          SELECT id FROM reports
          WHERE name = ? AND report_type = ? AND created_by = ?
          LIMIT 1
        `).get(reportName, report.type, assignee.id) as { id: string } | undefined
        if (existing) {
          details.push(`${report.title}: already generated for this week.`)
          await notify({
            userIds: assignee.id,
            eventType: NOTIFICATION_EVENTS.WEEKLY_REPORT_ASSIGNMENT,
            title: `${report.title} weekly report is ready`,
            body: 'The Monday report is available in Reports.',
            link: '/reports',
          })
          continue
        }
        const result = await buildReport(
          report.type,
          source.datasetId,
          primaryFile.id,
          'CLEAN',
          undefined,
          undefined,
          undefined,
          secondaryFile?.id,
        )
        const saved = await createReport({
          name: reportName,
          reportType: report.type,
          datasetId: result.datasetId,
          fileId: primaryFile.id,
          secondaryFileId: secondaryFile?.id ?? null,
          createdBy: assignee.id,
          filters: null,
          periodStart: result.periodStart,
          periodEnd: result.periodEnd,
          cleaningMode: 'CLEAN',
        })
        if (!saved) throw new Error('Report could not be saved.')
        await recordAudit({
          userId: assignee.id,
          action: 'report.weekly.generate',
          entityType: 'report',
          entityId: saved.id,
          details: { name: reportName, reportType: report.type, weekStart },
        })
        details.push(`${report.title}: generated for Service Desk staff.`)
        await notify({
          userIds: assignee.id,
          eventType: NOTIFICATION_EVENTS.WEEKLY_REPORT_ASSIGNMENT,
          title: `${report.title} weekly report is ready`,
          body: `The Monday report was generated using ${primaryFile.filename}.`,
          link: '/reports',
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Report generation failed.'
        details.push(`${report.title}: failed; ${message}`)
        await notify({
          userIds: assignee.id,
          eventType: NOTIFICATION_EVENTS.WEEKLY_REPORT_FAILED,
          title: `${report.title} report could not be generated`,
          body: message,
          link: '/reports',
        })
        console.error(`[notifications] weekly ${report.type} generation failed:`, error)
      }
    }
  }

  } catch (error) {
    await db.prepare(`
      UPDATE weekly_report_runs
      SET status = 'FAILED', completed_at = ?, detail = ?
      WHERE week_start = ?
    `).run(
      new Date().toISOString(),
      JSON.stringify([error instanceof Error ? error.message : 'Unexpected scheduler failure.']),
      weekStart,
    )
    throw error
  }

  await db.prepare(`
    UPDATE weekly_report_runs
    SET status = 'COMPLETED', completed_at = ?, detail = ?
    WHERE week_start = ?
  `).run(new Date().toISOString(), JSON.stringify(details), weekStart)
}

async function runSchedulerTick(now = new Date()): Promise<void> {
  const local = getLocalTime(now)
  for (const reminder of await listEnabledReminders()) {
    const occurrenceDate = getDueReminderOccurrence(reminder, local)
    if (occurrenceDate) await fireReminder(reminder, occurrenceDate)
  }
  await runMondayReports(local)
}

export function startNotificationScheduler(): () => void {
  let running = false
  let lastRetentionDate: string | null = null
  const tick = async () => {
    if (running) return
    running = true
    try {
      const now = new Date()
      const local = getLocalTime(now)
      if (local.time >= '02:00' && lastRetentionDate !== local.date) {
        try {
          const result = await runDataRetention(now)
          lastRetentionDate = local.date
          console.info(
            `[retention] pruned records=${result.records}, files=${result.files}, reports=${result.reports}, ` +
            `auditLogs=${result.auditLogs}, notifications=${result.notifications}, invitations=${result.invitations}, ` +
            `sessions=${result.sessions}, weeklyRuns=${result.weeklyRuns}; cutoff=${result.cutoff}`,
          )
        } catch (error) {
          console.error('[retention] daily cleanup failed:', error)
        }
      }
      await runSchedulerTick(now)
    } catch (error) {
      console.error('[notifications] scheduler tick failed:', error)
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => void tick(), 30_000)
  timer.unref()
  void tick()
  return () => clearInterval(timer)
}
