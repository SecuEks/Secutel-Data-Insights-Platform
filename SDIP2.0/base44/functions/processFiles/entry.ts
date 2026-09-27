const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import * as XLSX from 'npm:xlsx@0.18.5';
import { requireRole, logAudit } from '../../shared/sdip.ts';
import {
  publicSchemaCatalog, schemaFor, detectSchema, buildMapping, validateMapping,
  parseCsv, parseDateValue, isDateLikeTarget, isValueLikeTarget,
  isQuantityLikeTarget, isAgentLikeTarget
} from '../../shared/sdipSchemas.ts';

// SDIP ingestion pipeline (server-side):
//   Source File → Profile (parse + normalize headers) → Detect/Select schema
//   → Build/Validate mapping (against THIS file's headers) → Normalize
//   → Canonical dataset records → Analytics
//
// Two modes:
//   analyze_only=true  → read-only: returns per-file profiling, detected
//                        dataset type, a suggested mapping, and validation
//                        issues, so the UI can present a mapping editor.
//   analyze_only=false → validates the (chosen or suggested) mapping again
//                        and processes the file into canonical records.
//
// Nothing is ever fabricated: unmapped fields stay null, rows missing
// required values are skipped and reported, and the original file + headers
// are preserved via file_url, columns and source_row lineage.

const MAX_ROWS = 10000;
const MAX_FILES = 20;
const CHUNK = 500;

function rowsToObjects(headers, dataRows) {
  return dataRows.map((r) => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = r[i] === undefined || r[i] === null ? null : r[i]; });
    return obj;
  });
}

async function parseFile(fileUrl, fileType) {
  const res = await fetch(fileUrl);
  if (!res.ok) throw new Error(`Could not download the uploaded file (HTTP ${res.status}).`);
  const buffer = new Uint8Array(await res.arrayBuffer());

  if (fileType === "csv") {
    const text = new TextDecoder("utf-8").decode(buffer);
    const rows = parseCsv(text);
    if (rows.length === 0) throw new Error("The file contains no data rows.");
    const headers = rows[0].map((h) => String(h ?? "").trim());
    return { headers, rows: rowsToObjects(headers, rows.slice(1)) };
  }
  if (fileType === "xlsx" || fileType === "xls") {
    const wb = XLSX.read(buffer, { type: "array" });
    const sheetName = wb.SheetNames && wb.SheetNames[0];
    if (!sheetName) throw new Error("The workbook contains no sheets.");
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });
    const dataRows = aoa.filter((r) => Array.isArray(r) && r.some((c) => c !== null && String(c ?? "").trim() !== ""));
    if (dataRows.length === 0) throw new Error("The workbook's first sheet contains no data rows.");
    const headers = dataRows[0].map((h) => String(h ?? "").trim());
    return { headers, rows: rowsToObjects(headers, dataRows.slice(1)) };
  }
  if (fileType === "json") {
    const text = new TextDecoder("utf-8").decode(buffer);
    let parsed = JSON.parse(text);
    if (parsed && !Array.isArray(parsed)) {
      const arrKey = Object.keys(parsed).find((k) => Array.isArray(parsed[k]));
      parsed = arrKey ? parsed[arrKey] : null;
    }
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("JSON files must contain an array of record objects.");
    }
    const headers = [...new Set(parsed.flatMap((o) => Object.keys(o || {})))];
    return { headers, rows: parsed.map((o) => o || {}) };
  }
  throw new Error(`Unsupported file type '${fileType}'.`);
}

function headersMatch(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const set = new Set(b);
  return a.every((h) => set.has(h));
}

