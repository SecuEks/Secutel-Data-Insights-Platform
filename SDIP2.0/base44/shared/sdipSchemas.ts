// SDIP canonical dataset schemas + column-mapping engine (server-side, pure).
//
// Uploaded files are NEVER forced into one fixed schema. Each file is profiled,
// its dataset type detected (or chosen by the user), a source→target mapping is
// built and validated against THIS file's headers, and only then are rows
// normalized into canonical records. Source data is preserved untouched.
//
// Adding a future Secutel dataset type = add one entry to SDIP_SCHEMA_CATALOG.

export const SDIP_SCHEMA_CATALOG = [
  {
    id: "vv_analytical",
    label: "VV Analytical / Event",
    description: "Analytical event and performance records (readings, activities, outcomes).",
    fields: [
      { name: "record_id", label: "Record ID", required: false, aliases: ["record_id", "id", "event_id", "ref"] },
      { name: "date", label: "Date", required: true, aliases: ["date", "timestamp", "datetime", "created_at", "record_date", "event_date", "time"] },
      { name: "vv_category", label: "VV Category", required: false, aliases: ["vv_category", "category", "event_type", "type"] },
      { name: "entity_id", label: "Entity ID", required: false, aliases: ["entity_id", "entity", "device_id", "unit_id", "site_id"] },
      { name: "agent", label: "Agent", required: false, aliases: ["agent", "operator_id", "operator", "user_id", "technician", "agent_id", "agent_name", "staff_id"] },
      { name: "status", label: "Status", required: false, aliases: ["status", "state", "result", "outcome"] },
      { name: "measurement_value", label: "Measurement Value", required: false, aliases: ["measurement_value", "measurement", "value", "reading", "amount"] },
      { name: "notes", label: "Notes", required: false, aliases: ["notes", "note", "comment", "comments", "description", "remarks"] }
    ],
    signature: ["vv_category", "entity_id", "agent", "measurement_value", "date"]
  },
  {
    id: "vv_device",
    label: "VV Device",
    description: "Device inventory / device status data — one record per device.",
    fields: [
      { name: "id", label: "Device ID", required: true, aliases: ["id", "device_id", "unit_id", "record_id"] },
      { name: "client_id", label: "Client ID", required: false, aliases: ["client_id", "customer_id", "account_id"] },
      { name: "client_name", label: "Client Name", required: false, aliases: ["client_name", "client", "customer_name", "account_name"] },
      { name: "serial_number", label: "Serial Number", required: false, aliases: ["serial_number", "serial", "sn", "serial_no"] },
      { name: "firmware_version", label: "Firmware Version", required: false, aliases: ["firmware_version", "firmware", "fw_version", "version"] },
      { name: "status", label: "Status", required: false, aliases: ["status", "device_status", "state"] },
      { name: "measurement_value", label: "Measurement Value", required: false, aliases: ["measurement_value", "measurement", "value", "reading"] },
      { name: "date", label: "Date", required: false, aliases: ["date", "timestamp", "datetime", "last_seen", "last_seen_date", "last_update", "last_updated"] }
    ],
    signature: ["id", "client_id", "client_name", "serial_number", "firmware_version"]
  },
  {
    id: "generic",
    label: "Generic Tabular Data",
    description: "Arbitrary tabular data — columns are preserved under a user-defined mapping.",
    fields: [],
    signature: []
  }
];

const GENERIC = "generic";

export function normalizeHeader(h) {
  return String(h ?? "").toLowerCase().trim().replace(/[\s_\-.()/]+/g, "");
}

export function schemaFor(id) {
  return SDIP_SCHEMA_CATALOG.find((s) => s.id === id) || null;
}

export function publicSchemaCatalog() {
  return SDIP_SCHEMA_CATALOG.map((s) => ({ id: s.id, label: s.label, description: s.description }));
}

function aliasSet(field) {
  return new Set([normalizeHeader(field.name), ...field.aliases.map(normalizeHeader)]);
}

