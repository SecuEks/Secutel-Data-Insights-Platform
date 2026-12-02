import {
  createDataset,
  listDatasets,
} from '../../db/repositories/dataset.repository.js'

export function getDatasets() {
  return listDatasets()
}

export function addDataset(
  name: string,
  description: string | null,
  createdBy: string,
  expectedColumns: string[] = [],
) {
  const trimmedName = name.trim()

  if (!trimmedName) {
    throw new Error('Dataset name is required')
  }

  return createDataset({
    name: trimmedName,
    description,
    createdBy,
    expectedColumns,
  })
}