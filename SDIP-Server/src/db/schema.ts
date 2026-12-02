import { db } from './client.js'

export async function ensureSchema() {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      first_name TEXT,
      last_name TEXT,
      name TEXT,
      role TEXT NOT NULL DEFAULT 'AGENT',
      password_hash TEXT,
      oauth_provider TEXT,
      oauth_subject TEXT,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0,
      two_factor_secret TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT,
      deletion_reason TEXT,
      last_login_at TEXT,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      refresh_token TEXT NOT NULL UNIQUE,
      user_agent TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      source_type TEXT,
      mapping_template TEXT,
      expected_columns TEXT NOT NULL DEFAULT '[]',
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS data_files (
      id TEXT PRIMARY KEY,
      dataset_id TEXT,
      filename TEXT NOT NULL,
      file_type TEXT,
      file_size INTEGER,
      uploaded_by TEXT,
      record_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'UPLOADED',
      source TEXT,
      storage_path TEXT,
      uploaded_at TEXT NOT NULL,
      processed_at TEXT,
      error_message TEXT,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id),
      FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS processed_records (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      source_file_id TEXT,
      source_row_number INTEGER,
      record_date TEXT,
      agent TEXT,
      team TEXT,
      department TEXT,
      region TEXT,
      owner TEXT,
      status TEXT,
      category TEXT,
      value REAL NOT NULL DEFAULT 0,
      quantity REAL NOT NULL DEFAULT 0,
      raw_data TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id),
      FOREIGN KEY (source_file_id) REFERENCES data_files(id)
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      report_type TEXT,
      dataset_id TEXT,
      file_id TEXT,
      created_by TEXT,
      filters TEXT,
      period_start TEXT,
      period_end TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id),
      FOREIGN KEY (file_id) REFERENCES data_files(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS invitations (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      invited_by TEXT,
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (invited_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS integration_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      auth_type TEXT NOT NULL,
      endpoint TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_checked_at TEXT,
      endpoint_valid INTEGER,
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS site_regions (
      site_name TEXT PRIMARY KEY,
      owner_name TEXT,
      province TEXT,
      region TEXT,
      senior TEXT,
      source TEXT NOT NULL DEFAULT 'AUTO',
      updated_at TEXT NOT NULL
    );

        CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, event_type),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      link TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS user_reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT,
      repeat_type TEXT NOT NULL CHECK (repeat_type IN ('ONCE', 'WEEKLY')),
      due_date TEXT,
      weekday INTEGER,
      due_time TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      completed_at TEXT,
      last_fired_for TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_user_reminders_due
      ON user_reminders(enabled, repeat_type, due_date, weekday, due_time);

    CREATE TABLE IF NOT EXISTS weekly_report_runs (
      week_start TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      detail TEXT
    );

  `)

  const migrations: Array<{ name: string; sql: string }> = [
    { name: 'users.first_name',            sql: `ALTER TABLE users ADD COLUMN first_name TEXT` },
    { name: 'users.last_name',             sql: `ALTER TABLE users ADD COLUMN last_name TEXT` },
    { name: 'users.deleted_at',            sql: `ALTER TABLE users ADD COLUMN deleted_at TEXT` },
    { name: 'users.deletion_reason',       sql: `ALTER TABLE users ADD COLUMN deletion_reason TEXT` },
    { name: 'users.last_login_at',         sql: `ALTER TABLE users ADD COLUMN last_login_at TEXT` },
    { name: 'users.must_change_password',  sql: `ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0` },
    { name: 'datasets.status',             sql: `ALTER TABLE datasets ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE'` },
    { name: 'datasets.expected_columns',   sql: `ALTER TABLE datasets ADD COLUMN expected_columns TEXT NOT NULL DEFAULT '[]'` },
    { name: 'data_files.record_count',     sql: `ALTER TABLE data_files ADD COLUMN record_count INTEGER NOT NULL DEFAULT 0` },
    { name: 'data_files.source',           sql: `ALTER TABLE data_files ADD COLUMN source TEXT` },
    { name: 'data_files.uploaded_at',      sql: `ALTER TABLE data_files ADD COLUMN uploaded_at TEXT` },
    { name: 'data_files.processed_at',     sql: `ALTER TABLE data_files ADD COLUMN processed_at TEXT` },
    { name: 'data_files.error_message',    sql: `ALTER TABLE data_files ADD COLUMN error_message TEXT` },
    { name: 'processed_records.record_date', sql: `ALTER TABLE processed_records ADD COLUMN record_date TEXT` },
    { name: 'processed_records.agent',       sql: `ALTER TABLE processed_records ADD COLUMN agent TEXT` },
    { name: 'processed_records.team',        sql: `ALTER TABLE processed_records ADD COLUMN team TEXT` },
    { name: 'processed_records.department',  sql: `ALTER TABLE processed_records ADD COLUMN department TEXT` },
    { name: 'processed_records.region',      sql: `ALTER TABLE processed_records ADD COLUMN region TEXT` },
    { name: 'processed_records.owner',       sql: `ALTER TABLE processed_records ADD COLUMN owner TEXT` },
    { name: 'site_regions.owner_name',        sql: `ALTER TABLE site_regions ADD COLUMN owner_name TEXT` },
    { name: 'processed_records.status',      sql: `ALTER TABLE processed_records ADD COLUMN status TEXT` },
    { name: 'processed_records.category',    sql: `ALTER TABLE processed_records ADD COLUMN category TEXT` },
    { name: 'processed_records.value',       sql: `ALTER TABLE processed_records ADD COLUMN value REAL NOT NULL DEFAULT 0` },
    { name: 'processed_records.quantity',    sql: `ALTER TABLE processed_records ADD COLUMN quantity REAL NOT NULL DEFAULT 0` },
    { name: 'reports.report_type',           sql: `ALTER TABLE reports ADD COLUMN report_type TEXT` },
    { name: 'reports.file_id',               sql: `ALTER TABLE reports ADD COLUMN file_id TEXT` },
    { name: 'reports.description',           sql: `ALTER TABLE reports ADD COLUMN description TEXT` },
    { name: 'reports.filters',               sql: `ALTER TABLE reports ADD COLUMN filters TEXT` },
    { name: 'reports.period_start',          sql: `ALTER TABLE reports ADD COLUMN period_start TEXT` },
    { name: 'reports.period_end',            sql: `ALTER TABLE reports ADD COLUMN period_end TEXT` },
    { name: 'reports.version',               sql: `ALTER TABLE reports ADD COLUMN version INTEGER NOT NULL DEFAULT 1` },
    { name: 'users.must_change_password',  sql: `ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0` },
    { name: 'users.avatar_path',           sql: `ALTER TABLE users ADD COLUMN avatar_path TEXT` },
    { name: 'users.permissions_override', sql: `ALTER TABLE users ADD COLUMN permissions_override TEXT` },
    { name: 'data_files.warnings', sql: `ALTER TABLE data_files ADD COLUMN warnings TEXT` },
    { name: 'reports.cleaning_mode', sql: `ALTER TABLE reports ADD COLUMN cleaning_mode TEXT DEFAULT 'CLEAN'` },
    { name: 'reports.secondary_file_id', sql: `ALTER TABLE reports ADD COLUMN secondary_file_id TEXT` },
    { name: 'reports.report_family_config', sql: `ALTER TABLE reports ADD COLUMN report_family_config TEXT` },
    { name: 'data_files.uploaded_by_id', sql: `ALTER TABLE data_files ADD COLUMN uploaded_by_id TEXT` },
    { name: 'data_files.visible_at', sql: `ALTER TABLE data_files ADD COLUMN visible_at TEXT` },
    { name: 'data_files.uploaded_by_id', sql: `ALTER TABLE data_files ADD COLUMN uploaded_by_id TEXT` },
    { name: 'data_files.visible_at', sql: `ALTER TABLE data_files ADD COLUMN visible_at TEXT` },
    { name: 'reports.secondary_file_id', sql: `ALTER TABLE reports ADD COLUMN secondary_file_id TEXT` },
  ]

  for (const migration of migrations) {
    const sql = migration.sql.replace(
      ' ADD COLUMN ',
      ' ADD COLUMN IF NOT EXISTS ',
    )
    await db.exec(sql)
    console.log(`  ensured: ${migration.name}`)
  }

  await db.exec(`
    CREATE INDEX IF NOT EXISTS idx_datasets_created_by               ON datasets(created_by);
    CREATE INDEX IF NOT EXISTS idx_data_files_dataset_id             ON data_files(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_processed_records_dataset_id      ON processed_records(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_processed_records_source_file_id  ON processed_records(source_file_id);
    CREATE INDEX IF NOT EXISTS idx_processed_records_owner           ON processed_records(owner);
    CREATE INDEX IF NOT EXISTS idx_processed_records_record_date     ON processed_records(record_date);
    CREATE INDEX IF NOT EXISTS idx_processed_records_created_at      ON processed_records(created_at);
    CREATE INDEX IF NOT EXISTS idx_data_files_uploaded_at             ON data_files(uploaded_at);
    CREATE INDEX IF NOT EXISTS idx_reports_dataset_id                ON reports(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_reports_file_id                   ON reports(file_id);
    CREATE INDEX IF NOT EXISTS idx_reports_created_by                ON reports(created_by);
    CREATE INDEX IF NOT EXISTS idx_reports_created_at                ON reports(created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id                ON audit_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at             ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id             ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_refresh_token       ON user_sessions(refresh_token);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at          ON user_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_last_used_at        ON user_sessions(last_used_at);
    CREATE INDEX IF NOT EXISTS idx_invitations_created_at            ON invitations(created_at);
    CREATE INDEX IF NOT EXISTS idx_site_regions_region               ON site_regions(region);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_id             ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read           ON notifications(user_id, read_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_created_at          ON notifications(created_at);
    CREATE INDEX IF NOT EXISTS idx_notification_prefs_user_id        ON notification_preferences(user_id);
    CREATE INDEX IF NOT EXISTS idx_integration_sources_created_by   ON integration_sources(created_by);
    CREATE INDEX IF NOT EXISTS idx_weekly_report_runs_started_at     ON weekly_report_runs(started_at);

  `)

  console.log('SDIP schema applied.')
}

// CLI: `npm run migrate` → tsx src/db/schema.ts
if (process.argv[1]?.endsWith('schema.ts') || process.argv[1]?.endsWith('schema.js')) {
  await ensureSchema()
}