// Score every structured schema against the file's headers. Signature fields
// (unique to a dataset type) count double so overlapping generic columns
// like `status` or `date` cannot dominate the decision.
export function detectSchema(headers) {
  const scores = SDIP_SCHEMA_CATALOG
    .filter((s) => s.id !== GENERIC)
    .map((schema) => {
      const used = new Set();
      const matched = [];
      let score = 0;
      for (const field of schema.fields) {
        const aliases = aliasSet(field);
        const hit = headers.find((h) => !used.has(h) && aliases.has(normalizeHeader(h)));
        if (hit) {
          used.add(hit);
          matched.push({ field: field.name, header: hit });
          score += schema.signature.includes(field.name) ? 2 : 1;
        }
      }
      return { id: schema.id, label: schema.label, score, matched };
    })
    .sort((a, b) => b.score - a.score);

  const top = scores[0];
  const second = scores[1] || { score: 0 };
  if (top.score >= 4 && top.score - second.score >= 2) {
    return { detected: true, schema_id: top.id, label: top.label, confidence: "high", matched: top.matched, scores };
  }
  return {
    detected: false,
    schema_id: null,
    best_guess: top.score >= 2 ? top.id : null,
    confidence: "low",
    matched: top.matched,
    scores
  };
}

// Build a suggested mapping for a schema against THIS file's headers.
// Each source column is used at most once; each target is assigned at most once.
// For generic data the mapping is the identity (source header → same name).
export function buildMapping(schemaId, headers) {
  const mapping = {};
  const schema = schemaFor(schemaId);
  if (schemaId === GENERIC) {
    headers.forEach((h) => { mapping[h] = h; });
    return mapping;
  }
  if (!schema) {
    headers.forEach((h) => { mapping[h] = ""; });
    return mapping;
  }
  const used = new Set();
  for (const field of schema.fields) {
    const aliases = aliasSet(field);
    const hit = headers.find((h) => !used.has(h) && aliases.has(normalizeHeader(h)));
    if (hit) { mapping[hit] = field.name; used.add(hit); }
  }
  headers.forEach((h) => { if (!(h in mapping)) mapping[h] = ""; });
  return mapping;
}

// Validate a mapping against the actual file. Returns specific, actionable
// errors — never a generic "mapping is invalid" message.
export function validateMapping(schemaId, headers, mapping = {}) {
  const errors = [];
  const warnings = [];
  const schema = schemaFor(schemaId);
  const isGeneric = schemaId === GENERIC;
  const headerSet = new Set(headers);

  if (!schema) {
    return { valid: false, errors: [`Unknown dataset type '${schemaId}'. Select one of: ${SDIP_SCHEMA_CATALOG.map((s) => s.id).join(", ")}.`], warnings };
  }

  const counts = {};
  headers.forEach((h) => { counts[h] = (counts[h] || 0) + 1; });
  const duplicates = Object.keys(counts).filter((h) => counts[h] > 1);

  // 1. A mapping may only reference source columns that exist in THIS file —
  //    stale mappings from a previous upload are rejected explicitly.
  for (const [src] of Object.entries(mapping)) {
    if (!headerSet.has(src)) {
      errors.push(`Mapping references source column '${src}', which does not exist in the uploaded file — a mapping from a different upload cannot be reused.`);
    }
  }

  // 2. Every mapped target must exist in the selected schema.
  if (!isGeneric) {
    const validTargets = new Set(schema.fields.map((f) => f.name));
    for (const [src, target] of Object.entries(mapping)) {
      if (target && !validTargets.has(target)) {
        errors.push(`Source column '${src}' is mapped to target '${target}', which does not exist in the '${schema.label}' schema. Valid targets: ${[...validTargets].join(", ")}.`);
      }
    }
  } else {
    for (const [src, target] of Object.entries(mapping)) {
      if (src && headerSet.has(src) && !String(target ?? "").trim()) {
        errors.push(`Source column '${src}' has an empty target name.`);
      }
    }
  }

  // 3. No target field assigned from two different source columns.
  const byTarget = {};
  for (const [src, target] of Object.entries(mapping)) {
    if (!target) continue;
    const key = isGeneric ? String(target).trim().toLowerCase() : target;
    (byTarget[key] = byTarget[key] || []).push(src);
  }
  for (const [target, sources] of Object.entries(byTarget)) {
    if (sources.length > 1) {
      errors.push(`Source column '${sources[sources.length - 1]}' is mapped to target '${target}', but target '${target}' has already been assigned from source column '${sources[0]}'.`);
    }
  }

  // 4. Duplicate source column names in the file.
  for (const d of duplicates) {
    if (isGeneric || mapping[d]) {
      errors.push(`Source column '${d}' appears ${counts[d]} times in the file — duplicate ${isGeneric ? "columns" : "mapped columns"} cannot be processed reliably.`);
    } else {
      warnings.push(`Source column '${d}' appears ${counts[d]} times in the file; only the first occurrence is used.`);
    }
  }

  // 5. Required fields of the selected schema must be mapped.
  if (!isGeneric) {
    const assigned = new Set(Object.values(mapping));
    const missing = schema.fields.filter((f) => f.required && !assigned.has(f.name));
    if (missing.length) {
      errors.push(`Required field(s) ${missing.map((f) => `'${f.name}'`).join(", ")} for dataset type '${schema.label}' are not mapped to any source column.`);
    }
  }

  // 6. Unmapped optional columns are allowed — informational only.
  const unmapped = headers.filter((h) => !mapping[h]);
  if (unmapped.length) {
    const preview = unmapped.slice(0, 5).map((h) => `'${h}'`).join(", ");
    warnings.push(`${unmapped.length} source column(s) left unmapped (${preview}${unmapped.length > 5 ? " …" : ""}) — they are preserved with the source record but excluded from canonical fields.`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

// Minimal, robust CSV parser: quoted fields, escaped quotes, delimiter sniffing.
export function parseCsv(text) {
  const clean = String(text ?? "").replace(/^\uFEFF/, "");
  if (!clean.trim()) return [];
  const firstLine = clean.split(/\r?\n/, 1)[0] || "";
  let delimiter = ",";
  let bestCount = -1;
  for (const d of [",", ";", "\t", "|"]) {
    let count = 0;
    let inQ = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') inQ = !inQ;
      else if (ch === d && !inQ) count++;
    }
    if (count > bestCount) { bestCount = count; delimiter = d; }
  }

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); field = ""; rows.push(row); row = []; }
    else if (ch !== "\r") field += ch;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
}

