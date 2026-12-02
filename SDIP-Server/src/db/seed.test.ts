import assert from 'node:assert/strict'
import { compareSync } from 'bcryptjs'
import test from 'node:test'
import type { db } from './client.js'
import { seedProductionAdmin } from './seed.js'

function createFakeDatabase(hasData: boolean) {
  const statements: Array<{ sql: string; args: unknown[] }> = []
  const checks: string[] = []
  const database = {
    prepare(sql: string) {
      return {
        async get() {
          checks.push(sql)
          assert.match(sql, /AS has_data/)
          return { has_data: hasData }
        },
        async run(...args: unknown[]) {
          statements.push({ sql, args })
          return { changes: 1 }
        },
      }
    },
  } as unknown as typeof db

  return { database, statements, checks }
}

test('production seed creates only the password-change-required SUPER_ADMIN', async () => {
  const { database, statements, checks } = createFakeDatabase(false)
  const password = 'unique-production-password'
  const now = '2026-12-02T10:00:00.000Z'

  assert.equal(await seedProductionAdmin(database, password, now), true)
  assert.equal(statements.length, 1)

  const [insert] = statements
  assert.match(insert.sql, /INSERT INTO users/)
  assert.match(insert.sql, /NULL, NULL, 'SUPER_ADMIN', 1/)
  assert.match(insert.sql, /@password_hash, 1, @created_at, @updated_at/)
  const [admin] = insert.args as [Record<string, unknown>]
  assert.equal(admin.id, 'sdip-production-super-admin')
  assert.equal(admin.email, 'moses@secutel.co.za')
  assert.equal(admin.created_at, now)
  assert.equal(admin.updated_at, now)
  assert.equal(compareSync(password, String(admin.password_hash)), true)

  for (const table of [
    'users', 'user_sessions', 'datasets', 'data_files', 'processed_records',
    'reports', 'invitations', 'audit_logs', 'system_settings', 'app_settings',
    'integration_sources', 'site_regions', 'notification_preferences',
    'notifications', 'user_reminders', 'weekly_report_runs',
  ]) {
    assert.match(checks[0], new RegExp(`SELECT 1 FROM ${table}`))
  }
})

test('production seed does not add an administrator to a non-empty database', async () => {
  const { database, statements } = createFakeDatabase(true)

  assert.equal(await seedProductionAdmin(database, undefined), false)
  assert.deepEqual(statements, [])
})