function analysisFor(schemaId, headers) {
  const schema = schemaFor(schemaId);
  const mapping = buildMapping(schemaId, headers);
  const issues = validateMapping(schemaId, headers, mapping);
  return {
    dataset_type: schemaId,
    dataset_type_label: schema ? schema.label : schemaId,
    mapping,
    fields: schema ? schema.fields.map((f) => ({ name: f.name, label: f.label, required: f.required })) : [],
    errors: issues.errors,
    warnings: issues.warnings
  };
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await db.auth.me();
    const forbidden = requireRole(user, ['super_admin', 'admin']);
    if (forbidden) return forbidden;

    const body = await req.json();
    const { dataset_id, files, analyze_only } = body;

    if (!dataset_id || !Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) {
      return Response.json({ error: `dataset_id and 1-${MAX_FILES} files[] are required`, code: "VALIDATION" }, { status: 400 });
    }
    for (const f of files) {
      if (!f.file_url || !f.name || !["csv", "xlsx", "xls", "json"].includes(f.file_type)) {
        return Response.json({ error: "Each file requires file_url, name and a valid file_type", code: "VALIDATION" }, { status: 400 });
      }
    }

    const datasets = await db.asServiceRole.entities.Dataset.filter({ id: dataset_id }, null, 1);
    const dataset = datasets && datasets[0];
    if (!dataset) {
      return Response.json({ error: "Dataset not found", code: "NOT_FOUND" }, { status: 404 });
    }

    const template = dataset.data?.mapping_template || null;
    const analyzeOnly = analyze_only === true;
    const analysis = [];
    const results = [];
    let totalRecords = 0;
    let processedCount = 0;
    const allColumns = new Set(dataset.data?.columns || []);
    let lastType = dataset.data?.dataset_type || null;
    let lastTemplate = null;

    for (const f of files) {
      const { file_id, file_url, name, file_type, dataset_type, mapping } = f;

      // ---- Profile the source file (always, in both modes) ----
      let profiled;
      try {
        profiled = await parseFile(file_url, file_type);
      } catch (err) {
        if (!analyzeOnly) {
          results.push({ file_id, name, status: 'failed', errors: [err.message] });
          if (file_id) {
            await db.asServiceRole.entities.DataFile.update(file_id, {
              data: { status: 'failed', error_message: err.message }
            });
          }
        } else {
          analysis.push({ file_id, name, file_type, status: 'failed', errors: [err.message] });
        }
        continue;
      }

      let headers = profiled.headers;
      let rows = profiled.rows;
      const truncated = rows.length > MAX_ROWS;
      if (truncated) rows = rows.slice(0, MAX_ROWS);

      const counts = {};
      headers.forEach((h) => { counts[h] = (counts[h] || 0) + 1; });
      const duplicateHeaders = Object.keys(counts).filter((h) => counts[h] > 1);

      // ---- Resolve the dataset type: explicit > auto-detect > dataset template ----
      const detection = detectSchema(headers);
      let schemaId = dataset_type || detection.schema_id;
      let confidenceSource = dataset_type ? "selected"
        : detection.detected ? "auto"
        : (template && headersMatch(template.source_headers, headers) ? "dataset_template" : null);

      if (!schemaId && template && headersMatch(template.source_headers, headers)) {
        schemaId = template.dataset_type;
        if (!confidenceSource) confidenceSource = "dataset_template";
      }

      // ---- Analyze mode: read-only profiling for the mapping editor ----
      if (analyzeOnly) {
        const base = {
          file_id, name, file_type,
          row_count: rows.length,
          truncated,
          headers,
          duplicate_headers: duplicateHeaders,
          detection: {
            detected: detection.detected,
            confidence: detection.confidence,
            best_guess: detection.best_guess,
            matched: detection.matched
          }
        };
        if (!schemaId) {
          analysis.push({
            ...base,
            dataset_type: null,
            dataset_type_label: null,
            confidence_source: null,
            mapping: {},
            fields: null,
            errors: [],
            warnings: detection.detected ? [] : [
              "Automatic detection was inconclusive for this file — select the dataset type that matches its structure."
            ]
          });
          continue;
        }
        const suggestion = template && confidenceSource === "dataset_template" && template.dataset_type === schemaId
          ? {
              dataset_type: template.dataset_type,
              dataset_type_label: (schemaFor(template.dataset_type) || {}).label,
              mapping: { ...template.mapping },
              fields: (schemaFor(template.dataset_type) || { fields: [] }).fields.map((fl) => ({ name: fl.name, label: fl.label, required: fl.required })),
              errors: [],
              warnings: []
            }
          : analysisFor(schemaId, headers);
        const issues = validateMapping(schemaId, headers, suggestion.mapping);
        analysis.push({
          ...base,
          dataset_type: schemaId,
          dataset_type_label: suggestion.dataset_type_label,
          confidence_source: confidenceSource,
          mapping: suggestion.mapping,
          fields: suggestion.fields,
          errors: issues.errors,
          warnings: issues.warnings.concat(truncated ? [`Only the first ${MAX_ROWS} rows were profiled.`] : [])
        });
        continue;
      }

      // ---- Process mode ----
      if (file_id) {
        await db.asServiceRole.entities.DataFile.update(file_id, { data: { status: 'validating' } });
      }

      // No resolvable dataset type → needs a user decision, not a rejection.
      if (!schemaId) {
        results.push({
          file_id, name, status: 'needs_mapping',
          message: "Dataset type could not be detected automatically — select a dataset type and mapping for this file.",
          headers
        });
        if (file_id) {
          await db.asServiceRole.entities.DataFile.update(file_id, {
            data: { status: 'uploaded', validation_results: { errors: ["Dataset type not selected."] } }
          });
        }
        continue;
      }

      // Resolve the mapping: user-provided > dataset template (same headers) > suggested.
      let chosen = (mapping && typeof mapping === "object" && Object.keys(mapping).length > 0)
        ? mapping
        : (template && template.dataset_type === schemaId && headersMatch(template.source_headers, headers)
          ? template.mapping
          : buildMapping(schemaId, headers));

      // Always re-validate against THIS file before processing — stale or
      // cross-type mappings can never be silently applied.
      const issues = validateMapping(schemaId, headers, chosen);
      if (!issues.valid) {
        results.push({ file_id, name, status: 'failed', dataset_type: schemaId, errors: issues.errors, warnings: issues.warnings });
        if (file_id) {
          await db.asServiceRole.entities.DataFile.update(file_id, {
            data: {
              status: 'failed',
              dataset_type: schemaId,
              error_message: issues.errors[0],
              validation_results: { errors: issues.errors, warnings: issues.warnings }
            }
          });
        }
        continue;
      }

      if (file_id) {
        await db.asServiceRole.entities.DataFile.update(file_id, { data: { status: 'processing' } });
      }

      // ---- Normalize rows into canonical records (nothing fabricated) ----
      const schema = schemaFor(schemaId);
      const sourceByTarget = {};
      for (const [src, tgt] of Object.entries(chosen)) {
        if (tgt) sourceByTarget[tgt] = src;
      }
      const requiredFields = schema.fields.filter((fl) => fl.required).map((fl) => fl.name);
      const val = (row, target) => {
        const src = sourceByTarget[target];
        return src == null ? null : row[src];
      };
      const clean = (v) => (v === undefined ? null : v);

      const records = [];
      let skippedRows = 0;
      const rowWarnings = [...issues.warnings];
      if (truncated) rowWarnings.push(`Only the first ${MAX_ROWS} rows were processed.`);

      for (const row of rows) {
        const missing = requiredFields.find((rf) => {
          const v = val(row, rf);
          return v === null || v === undefined || String(v).trim() === "";
        });
        if (missing) { skippedRows++; continue; }

        const parsedDate = parseDateValue(val(row, "date"));
        const rec = {
          dataset_id,
          dataset_name: dataset.name,
          dataset_type: schemaId,
          date: parsedDate.date,
          month: parsedDate.month,
          year: parsedDate.year,
          status: clean(val(row, "status")),
          source_file_id: file_id || null,
          source_file_name: name,
          source_row: row,
          is_demo: false
        };

        const mv = val(row, "measurement_value");
        rec.value = (mv === null || mv === undefined || String(mv).trim() === "") ? null : (Number(mv) || 0);

        if (schemaId === "vv_analytical") {
          rec.record_id = clean(val(row, "record_id"));
          rec.vv_category = clean(val(row, "vv_category"));
          rec.entity_id = clean(val(row, "entity_id"));
          rec.agent = clean(val(row, "agent"));
          rec.notes = clean(val(row, "notes"));
        } else if (schemaId === "vv_device") {
          rec.record_id = clean(val(row, "id"));
          rec.client_id = clean(val(row, "client_id"));
          rec.client_name = clean(val(row, "client_name"));
          rec.serial_number = clean(val(row, "serial_number"));
          rec.firmware_version = clean(val(row, "firmware_version"));
        } else {
          // Generic: best-effort canonical fields from free-form targets only —
          // every original value is preserved in source_row regardless.
          for (const [tgt, src] of Object.entries(sourceByTarget)) {
            if (!src || row[src] === null || row[src] === undefined || String(row[src]).trim() === "") continue;
            if (isDateLikeTarget(tgt) && !rec.date) {
              const p = parseDateValue(row[src]);
              rec.date = p.date; rec.month = p.month; rec.year = p.year;
            } else if (isValueLikeTarget(tgt) && rec.value == null) {
              rec.value = Number(row[src]) || 0;
            } else if (isQuantityLikeTarget(tgt)) {
              rec.quantity = Number(row[src]) || 0;
            } else if (isAgentLikeTarget(tgt) && !rec.agent) {
              rec.agent = clean(row[src]);
            }
          }
        }
        records.push(rec);
      }

      for (let i = 0; i < records.length; i += CHUNK) {
        await db.asServiceRole.entities.ProcessedRecord.bulkCreate(records.slice(i, i + CHUNK));
      }
      if (skippedRows > 0) {
        rowWarnings.push(`${skippedRows} row(s) skipped — a required field value was missing.`);
      }

      totalRecords += records.length;
      processedCount += 1;
      headers.forEach((h) => allColumns.add(h));
      lastType = schemaId;
      lastTemplate = { dataset_type: schemaId, mapping: chosen, source_headers: headers };

      results.push({
        file_id, name, status: 'processed',
        record_count: records.length,
        skipped_rows: skippedRows,
        dataset_type: schemaId,
        dataset_type_label: schema.label,
        mapping: chosen,
        warnings: rowWarnings
      });

      if (file_id) {
        await db.asServiceRole.entities.DataFile.update(file_id, {
          data: {
            status: 'processed',
            dataset_type: schemaId,
            record_count: records.length,
            columns: headers,
            mapping: chosen,
            validation_results: { errors: [], warnings: rowWarnings, skipped_rows: skippedRows },
            processed_date: new Date().toISOString()
          }
        });
      }
    }

    // ---- Dataset consolidation (process mode) ----
    if (!analyzeOnly) {
      await db.asServiceRole.entities.Dataset.update(dataset_id, {
        data: {
          status: results.some((r) => r.status === 'processed') ? 'active' : 'failed',
          record_count: (dataset.data?.record_count || 0) + totalRecords,
          file_count: (dataset.data?.file_count || 0) + processedCount,
          columns: Array.from(allColumns),
          dataset_type: lastType,
          mapping_template: lastTemplate || template
        }
      });

      await logAudit(base44, user, 'data.processed', {
        target_type: 'dataset',
        target_id: dataset_id,
        target_label: dataset.name,
        description: `Processed ${processedCount} file(s) into dataset "${dataset.name}"`,
        metadata: { files: results, records_added: totalRecords }
      });

      return Response.json({ ok: true, results, records_added: totalRecords });
    }

    return Response.json({ ok: true, analysis, schema_catalog: publicSchemaCatalog() });
  } catch (error) {
    return Response.json({ error: error.message || "Internal error", code: "INTERNAL" }, { status: 500 });
  }
}