const DATE_TARGETS = ["date", "datetime", "timestamp", "recorddate", "eventdate", "time"];
const VALUE_TARGETS = ["value", "amount", "measurementvalue", "measurement", "reading", "total"];
const QUANTITY_TARGETS = ["quantity", "count", "units"];
const AGENT_TARGETS = ["agent", "operator", "operatorid", "user"];

export function isDateLikeTarget(target) { return DATE_TARGETS.includes(normalizeHeader(target)); }
export function isValueLikeTarget(target) { return VALUE_TARGETS.includes(normalizeHeader(target)); }
export function isQuantityLikeTarget(target) { return QUANTITY_TARGETS.includes(normalizeHeader(target)); }
export function isAgentLikeTarget(target) { return AGENT_TARGETS.includes(normalizeHeader(target)); }

// Parse a date-ish value into { date, month, year }. Never throws and never
// invents a date: unparseable values keep the raw string with null month/year.
export function parseDateValue(value) {
  const empty = { date: null, month: null, year: null };
  if (value === null || value === undefined || value === "") return empty;

  let d = null;
  if (value instanceof Date) {
    d = value;
  } else if (typeof value === "number" && value > 20000 && value < 80000) {
    d = new Date(Math.round((value - 25569) * 86400 * 1000)); // Excel serial date
  } else if (typeof value === "string" || typeof value === "number") {
    const raw = String(value).trim();
    d = new Date(raw);
    if (isNaN(d.getTime())) {
      const m = raw.match(/^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})$/);
      if (m) {
        const a = Number(m[1]); const b = Number(m[2]); const c = Number(m[3]);
        if (m[1].length === 4) d = new Date(Date.UTC(a, b - 1, c));
        else if (a > 12 && b <= 12) d = new Date(Date.UTC(c, b - 1, a)); // dd/mm/yyyy
        else if (b > 12 && a <= 12) d = new Date(Date.UTC(c, a - 1, b)); // mm/dd/yyyy
        else d = new Date(Date.UTC(c, b - 1, a)); // ambiguous → dd/mm/yyyy (ZA)
      }
    }
  }

  if (!d || isNaN(d.getTime())) {
    return { date: String(value).trim(), month: null, year: null };
  }
  const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  return { date: iso, month: iso.slice(0, 7), year: d.getUTCFullYear() };
}