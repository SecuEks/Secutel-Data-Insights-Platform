import { randomUUID } from 'node:crypto'
import { db } from './client.js'

const now = new Date().toISOString()

const superAdminId = 'sdip-local-super-admin'
const datasetId = 'sdip-demo-dataset'
const fileId = 'sdip-demo-file'

const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (
    id,
    email,
    first_name,
    last_name,
    role,
    is_active,
    created_at,
    updated_at
  )
  VALUES (
    @id,
    @email,
    @first_name,
    @last_name,
    @role,
    1,
    @created_at,
    @updated_at
  )
`)

const insertDataset = db.prepare(`
  INSERT OR IGNORE INTO datasets (
    id,
    name,
    description,
    status,
    created_by,
    created_at,
    updated_at
  )
  VALUES (
    @id,
    @name,
    @description,
    'ACTIVE',
    @created_by,
    @created_at,
    @updated_at
  )
`)

const insertFile = db.prepare(`
  INSERT OR IGNORE INTO data_files (
  id,
  dataset_id,
  filename,
  file_type,
  file_size,
  uploaded_by,
  record_count,
  status,
  source,
  storage_path,
  uploaded_at,
  processed_at
)
  VALUES (
  @id,
  @dataset_id,
  @filename,
  @file_type,
  @file_size,
  @uploaded_by,
  @record_count,
  'PROCESSED',
  'LOCAL_DEMO',
  NULL,
  @uploaded_at,
  @processed_at
)
`)

const insertRecord = db.prepare(`
  INSERT OR IGNORE INTO processed_records (
    id,
    dataset_id,
    source_file_id,
    source_row_number,
    record_date,
    agent,
    team,
    department,
    region,
    status,
    category,
    value,
    quantity,
    raw_data,
    created_at
  )
  VALUES (
    @id,
    @dataset_id,
    @source_file_id,
    @source_row_number,
    @record_date,
    @agent,
    @team,
    @department,
    @region,
    @status,
    @category,
    @value,
    @quantity,
    @raw_data,
    @created_at
  )
`)

insertUser.run({
  id: superAdminId,
  email: 'xolile@secutel.co.za',
  first_name: 'Xolile',
  last_name: 'Nxiweni',
  role: 'SUPER_ADMIN',
  created_at: now,
  updated_at: now,
})

insertDataset.run({
  id: datasetId,
  name: 'SDIP Local Demo',
  description: 'Controlled local development dataset for SDIP testing.',
  created_by: superAdminId,
  created_at: now,
  updated_at: now,
})

const demoRecords = [
  ['2026-01-05', 'Agent 001', 'Team A', 'Operations', 'Gauteng', 'Completed', 'Category A', 12500, 25],
  ['2026-01-08', 'Agent 002', 'Team A', 'Operations', 'Gauteng', 'Completed', 'Category B', 9800, 18],
  ['2026-01-12', 'Agent 003', 'Team B', 'Operations', 'Gauteng', 'Pending', 'Category A', 7200, 14],
  ['2026-02-03', 'Agent 001', 'Team A', 'Operations', 'Gauteng', 'Completed', 'Category A', 15400, 31],
  ['2026-02-11', 'Agent 004', 'Team B', 'Operations', 'Western Cape', 'Completed', 'Category C', 11200, 22],
  ['2026-02-18', 'Agent 002', 'Team A', 'Operations', 'Gauteng', 'Pending', 'Category B', 6300, 11],
  ['2026-03-02', 'Agent 003', 'Team B', 'Operations', 'Gauteng', 'Completed', 'Category A', 13800, 27],
  ['2026-03-09', 'Agent 005', 'Team C', 'Support', 'KwaZulu-Natal', 'Completed', 'Category C', 8700, 16],
  ['2026-03-17', 'Agent 001', 'Team A', 'Operations', 'Gauteng', 'Failed', 'Category B', 4100, 8],
  ['2026-03-24', 'Agent 004', 'Team B', 'Operations', 'Western Cape', 'Completed', 'Category A', 16900, 34],
  ['2026-04-04', 'Agent 002', 'Team A', 'Operations', 'Gauteng', 'Completed', 'Category B', 10100, 20],
  ['2026-04-14', 'Agent 005', 'Team C', 'Support', 'KwaZulu-Natal', 'Pending', 'Category C', 5600, 10],
]

const transaction = db.transaction(() => {
  insertFile.run({
    id: fileId,
    dataset_id: datasetId,
    filename: 'sdip-local-demo.csv',
    file_type: 'csv',
    file_size: 0,
    uploaded_by: superAdminId,
    record_count: demoRecords.length,
    uploaded_at: now,
    processed_at: now,
  })

  demoRecords.forEach((record, index) => {
    const [
      record_date,
      agent,
      team,
      department,
      region,
      status,
      category,
      value,
      quantity,
    ] = record

    insertRecord.run({
      id: randomUUID(),
      dataset_id: datasetId,
      source_file_id: fileId,
      source_row_number: index + 2,
      record_date,
      agent,
      team,
      department,
      region,
      status,
      category,
      value,
      quantity,
      raw_data: JSON.stringify(record),
      created_at: now,
    })
  })
})

transaction()

console.log('SDIP development seed completed successfully.')
console.log(`Dataset: ${datasetId}`)
console.log(`Demo records: ${demoRecords.length}`)
console.log(`Super Admin: xolile@secutel.co.za`)
