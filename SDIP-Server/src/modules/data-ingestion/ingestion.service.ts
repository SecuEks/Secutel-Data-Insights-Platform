import { readFile } from 'node:fs/promises'
import path from 'node:path'
import * as XLSX from 'xlsx'

import {
  buildMapping,
  detectSchema,
  parseCsv,
  publicSchemaCatalog,
  schemaFor,
  validateMapping,
} from './sdipSchemas.js'

const MAX_ROWS = 10_000

export type FileAnalysisInput = {
  fileId: string
  filePath: string
  name: string
  fileType: string
}

export type FileAnalysis = {
  file_id: string
  name: string
  file_type: string
  row_count: number
  headers: string[]
  dataset_type: string | null
  dataset_type_label: string | null
  confidence_source: string
  detection: ReturnType<typeof detectSchema>
  fields: Array<{
    name: string
    label: string
    required: boolean
  }>
  mapping: Record<string, string>
  errors: string[]
  warnings: string[]
}

/**
 * Parse a JSON file into a generic row structure.
 *
 * Supported formats:
 *
 * [
 *   { "name": "John", "age": 30 },
 *   { "name": "Jane", "age": 25 }
 * ]
 *
 * OR:
 *
 * {
 *   "data": [
 *     { "name": "John", "age": 30 }
 *   ]
 * }
 *
 * OR:
 *
 * [
 *   ["name", "age"],
 *   ["John", 30],
 *   ["Jane", 25]
 * ]
 */
function parseJson(content: string): unknown {
  return JSON.parse(content)
}

function rowsFromJson(value: unknown): unknown[][] {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return []
    }

    /*
     * JSON array of objects.
     */
    if (
      value.every(
        (item) =>
          item !== null &&
          typeof item === 'object' &&
          !Array.isArray(item),
      )
    ) {
      const objects = value as Record<string, unknown>[]

      const headers = Array.from(
        new Set(
          objects.flatMap((object) =>
            Object.keys(object),
          ),
        ),
      )

      return [
        headers,
        ...objects.map((object) =>
          headers.map(
            (header) => object[header] ?? '',
          ),
        ),
      ]
    }

    /*
     * JSON array of arrays.
     */
    if (
      value.every((item) => Array.isArray(item))
    ) {
      return value as unknown[][]
    }
  }

  /*
   * JSON object containing a common data container.
   */
  if (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    const object = value as Record<string, unknown>

    for (const key of [
      'data',
      'rows',
      'records',
      'items',
    ]) {
      if (Array.isArray(object[key])) {
        return rowsFromJson(object[key])
      }
    }
  }

  throw new Error(
    'JSON file must contain an array of objects or an array of rows.',
  )
}

/**
 * Read CSV, JSON, XLSX or XLS files and convert them
 * into a common two-dimensional row structure.
 */
async function readRows(
  filePath: string,
  fileType: string,
): Promise<unknown[][]> {
  const extension = path
    .extname(filePath)
    .toLowerCase()

  const type = fileType
    .toLowerCase()
    .replace('.', '')

  /*
   * CSV
   */
  if (
    type === 'csv' ||
    extension === '.csv'
  ) {
    const content = await readFile(
      filePath,
      'utf8',
    )

    return parseCsv(content)
  }

  /*
   * JSON
   */
  if (
    type === 'json' ||
    extension === '.json'
  ) {
    const content = await readFile(
      filePath,
      'utf8',
    )

    const parsed = parseJson(content)

    return rowsFromJson(parsed)
  }

  /*
   * Excel XLSX / XLS
   */
  if (
    type === 'xlsx' ||
    type === 'xls' ||
    extension === '.xlsx' ||
    extension === '.xls'
  ) {
    const buffer = await readFile(filePath)

    const workbook = XLSX.read(buffer, {
      type: 'buffer',
      cellDates: true,
      raw: true,
    })

    const firstSheet =
      workbook.SheetNames[0]

    if (!firstSheet) {
      throw new Error(
        'Spreadsheet contains no worksheets.',
      )
    }

    const worksheet =
      workbook.Sheets[firstSheet]

    if (!worksheet) {
      throw new Error(
        'Unable to read the first worksheet.',
      )
    }

    return XLSX.utils.sheet_to_json(
      worksheet,
      {
        header: 1,
        defval: '',
        raw: true,
      },
    ) as unknown[][]
  }

  throw new Error(
    `Unsupported file type '${fileType}'.`,
  )
}

