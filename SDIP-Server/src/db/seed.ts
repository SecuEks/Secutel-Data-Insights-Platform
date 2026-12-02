import 'dotenv/config'
import { hashSync } from 'bcryptjs'
import { db } from './client.js'
import { syncAutoMappings } from '../modules/dashboard/site-regions.service.js'

const SUPER_ADMIN_ID = 'sdip-local-super-admin'
const DEMO_DATASET_ID = 'sdip-demo-dataset'
const DEMO_FILE_ID = 'sdip-demo-file'
const LEGACY_TEST_DATASET_ID = '5d2d2a48-76db-43e5-a413-e2368351aba5'
const PRODUCTION_ADMIN_ID = 'sdip-production-super-admin'

const PRODUCTION_EMPTY_CHECK = `
  SELECT EXISTS (
    SELECT 1 FROM users
    UNION ALL SELECT 1 FROM user_sessions
    UNION ALL SELECT 1 FROM datasets
    UNION ALL SELECT 1 FROM data_files
    UNION ALL SELECT 1 FROM processed_records
    UNION ALL SELECT 1 FROM reports
    UNION ALL SELECT 1 FROM invitations
    UNION ALL SELECT 1 FROM audit_logs
    UNION ALL SELECT 1 FROM system_settings
    UNION ALL SELECT 1 FROM app_settings
    UNION ALL SELECT 1 FROM integration_sources
    UNION ALL SELECT 1 FROM site_regions
    UNION ALL SELECT 1 FROM notification_preferences
    UNION ALL SELECT 1 FROM notifications
    UNION ALL SELECT 1 FROM user_reminders
    UNION ALL SELECT 1 FROM weekly_report_runs
  ) AS has_data
`

const DATASETS = {
  VV_MAINTENANCE:       'ds-vv-maintenance',
  INACTIVE_CAMERAS:     'ds-inactive-cameras',
  CONFIGURATION_ERRORS: 'ds-configuration-errors',
  TOP_EVENT_GENERATORS: 'ds-top-event-generators',
} as const

const DATASET_META: Array<{ id: string; name: string; description: string }> = [
  { id: DATASETS.VV_MAINTENANCE,       name: 'VV Maintenance',       description: 'Weekly Visual Monitor maintenance export.' },
  { id: DATASETS.INACTIVE_CAMERAS,     name: 'Inactive Cameras',     description: 'Weekly inactive-camera report.' },
  { id: DATASETS.CONFIGURATION_ERRORS, name: 'Configuration Errors', description: 'Configuration error reports.' },
  { id: DATASETS.TOP_EVENT_GENERATORS, name: 'Top Event Generators', description: 'Top event generators by volume.' },
]

const FILENAME_TO_DATASET: Array<[RegExp, string]> = [
  [/vv\s*maintenance/i,      DATASETS.VV_MAINTENANCE],
  [/inactive\s*cameras?/i,   DATASETS.INACTIVE_CAMERAS],
  [/configuration\s*error/i, DATASETS.CONFIGURATION_ERRORS],
  [/top\s*event/i,           DATASETS.TOP_EVENT_GENERATORS],
]

/**
 * Seed only the initial production administrator, and only into an empty
 * application database. Development/demo seed data is deliberately separate.
 */
export async function seedProductionAdmin(
  database: typeof db = db,
  seedAdminPassword = process.env.SEED_ADMIN_PASSWORD,
  now = new Date().toISOString(),
): Promise<boolean> {
  const state = await database
    .prepare(PRODUCTION_EMPTY_CHECK)
    .get<{ has_data: boolean }>()

  if (state?.has_data) {
    console.warn('[seed] Production database is not empty; skipping initial admin seed.')
    return false
  }

  if (!seedAdminPassword || seedAdminPassword.length < 8 || seedAdminPassword.length > 128) {
    throw new Error('SEED_ADMIN_PASSWORD must be set to a password between 8 and 128 characters.')
  }

  await database.prepare(`
    INSERT INTO users (
      id, email, first_name, last_name, role, is_active,
      password_hash, must_change_password, created_at, updated_at
    ) VALUES (
      @id, @email, NULL, NULL, 'SUPER_ADMIN', 1,
      @password_hash, 1, @created_at, @updated_at
    )
    ON CONFLICT DO NOTHING
  `).run({
    id: PRODUCTION_ADMIN_ID,
    email: 'moses@secutel.co.za',
    password_hash: hashSync(seedAdminPassword, 10),
    created_at: now,
    updated_at: now,
  })

  console.log('[seed] Seeded production SUPER_ADMIN moses@secutel.co.za; password comes from SEED_ADMIN_PASSWORD.')
  return true
}

