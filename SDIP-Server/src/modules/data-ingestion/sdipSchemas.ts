// SDIP canonical dataset schemas + column-mapping engine.
// Pure server-side logic. No Base44 dependencies.

export type SchemaField = {
  name: string
  label: string
  required: boolean
  aliases: string[]
}

export type SdipSchema = {
  id: string
  label: string
  description: string
  fields: SchemaField[]
  signature: string[]
}

export const SDIP_SCHEMA_CATALOG: SdipSchema[] = [
  {
    id: 'vv_analytical',
    label: 'VV Analytical / Event',
    description:
      'Analytical event and performance records (readings, activities, outcomes).',
    fields: [
      {
        name: 'record_id',
        label: 'Record ID',
        required: false,
        aliases: ['record_id', 'id', 'event_id', 'ref'],
      },
      {
        name: 'date',
        label: 'Date',
        required: true,
        aliases: [
          'date',
          'timestamp',
          'datetime',
          'created_at',
          'record_date',
          'event_date',
          'time',
        ],
      },
      {
        name: 'vv_category',
        label: 'VV Category',
        required: false,
        aliases: ['vv_category', 'category', 'event_type', 'type'],
      },
      {
        name: 'entity_id',
        label: 'Entity ID',
        required: false,
        aliases: [
          'entity_id',
          'entity',
          'device_id',
          'unit_id',
          'site_id',
        ],
      },
      {
        name: 'agent',
        label: 'Agent',
        required: false,
        aliases: [
          'agent',
          'operator_id',
          'operator',
          'user_id',
          'technician',
          'agent_id',
          'agent_name',
          'staff_id',
        ],
      },
      {
        name: 'status',
        label: 'Status',
        required: false,
        aliases: ['status', 'state', 'result', 'outcome'],
      },
      {
        name: 'measurement_value',
        label: 'Measurement Value',
        required: false,
        aliases: [
          'measurement_value',
          'measurement',
          'value',
          'reading',
          'amount',
        ],
      },
      {
        name: 'notes',
        label: 'Notes',
        required: false,
        aliases: [
          'notes',
          'note',
          'comment',
          'comments',
          'description',
          'remarks',
        ],
      },
    ],
    signature: [
      'vv_category',
      'entity_id',
      'agent',
      'measurement_value',
      'date',
    ],
  },

  {
    id: 'vv_device',
    label: 'VV Device',
    description:
      'Device inventory / device status data — one record per device.',
    fields: [
      {
        name: 'id',
        label: 'Device ID',
        required: true,
        aliases: ['id', 'device_id', 'unit_id', 'record_id'],
      },
      {
        name: 'client_id',
        label: 'Client ID',
        required: false,
        aliases: ['client_id', 'customer_id', 'account_id'],
      },
      {
        name: 'client_name',
        label: 'Client Name',
        required: false,
        aliases: [
          'client_name',
          'client',
          'customer_name',
          'account_name',
        ],
      },
      {
        name: 'serial_number',
        label: 'Serial Number',
        required: false,
        aliases: ['serial_number', 'serial', 'sn', 'serial_no'],
      },
      {
        name: 'firmware_version',
        label: 'Firmware Version',
        required: false,
        aliases: [
          'firmware_version',
          'firmware',
          'fw_version',
          'version',
        ],
      },
      {
        name: 'status',
        label: 'Status',
        required: false,
        aliases: ['status', 'device_status', 'state'],
      },
      {
        name: 'measurement_value',
        label: 'Measurement Value',
        required: false,
        aliases: [
          'measurement_value',
          'measurement',
          'value',
          'reading',
        ],
      },
      {
        name: 'date',
        label: 'Date',
        required: false,
        aliases: [
          'date',
          'timestamp',
          'datetime',
          'last_seen',
          'last_seen_date',
          'last_update',
          'last_updated',
        ],
      },
    ],
    signature: [
      'id',
      'client_id',
      'client_name',
      'serial_number',
      'firmware_version',
    ],
  },

  {
    id: 'generic',
    label: 'Generic Tabular Data',
    description:
      'Arbitrary tabular data — columns are preserved under a user-defined mapping.',
    fields: [],
    signature: [],
  },
]

const GENERIC = 'generic'

export function normalizeHeader(header: unknown): string {
  return String(header ?? '')
    .toLowerCase()
    .trim()
    .replace(/[\s_\\\-.()/]+/g, '')
}

export function schemaFor(id: string): SdipSchema | null {
  return SDIP_SCHEMA_CATALOG.find((schema) => schema.id === id) ?? null
}

export function publicSchemaCatalog() {
  return SDIP_SCHEMA_CATALOG.map((schema) => ({
    id: schema.id,
    label: schema.label,
    description: schema.description,
  }))
}

function aliasSet(field: SchemaField) {
  return new Set([
    normalizeHeader(field.name),
    ...field.aliases.map(normalizeHeader),
  ])
}

