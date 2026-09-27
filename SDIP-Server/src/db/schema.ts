import { db } from './client.js'

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    role TEXT NOT NULL DEFAULT 'AGENT',
    password_hash TEXT,
    oauth_provider TEXT,
    oauth_subject TEXT,
    two_factor_enabled INTEGER NOT NULL DEFAULT 0,
    two_factor_secret TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS datasets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    source_type TEXT,
    mapping_template TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (created_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS data_files (
    id TEXT PRIMARY KEY,
    dataset_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    original_filename TEXT,
    file_type TEXT,
    file_size INTEGER,
    storage_path TEXT,
    original_headers TEXT,
    mapping_used TEXT,
    validation_results TEXT,
    status TEXT NOT NULL DEFAULT 'UPLOADED',
    uploaded_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (dataset_id) REFERENCES datasets(id),
    FOREIGN KEY (uploaded_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS processed_records (
    id TEXT PRIMARY KEY,
    dataset_id TEXT NOT NULL,
    source_file_id TEXT,
    source_row_number INTEGER,
    raw_data TEXT,
    normalized_data TEXT,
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
`)

/*
 * ------------------------------------------------------------------
 * DATABASE MIGRATIONS
 * ------------------------------------------------------------------
 *
 * These migrations are required because CREATE TABLE IF NOT EXISTS
 * does NOT modify an existing SQLite table.
 */

/*
 * Add report_type to existing reports tables.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN report_type TEXT;
  `)
} catch {
  // Column already exists.
}

/*
 * Add file_id to existing reports tables.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN file_id TEXT;
  `)
} catch {
  // Column already exists.
}

/*
 * Add description to existing reports tables if required.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN description TEXT;
  `)
} catch {
  // Column already exists.
}

/*
 * Add filters to existing reports tables if required.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN filters TEXT;
  `)
} catch {
  // Column already exists.
}

/*
 * Add period_start to existing reports tables if required.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN period_start TEXT;
  `)
} catch {
  // Column already exists.
}

/*
 * Add period_end to existing reports tables if required.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN period_end TEXT;
  `)
} catch {
  // Column already exists.
}

/*
 * Add version to existing reports tables if required.
 */
try {
  db.exec(`
    ALTER TABLE reports
    ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
  `)
} catch {
  // Column already exists.
}

/*
 * ------------------------------------------------------------------
 * INDEXES
 * ------------------------------------------------------------------
 */

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_datasets_created_by
    ON datasets(created_by);

  CREATE INDEX IF NOT EXISTS idx_data_files_dataset_id
    ON data_files(dataset_id);

  CREATE INDEX IF NOT EXISTS idx_processed_records_dataset_id
    ON processed_records(dataset_id);

  CREATE INDEX IF NOT EXISTS idx_processed_records_source_file_id
    ON processed_records(source_file_id);

  CREATE INDEX IF NOT EXISTS idx_reports_dataset_id
    ON reports(dataset_id);

  CREATE INDEX IF NOT EXISTS idx_reports_file_id
    ON reports(file_id);

  CREATE INDEX IF NOT EXISTS idx_reports_created_by
    ON reports(created_by);

  CREATE INDEX IF NOT EXISTS idx_reports_created_at
    ON reports(created_at);

  CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id
    ON audit_logs(user_id);

  CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
    ON audit_logs(created_at);
`)