export async function ensureSeed() {
  const now = new Date().toISOString()

  // ----------------------------------------------------------------
  // 1. Decide whether this is a fresh install.
  //    Fresh = no user accounts yet. Existing accounts must not trigger demo data.
  // ----------------------------------------------------------------
  const hasUsers = (await db
    .prepare('SELECT id FROM users LIMIT 1')
    .get()) !== undefined

  if (process.env.NODE_ENV === 'production') {
    if (!hasUsers) await seedProductionAdmin()
  } else if (!hasUsers) {
    console.log('[seed] Fresh database — inserting demo user, datasets, and records.')

    const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD
    if (!seedAdminPassword || seedAdminPassword.length < 8 || seedAdminPassword.length > 128) {
      throw new Error('SEED_ADMIN_PASSWORD must be set to a password between 8 and 128 characters.')
    }

    const passwordHash = hashSync(seedAdminPassword, 10)

    // ON CONFLICT DO NOTHING preserves existing user credentials on reruns.
    const insertUser = db.prepare(`
      INSERT INTO users (
        id, email, first_name, last_name, role, is_active,
        password_hash, must_change_password, created_at, updated_at
      ) VALUES (
        @id, @email, @first_name, @last_name, @role, 1,
        @password_hash, @must_change_password, @created_at, @updated_at
      )
      ON CONFLICT DO NOTHING
    `)

    const insertDataset = db.prepare(`
      INSERT INTO datasets (
        id, name, description, status, created_by, created_at, updated_at
      ) VALUES (
        @id, @name, @description, 'ACTIVE', @created_by, @created_at, @updated_at
      )
      ON CONFLICT DO NOTHING
    `)

    const insertFile = db.prepare(`
      INSERT INTO data_files (
        id, dataset_id, filename, file_type, file_size, uploaded_by,
        record_count, status, source, storage_path, uploaded_at, processed_at
      ) VALUES (
        @id, @dataset_id, @filename, @file_type, @file_size, @uploaded_by,
        @record_count, 'PROCESSED', 'LOCAL_DEMO', NULL, @uploaded_at, @processed_at
      )
      ON CONFLICT DO NOTHING
    `)

    const insertRecord = db.prepare(`
      INSERT INTO processed_records (
        id, dataset_id, source_file_id, source_row_number, record_date,
        agent, team, department, region, owner, status, category, value, quantity,
        raw_data, created_at
      ) VALUES (
        @id, @dataset_id, @source_file_id, @source_row_number, @record_date,
        @agent, @team, @department, @region, @owner, @status, @category, @value, @quantity,
        @raw_data, @created_at
      )
      ON CONFLICT DO NOTHING
    `)

    const demoRecords: Array<[
      string, string, string, string, string, string, string, number, number
    ]> = [
      ['2026-01-05', 'Agent 001', 'Team A', 'Operations', 'Gauteng',        'Completed', 'Category A', 12500, 25],
      ['2026-01-08', 'Agent 002', 'Team A', 'Operations', 'Gauteng',        'Completed', 'Category B',  9800, 18],
      ['2026-01-12', 'Agent 003', 'Team B', 'Operations', 'Gauteng',        'Pending',   'Category A',  7200, 14],
      ['2026-02-03', 'Agent 001', 'Team A', 'Operations', 'Gauteng',        'Completed', 'Category A', 15400, 31],
      ['2026-02-11', 'Agent 004', 'Team B', 'Operations', 'Western Cape',   'Completed', 'Category C', 11200, 22],
      ['2026-02-18', 'Agent 002', 'Team A', 'Operations', 'Gauteng',        'Pending',   'Category B',  6300, 11],
      ['2026-03-02', 'Agent 003', 'Team B', 'Operations', 'Gauteng',        'Completed', 'Category A', 13800, 27],
      ['2026-03-09', 'Agent 005', 'Team C', 'Support',    'KwaZulu-Natal',  'Completed', 'Category C',  8700, 16],
      ['2026-03-17', 'Agent 001', 'Team A', 'Operations', 'Gauteng',        'Failed',    'Category B',  4100,  8],
      ['2026-03-24', 'Agent 004', 'Team B', 'Operations', 'Western Cape',   'Completed', 'Category A', 16900, 34],
      ['2026-04-04', 'Agent 002', 'Team A', 'Operations', 'Gauteng',        'Completed', 'Category B', 10100, 20],
      ['2026-04-14', 'Agent 005', 'Team C', 'Support',    'KwaZulu-Natal',  'Pending',   'Category C',  5600, 10],
    ]

    const seedFresh = db.transaction(async () => {
      await insertUser.run({
        id: SUPER_ADMIN_ID,
        email: 'xolile@secutel.co.za',
        first_name: 'Xolile',
        last_name: 'Nxiweni',
        role: 'SUPER_ADMIN',
        password_hash: passwordHash,
        must_change_password: 1,
        created_at: now,
        updated_at: now,
      })

      await insertDataset.run({
        id: DEMO_DATASET_ID,
        name: 'SDIP Local Demo',
        description: 'Controlled local development dataset for SDIP testing.',
        created_by: SUPER_ADMIN_ID,
        created_at: now,
        updated_at: now,
      })

      for (const d of DATASET_META) {
        await insertDataset.run({
          id: d.id,
          name: d.name,
          description: d.description,
          created_by: SUPER_ADMIN_ID,
          created_at: now,
          updated_at: now,
        })
      }

      await insertFile.run({
        id: DEMO_FILE_ID,
        dataset_id: DEMO_DATASET_ID,
        filename: 'sdip-local-demo.csv',
        file_type: 'csv',
        file_size: 0,
        uploaded_by: SUPER_ADMIN_ID,
        record_count: demoRecords.length,
        uploaded_at: now,
        processed_at: now,
      })

      for (const [index, record] of demoRecords.entries()) {
        const [record_date, agent, team, department, region, status, category, value, quantity] = record
        await insertRecord.run({
          id: `demo-${index}`,
          dataset_id: DEMO_DATASET_ID,
          source_file_id: DEMO_FILE_ID,
          source_row_number: index + 2,
          record_date, agent, team, department, region,
          owner: null, status, category, value, quantity,
          raw_data: JSON.stringify(record),
          created_at: now,
        })
      }
    })

    await seedFresh()
  }

  // ----------------------------------------------------------------
  // 2. Migrate files that were uploaded into the legacy test dataset.
  //    Safe on every boot: `.all()` returns [] if the legacy
  //    dataset has no rows, so the loop is a no-op after first run.
  // ----------------------------------------------------------------
  const filesNeedingMigration = await db
    .prepare(`SELECT id, filename, dataset_id FROM data_files WHERE dataset_id = ?`)
    .all(LEGACY_TEST_DATASET_ID) as Array<{ id: string; filename: string; dataset_id: string }>

  const migrateFile    = db.prepare(`UPDATE data_files         SET dataset_id = ? WHERE id = ?`)
  const migrateRecords = db.prepare(`UPDATE processed_records SET dataset_id = ? WHERE source_file_id = ?`)

  let migrated = 0
  for (const f of filesNeedingMigration) {
    for (const [pattern, targetId] of FILENAME_TO_DATASET) {
      if (pattern.test(f.filename)) {
        await migrateFile.run(targetId, f.id)
        await migrateRecords.run(targetId, f.id)
        console.log(`  migrated ${f.filename} → ${targetId}`)
        migrated++
        break
      }
    }
  }

  // ----------------------------------------------------------------
  // 3. Backfill owner from raw_data JSON (idempotent).
  // ----------------------------------------------------------------
  const backfillOwners = db.prepare(`
    UPDATE processed_records
    SET owner = CASE
      WHEN pg_input_is_valid(raw_data, 'jsonb') THEN COALESCE(
        raw_data::jsonb ->> 'Owner_Name',
        raw_data::jsonb ->> 'owner_name',
        raw_data::jsonb ->> 'Owner',
        raw_data::jsonb ->> 'owner'
      )
      ELSE NULL
    END
    WHERE owner IS NULL
      AND CASE
        WHEN pg_input_is_valid(raw_data, 'jsonb') THEN COALESCE(
          raw_data::jsonb ->> 'Owner_Name',
          raw_data::jsonb ->> 'owner_name',
          raw_data::jsonb ->> 'Owner',
          raw_data::jsonb ->> 'owner'
        ) IS NOT NULL
        ELSE FALSE
      END
  `)

  const backfillResult = await backfillOwners.run()

  // ----------------------------------------------------------------
  // 4. Sync site → region mappings (idempotent).
  // ----------------------------------------------------------------
  const hasRecords = (await db
    .prepare('SELECT id FROM processed_records LIMIT 1')
    .get()) !== undefined
  const mappingResult = hasRecords
    ? await syncAutoMappings()
    : { added: 0, skipped: 0, total: 0 }

  const counts = {
    users: (await db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
    datasets: (await db.prepare('SELECT COUNT(*) AS c FROM datasets').get() as { c: number }).c,
    data_files: (await db.prepare('SELECT COUNT(*) AS c FROM data_files').get() as { c: number }).c,
    processed_records: (await db.prepare('SELECT COUNT(*) AS c FROM processed_records').get() as { c: number }).c,
    owners: (await db.prepare(`SELECT COUNT(DISTINCT owner) AS c FROM processed_records WHERE owner IS NOT NULL`).get() as { c: number }).c,
  }

  console.log('[seed] Database seed checks completed.')
  console.log(`  users:              ${counts.users}`)
  console.log(`  datasets:           ${counts.datasets}`)
  console.log(`  data_files:         ${counts.data_files}`)
  console.log(`  processed_records:  ${counts.processed_records}`)
  console.log(`  owners:             ${counts.owners}`)
  console.log(`  files migrated:     ${migrated}`)
  console.log(`  owners backfilled:  ${backfillResult.changes}`)
  console.log(`  site_regions:       ${mappingResult.added} added, ${mappingResult.skipped} already mapped (${mappingResult.total} sites)`)
  if (!hasUsers && process.env.NODE_ENV !== 'production') {
    console.log('  super admin:        xolile@secutel.co.za')
    console.log('  initial password:   provided through SEED_ADMIN_PASSWORD')
  }
}

// CLI: `npm run seed` → tsx src/db/seed.ts
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  await ensureSeed()
}