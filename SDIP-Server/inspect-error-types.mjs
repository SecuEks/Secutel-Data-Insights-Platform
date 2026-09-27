import Database from 'better-sqlite3';

const db = new Database('./data/sdip.sqlite', { readonly: true });

const datasetId = '5d2d2a48-76db-43e5-a413-e2368351aba5';
const fileId = '27e279ee-6668-4d58-9ced-cd64bbd43401';

const rows = db.prepare(`
  SELECT
    json_extract(raw_data, '$.errorType') AS errorType,
    COUNT(*) AS count
  FROM processed_records
  WHERE dataset_id = ?
    AND source_file_id = ?
  GROUP BY errorType
  ORDER BY count DESC
`).all(datasetId, fileId);

console.table(rows);

db.close();
