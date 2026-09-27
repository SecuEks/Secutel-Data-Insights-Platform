import Database from 'better-sqlite3';

const db = new Database('./data/sdip.sqlite', { readonly: true });

const datasetId = '5d2d2a48-76db-43e5-a413-e2368351aba5';
const fileId = '27e279ee-6668-4d58-9ced-cd64bbd43401';

console.log('=== JSON FIELDS FOUND ===');

const fields = db.prepare(`
  SELECT DISTINCT je.key
  FROM processed_records pr, json_each(pr.raw_data) je
  WHERE pr.dataset_id = ?
    AND pr.source_file_id = ?
  ORDER BY je.key
`).all(datasetId, fileId);

console.dir(fields, { depth: null });

console.log('');
console.log('=== FIRST 10 RECORDS ===');

const records = db.prepare(`
  SELECT source_row_number, raw_data
  FROM processed_records
  WHERE dataset_id = ?
    AND source_file_id = ?
  ORDER BY source_row_number
  LIMIT 10
`).all(datasetId, fileId);

console.dir(records, { depth: null });

console.log('');
console.log('=== RECORD COUNT ===');

const count = db.prepare(`
  SELECT COUNT(*) AS count
  FROM processed_records
  WHERE dataset_id = ?
    AND source_file_id = ?
`).get(datasetId, fileId);

console.dir(count, { depth: null });

db.close();
