// import Database from 'better-sqlite3'
// import path from 'node:path'
// import { fileURLToPath } from 'node:url'

// const __filename = fileURLToPath(import.meta.url)
// const __dirname = path.dirname(__filename)

// /*
//  * SQLite database location:
//  *
//  * SDIP-Server/
//  * ├── data/
//  * │   └── sdip.sqlite
//  * └── src/
//  *     └── db/
//  *         └── client.ts
//  */
// const dataDirectory = path.resolve(
//   __dirname,
//   '../../data',
// )

// const databasePath = path.join(
//   dataDirectory,
//   'sdip.sqlite',
// )

// /*
//  * Ensure the data directory exists.
//  *
//  * better-sqlite3 can create the database file,
//  * but the directory itself must already exist.
//  */
// import fs from 'node:fs'

// fs.mkdirSync(dataDirectory, {
//   recursive: true,
// })

// /*
//  * Open the existing SDIP SQLite database.
//  */
// export const db: Database.Database =
//   new Database(databasePath)

// /*
//  * SQLite configuration.
//  */
// db.pragma('journal_mode = WAL')
// db.pragma('foreign_keys = ON')

// /*
//  * ------------------------------------------------------------------
//  * DATABASE INITIALISATION
//  * ------------------------------------------------------------------
//  *
//  * CREATE TABLE IF NOT EXISTS protects new installations.
//  *
//  * ALTER TABLE migrations handle databases that were created by an
//  * older version of SDIP.
//  */

