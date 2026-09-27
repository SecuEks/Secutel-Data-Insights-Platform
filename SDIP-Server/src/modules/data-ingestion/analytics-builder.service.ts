import type { ProcessedRecord } from './data-transformer.service.js'

export type DimensionValue = {
  label: string
  count: number
}

export type MaintenanceAnalytics = {
  totalRecords: number
  byErrorType: DimensionValue[]
  byOwner: DimensionValue[]
  byStatus: DimensionValue[]
}

function countBy(
  records: ProcessedRecord[],
  selector: (
    record: ProcessedRecord,
  ) => string | null,
): DimensionValue[] {
  const counts = new Map<string, number>()

  for (const record of records) {
    const value = selector(record)

    if (!value) {
      continue
    }

    counts.set(
      value,
      (counts.get(value) ?? 0) + 1,
    )
  }

  return [...counts.entries()]
    .map(([label, count]) => ({
      label,
      count,
    }))
    .sort(
      (a, b) => b.count - a.count,
    )
}

export function buildMaintenanceAnalytics(
  records: ProcessedRecord[],
): MaintenanceAnalytics {
  return {
    totalRecords: records.length,

    byErrorType: countBy(
      records,
      (record) => record.errorType,
    ),

    byOwner: countBy(
      records,
      (record) => record.ownerName,
    ),

    byStatus: countBy(
      records,
      (record) => record.status,
    ),
  }
}