/**
 * Normalize the rows returned by the individual
 * file parsers.
 *
 * The first row is treated as the header row.
 */
function normalizeRows(
  rows: unknown[][],
) {
  if (rows.length === 0) {
    return {
      headers: [] as string[],
      dataRows: [] as unknown[][],
    }
  }

  const firstRow = rows[0] ?? []

  const headers = firstRow.map(
    (header) =>
      String(header ?? '').trim(),
  )

  const dataRows = rows
    .slice(1)
    .filter((row) =>
      row.some(
        (cell) =>
          String(cell ?? '').trim() !== '',
      ),
    )

  return {
    headers,
    dataRows,
  }
}

/**
 * Analyze one uploaded file.
 *
 * This does NOT write processed records.
 *
 * Its job is to:
 *
 * 1. Read the uploaded file.
 * 2. Determine the headers.
 * 3. Count data rows.
 * 4. Detect the most appropriate SDIP schema.
 * 5. Build an initial column mapping.
 * 6. Validate the mapping.
 * 7. Return everything required by FileAnalysisCard.
 */
export async function analyzeFile(
  input: FileAnalysisInput,
): Promise<FileAnalysis> {
  const rows = await readRows(
    input.filePath,
    input.fileType,
  )

  const {
    headers,
    dataRows,
  } = normalizeRows(rows)

  /*
   * A file without headers cannot be analyzed
   * safely by the schema engine.
   */
  if (headers.length === 0) {
    throw new Error(
      `File '${input.name}' contains no header row.`,
    )
  }

  /*
   * Prevent unexpectedly large synchronous
   * analysis operations.
   */
  if (dataRows.length > MAX_ROWS) {
    throw new Error(
      `File '${input.name}' contains ${dataRows.length.toLocaleString()} data rows. The maximum allowed is ${MAX_ROWS.toLocaleString()} rows per file.`,
    )
  }

  /*
   * Ask the SDIP schema engine to identify the
   * most appropriate schema.
   */
  const detection =
    detectSchema(headers)

  /*
   * If detection is confident, schema_id will be
   * available.
   *
   * If detection is not confident, best_guess may
   * still provide a useful suggestion.
   *
   * Otherwise fall back to the generic schema.
   */
  const selectedSchemaId =
    detection.schema_id ??
    detection.best_guess ??
    'generic'

  /*
   * Get the public schema catalogue so the
   * frontend can display the selected schema's
   * human-readable label.
   */
  const catalog =
    publicSchemaCatalog()

  const selectedSchema =
    catalog.find(
      (schema) =>
        schema.id === selectedSchemaId,
    )

  /*
   * Build the initial source-column → target-field
   * mapping.
   */
  const mapping =
    buildMapping(
      selectedSchemaId,
      headers,
    )

  /*
   * Validate the generated mapping.
   */
  const validation =
    validateMapping(
      selectedSchemaId,
      headers,
      mapping,
    )

  /*
   * Load the complete schema definition so
   * FileAnalysisCard can render its fields.
   */
  const schema =
    schemaFor(selectedSchemaId)

  const fields =
    schema?.fields.map((field) => ({
      name: field.name,
      label: field.label,
      required: field.required,
    })) ?? []

  /*
   * The UI needs to know whether the schema was
   * confidently auto-detected.
   *
   * Manual selection will later use "selected".
   */
  const confidenceSource =
    detection.detected
      ? 'auto'
      : 'auto'

  return {
    file_id: input.fileId,

    name: input.name,

    file_type: input.fileType,

    row_count: dataRows.length,

    headers,

    /*
     * Only report dataset_type when the detector
     * was actually confident.
     *
     * This is important because the frontend
     * uses the absence of dataset_type to tell
     * the user that a schema still needs review.
     */
    dataset_type:
      detection.schema_id ?? null,

    dataset_type_label:
      selectedSchema?.label ?? null,

    confidence_source:
      confidenceSource,

    detection,

    fields,

    mapping,

    errors:
      validation.errors,

    warnings:
      validation.warnings,
  }
}