// /*
//  * USERS
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS users (
//     id TEXT PRIMARY KEY,
//     email TEXT NOT NULL UNIQUE,
//     name TEXT,
//     role TEXT NOT NULL DEFAULT 'AGENT',
//     password_hash TEXT,
//     oauth_provider TEXT,
//     oauth_subject TEXT,
//     two_factor_enabled INTEGER NOT NULL DEFAULT 0,
//     two_factor_secret TEXT,
//     is_active INTEGER NOT NULL DEFAULT 1,
//     created_at TEXT NOT NULL,
//     updated_at TEXT NOT NULL
//   );
// `)

// /*
//  * DATASETS
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS datasets (
//     id TEXT PRIMARY KEY,
//     name TEXT NOT NULL,
//     description TEXT,
//     source_type TEXT,
//     mapping_template TEXT,
//     created_by TEXT,
//     created_at TEXT NOT NULL,
//     updated_at TEXT NOT NULL,
//     FOREIGN KEY (created_by) REFERENCES users(id)
//   );
// `)

// /*
//  * DATA FILES
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS data_files (
//     id TEXT PRIMARY KEY,
//     dataset_id TEXT NOT NULL,
//     filename TEXT NOT NULL,
//     original_filename TEXT,
//     file_type TEXT,
//     file_size INTEGER,
//     storage_path TEXT,
//     original_headers TEXT,
//     mapping_used TEXT,
//     validation_results TEXT,
//     status TEXT NOT NULL DEFAULT 'UPLOADED',
//     uploaded_by TEXT,
//     created_at TEXT NOT NULL,
//     updated_at TEXT NOT NULL,
//     FOREIGN KEY (dataset_id) REFERENCES datasets(id),
//     FOREIGN KEY (uploaded_by) REFERENCES users(id)
//   );
// `)

// /*
//  * PROCESSED RECORDS
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS processed_records (
//     id TEXT PRIMARY KEY,
//     dataset_id TEXT NOT NULL,
//     source_file_id TEXT,
//     source_row_number INTEGER,
//     raw_data TEXT,
//     normalized_data TEXT,
//     created_at TEXT NOT NULL,
//     FOREIGN KEY (dataset_id) REFERENCES datasets(id),
//     FOREIGN KEY (source_file_id) REFERENCES data_files(id)
//   );
// `)

// /*
//  * REPORTS
//  *
//  * New installations get the complete structure immediately.
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS reports (
//     id TEXT PRIMARY KEY,
//     name TEXT NOT NULL,
//     description TEXT,
//     report_type TEXT,
//     dataset_id TEXT,
//     file_id TEXT,
//     created_by TEXT,
//     filters TEXT,
//     period_start TEXT,
//     period_end TEXT,
//     version INTEGER NOT NULL DEFAULT 1,
//     created_at TEXT NOT NULL,
//     updated_at TEXT NOT NULL,
//     FOREIGN KEY (dataset_id) REFERENCES datasets(id),
//     FOREIGN KEY (file_id) REFERENCES data_files(id),
//     FOREIGN KEY (created_by) REFERENCES users(id)
//   );
// `)

// /*
//  * ------------------------------------------------------------------
//  * REPORT TABLE MIGRATIONS
//  * ------------------------------------------------------------------
//  *
//  * Your existing database was created before report_type and file_id
//  * were added. These ALTER TABLE statements upgrade that existing
//  * database without deleting existing reports.
//  */

// /*
//  * report_type
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN report_type TEXT;
//   `)
// } catch (error) {
//   /*
//    * SQLite throws an error if the column already exists.
//    * Ignore only that expected case.
//    */
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * file_id
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN file_id TEXT;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * description
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN description TEXT;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * filters
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN filters TEXT;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * period_start
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN period_start TEXT;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * period_end
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN period_end TEXT;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * version
//  */
// try {
//   db.exec(`
//     ALTER TABLE reports
//     ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * ------------------------------------------------------------------
//  * OTHER TABLE MIGRATIONS
//  * ------------------------------------------------------------------
//  */

// /*
//  * Ensure processed_records has source_file_id.
//  */
// try {
//   db.exec(`
//     ALTER TABLE processed_records
//     ADD COLUMN source_file_id TEXT;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * Ensure processed_records has source_row_number.
//  */
// try {
//   db.exec(`
//     ALTER TABLE processed_records
//     ADD COLUMN source_row_number INTEGER;
//   `)
// } catch (error) {
//   const message =
//     error instanceof Error
//       ? error.message
//       : ''

//   if (
//     !message.includes(
//       'duplicate column name',
//     )
//   ) {
//     throw error
//   }
// }

// /*
//  * ------------------------------------------------------------------
//  * INVITATIONS
//  * ------------------------------------------------------------------
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS invitations (
//     id TEXT PRIMARY KEY,
//     email TEXT NOT NULL,
//     role TEXT NOT NULL,
//     token TEXT NOT NULL UNIQUE,
//     invited_by TEXT,
//     expires_at TEXT NOT NULL,
//     accepted_at TEXT,
//     created_at TEXT NOT NULL,
//     FOREIGN KEY (invited_by) REFERENCES users(id)
//   );
// `)

// /*
//  * ------------------------------------------------------------------
//  * AUDIT LOGS
//  * ------------------------------------------------------------------
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS audit_logs (
//     id TEXT PRIMARY KEY,
//     user_id TEXT,
//     action TEXT NOT NULL,
//     entity_type TEXT,
//     entity_id TEXT,
//     details TEXT,
//     created_at TEXT NOT NULL,
//     FOREIGN KEY (user_id) REFERENCES users(id)
//   );
// `)

// /*
//  * ------------------------------------------------------------------
//  * SYSTEM SETTINGS
//  * ------------------------------------------------------------------
//  */
// db.exec(`
//   CREATE TABLE IF NOT EXISTS system_settings (
//     key TEXT PRIMARY KEY,
//     value TEXT,
//     updated_at TEXT NOT NULL
//   );
// `)

// /*
//  * ------------------------------------------------------------------
//  * INDEXES
//  * ------------------------------------------------------------------
//  */
// db.exec(`
//   CREATE INDEX IF NOT EXISTS idx_datasets_created_by
//     ON datasets(created_by);

//   CREATE INDEX IF NOT EXISTS idx_data_files_dataset_id
//     ON data_files(dataset_id);

//   CREATE INDEX IF NOT EXISTS idx_processed_records_dataset_id
//     ON processed_records(dataset_id);

//   CREATE INDEX IF NOT EXISTS idx_processed_records_source_file_id
//     ON processed_records(source_file_id);

//   CREATE INDEX IF NOT EXISTS idx_reports_dataset_id
//     ON reports(dataset_id);

//   CREATE INDEX IF NOT EXISTS idx_reports_file_id
//     ON reports(file_id);

//   CREATE INDEX IF NOT EXISTS idx_reports_created_by
//     ON reports(created_by);

//   CREATE INDEX IF NOT EXISTS idx_reports_created_at
//     ON reports(created_at);

//   CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id
//     ON audit_logs(user_id);

//   CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
//     ON audit_logs(created_at);
// `)

// /*
//  * ------------------------------------------------------------------
//  * DATABASE DIAGNOSTIC
//  * ------------------------------------------------------------------
//  *
//  * This prints the actual reports columns when the server starts.
//  * It lets us immediately verify that the migration worked.
//  */
// const reportColumns = db
//   .prepare(`
//     PRAGMA table_info(reports)
//   `)
//   .all() as Array<{
//     cid: number
//     name: string
//     type: string
//     notnull: number
//     dflt_value: unknown
//     pk: number
//   }>

// console.log(
//   'SDIP reports table columns:',
//   reportColumns.map(
//     (column) => column.name,
//   ),
// )

// console.log(
//   'SDIP SQLite database:',
//   databasePath,
// )

// /*
//  * Close database gracefully.
//  */
// export function closeDatabase() {
//   db.close()
// }

import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

/*
 * SQLite database location:
 *
 *   SDIP-Server/
 *   ├── data/
 *   │   └── sdip.sqlite
 *   └── src/db/client.ts
 */
const dataDirectory = path.resolve(__dirname, '../../data')
const databasePath = path.join(dataDirectory, 'sdip.sqlite')

// better-sqlite3 creates the file but not its parent directory.
fs.mkdirSync(dataDirectory, { recursive: true })

export const db: Database.Database = new Database(databasePath)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

console.log('SDIP SQLite database:', databasePath)

export function closeDatabase() {
  db.close()
}