export function detectSchema(headers: string[]) {
  const scores = SDIP_SCHEMA_CATALOG
    .filter((schema) => schema.id !== GENERIC)
    .map((schema) => {
      const used = new Set<string>()
      const matched: Array<{
        field: string
        header: string
      }> = []

      let score = 0

      for (const field of schema.fields) {
        const aliases = aliasSet(field)

        const hit = headers.find(
          (header) =>
            !used.has(header) &&
            aliases.has(normalizeHeader(header)),
        )

        if (hit) {
          used.add(hit)

          matched.push({
            field: field.name,
            header: hit,
          })

          score += schema.signature.includes(field.name) ? 2 : 1
        }
      }

      return {
        id: schema.id,
        label: schema.label,
        score,
        matched,
      }
    })
    .sort((a, b) => b.score - a.score)

  const top = scores[0]
  const second = scores[1] ?? { score: 0 }

  if (top && top.score >= 4 && top.score - second.score >= 2) {
    return {
      detected: true,
      schema_id: top.id,
      label: top.label,
      confidence: 'high',
      matched: top.matched,
      scores,
    }
  }

  return {
    detected: false,
    schema_id: null,
    best_guess: top && top.score >= 2 ? top.id : null,
    confidence: 'low',
    matched: top?.matched ?? [],
    scores,
  }
}

export function buildMapping(
  schemaId: string,
  headers: string[],
): Record<string, string> {
  const mapping: Record<string, string> = {}
  const schema = schemaFor(schemaId)

  if (schemaId === GENERIC) {
    headers.forEach((header) => {
      mapping[header] = header
    })

    return mapping
  }

  if (!schema) {
    headers.forEach((header) => {
      mapping[header] = ''
    })

    return mapping
  }

  const used = new Set<string>()

  for (const field of schema.fields) {
    const aliases = aliasSet(field)

    const hit = headers.find(
      (header) =>
        !used.has(header) &&
        aliases.has(normalizeHeader(header)),
    )

    if (hit) {
      mapping[hit] = field.name
      used.add(hit)
    }
  }

  headers.forEach((header) => {
    if (!(header in mapping)) {
      mapping[header] = ''
    }
  })

  return mapping
}

export function validateMapping(
  schemaId: string,
  headers: string[],
  mapping: Record<string, string> = {},
) {
  const errors: string[] = []
  const warnings: string[] = []

  const schema = schemaFor(schemaId)
  const isGeneric = schemaId === GENERIC
  const headerSet = new Set(headers)

  if (!schema) {
    return {
      valid: false,
      errors: [
        `Unknown dataset type '${schemaId}'. Select one of: ${SDIP_SCHEMA_CATALOG.map(
          (item) => item.id,
        ).join(', ')}.`,
      ],
      warnings,
    }
  }

  const counts: Record<string, number> = {}

  headers.forEach((header) => {
    counts[header] = (counts[header] || 0) + 1
  })

const duplicates = Object.keys(counts).filter(
  (header) => (counts[header] ?? 0) > 1,
)

  // 1. Mapping may only reference source columns in THIS file.
  for (const [source] of Object.entries(mapping)) {
    if (!headerSet.has(source)) {
      errors.push(
        `Mapping references source column '${source}', which does not exist in the uploaded file — a mapping from a different upload cannot be reused.`,
      )
    }
  }

  // 2. Every mapped target must exist in the selected schema.
  if (!isGeneric) {
    const validTargets = new Set(
      schema.fields.map((field) => field.name),
    )

    for (const [source, target] of Object.entries(mapping)) {
      if (target && !validTargets.has(target)) {
        errors.push(
          `Source column '${source}' is mapped to target '${target}', which does not exist in the '${schema.label}' schema. Valid targets: ${[
            ...validTargets,
          ].join(', ')}.`,
        )
      }
    }
  } else {
    for (const [source, target] of Object.entries(mapping)) {
      if (
        source &&
        headerSet.has(source) &&
        !String(target ?? '').trim()
      ) {
        errors.push(
          `Source column '${source}' has an empty target name.`,
        )
      }
    }
  }

  // 3. No target can be assigned from two source columns.
  const byTarget: Record<string, string[]> = {}

  for (const [source, target] of Object.entries(mapping)) {
    if (!target) continue

    const key = isGeneric
      ? String(target).trim().toLowerCase()
      : target

    ;(byTarget[key] = byTarget[key] || []).push(source)
  }

  for (const [target, sources] of Object.entries(byTarget)) {
    if (sources.length > 1) {
      errors.push(
        `Source column '${sources[sources.length - 1]}' is mapped to target '${target}', but target '${target}' has already been assigned from source column '${sources[0]}'.`,
      )
    }
  }

  // 4. Duplicate source columns.
  for (const duplicate of duplicates) {
    if (isGeneric || mapping[duplicate]) {
      errors.push(
        `Source column '${duplicate}' appears ${counts[duplicate]} times in the file — duplicate ${
          isGeneric ? 'columns' : 'mapped columns'
        } cannot be processed reliably.`,
      )
    } else {
      warnings.push(
        `Source column '${duplicate}' appears ${counts[duplicate]} times in the file; only the first occurrence is used.`,
      )
    }
  }

  // 5. Required fields must be mapped.
  if (!isGeneric) {
    const assigned = new Set(Object.values(mapping))

    const missing = schema.fields.filter(
      (field) =>
        field.required && !assigned.has(field.name),
    )

    if (missing.length) {
      errors.push(
        `Required field(s) ${missing
          .map((field) => `'${field.name}'`)
          .join(', ')} for dataset type '${schema.label}' are not mapped to any source column.`,
      )
    }
  }

  // 6. Unmapped optional columns are allowed.
  const unmapped = headers.filter(
    (header) => !mapping[header],
  )

  if (unmapped.length) {
    const preview = unmapped
      .slice(0, 5)
      .map((header) => `'${header}'`)
      .join(', ')

    warnings.push(
      `${unmapped.length} source column(s) left unmapped (${preview}${
        unmapped.length > 5 ? ' …' : ''
      }) — they are preserved with the source record but excluded from canonical fields.`,
    )
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

// Minimal robust CSV parser.
// Supports quoted fields, escaped quotes and delimiter sniffing.
export function parseCsv(text: string): string[][] {
  const clean = String(text ?? '').replace(/^\uFEFF/, '')

  if (!clean.trim()) return []

  const firstLine =
    clean.split(/\r?\n/, 1)[0] || ''

  let delimiter = ','
  let bestCount = -1

  for (const candidate of [',', ';', '\t', '|']) {
    let count = 0
    let inQuotes = false

    for (let i = 0; i < firstLine.length; i++) {
      const character = firstLine[i]

      if (character === '"') {
        inQuotes = !inQuotes
      } else if (
        character === candidate &&
        !inQuotes
      ) {
        count++
      }
    }

    if (count > bestCount) {
      bestCount = count
      delimiter = candidate
    }
  }

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const character = clean[i]

    if (inQuotes) {
      if (character === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += character
      }
    } else if (character === '"') {
      inQuotes = true
    } else if (character === delimiter) {
      row.push(field)
      field = ''
    } else if (character === '\n') {
      row.push(field)
      field = ''
      rows.push(row)
      row = []
    } else if (character !== '\r') {
      field += character
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter((currentRow) =>
    currentRow.some(
      (cell) =>
        String(cell ?? '').trim() !== '',
    ),
  )
}

const DATE_TARGETS = [
  'date',
  'datetime',
  'timestamp',
  'recorddate',
  'eventdate',
  'time',
]

const VALUE_TARGETS = [
  'value',
  'amount',
  'measurementvalue',
  'measurement',
  'reading',
  'total',
]

const QUANTITY_TARGETS = [
  'quantity',
  'count',
  'units',
]

const AGENT_TARGETS = [
  'agent',
  'operator',
  'operatorid',
  'user',
]

export function isDateLikeTarget(
  target: string,
) {
  return DATE_TARGETS.includes(
    normalizeHeader(target),
  )
}

export function isValueLikeTarget(
  target: string,
) {
  return VALUE_TARGETS.includes(
    normalizeHeader(target),
  )
}

export function isQuantityLikeTarget(
  target: string,
) {
  return QUANTITY_TARGETS.includes(
    normalizeHeader(target),
  )
}

export function isAgentLikeTarget(
  target: string,
) {
  return AGENT_TARGETS.includes(
    normalizeHeader(target),
  )
}

export function parseDateValue(value: unknown) {
  const empty = {
    date: null as string | null,
    month: null as string | null,
    year: null as number | null,
  }

  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return empty
  }

  let date: Date | null = null

  if (value instanceof Date) {
    date = value
  } else if (
    typeof value === 'number' &&
    value > 20000 &&
    value < 80000
  ) {
    // Excel serial date.
    date = new Date(
      Math.round(
        (value - 25569) *
          86400 *
          1000,
      ),
    )
  } else if (
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    const raw = String(value).trim()

    date = new Date(raw)

    if (Number.isNaN(date.getTime())) {
      const match = raw.match(
        /^(\d{1,4})[/\\\-.](\d{1,2})[/\\\-.](\d{1,4})$/,
      )

      if (match) {
        const a = Number(match[1])
        const b = Number(match[2])
        const c = Number(match[3])

        if (match[1] && match[1].length === 4) {
          date = new Date(
            Date.UTC(a, b - 1, c),
          )
        } else if (a > 12 && b <= 12) {
          // dd/mm/yyyy
          date = new Date(
            Date.UTC(c, b - 1, a),
          )
        } else if (b > 12 && a <= 12) {
          // mm/dd/yyyy
          date = new Date(
            Date.UTC(c, a - 1, b),
          )
        } else {
          // Ambiguous → dd/mm/yyyy.
          date = new Date(
            Date.UTC(c, b - 1, a),
          )
        }
      }
    }
  }

  if (!date || Number.isNaN(date.getTime())) {
    return {
      date: String(value).trim(),
      month: null,
      year: null,
    }
  }

  const iso =
    `${date.getUTCFullYear()}-` +
    `${String(
      date.getUTCMonth() + 1,
    ).padStart(2, '0')}-` +
    `${String(
      date.getUTCDate(),
    ).padStart(2, '0')}`

  return {
    date: iso,
    month: iso.slice(0, 7),
    year: date.getUTCFullYear(),
  }
}