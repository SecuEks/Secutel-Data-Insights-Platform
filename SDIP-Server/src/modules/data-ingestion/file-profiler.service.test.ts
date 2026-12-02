import assert from 'node:assert/strict'
import test from 'node:test'
import { parseWorksheetRows } from './file-profiler.service.js'

test('finds headers after workbook metadata and ignores empty trailing columns', () => {
  const parsed = parseWorksheetRows([
    ['Inactive Cameras Report'],
    ['Creation Date:', '2026-11-18'],
    ['Owner:', 'All Owners'],
    ['Description:', 'Active records only'],
    ['Owner_Name', 'Site_Name', 'Device_Name', null],
    ['Example Owner', 'Example Site', 'Camera 1', null],
  ])

  assert.equal(parsed.headerRowNumber, 5)
  assert.deepEqual(Object.keys(parsed.rows[0] ?? {}), ['Owner_Name', 'Site_Name', 'Device_Name'])
})

test('preserves duplicate column values under unique names', () => {
  const parsed = parseWorksheetRows([
    ['First', 'First'],
    ['one', 'two'],
  ])

  assert.deepEqual(parsed.rows, [{ First: 'one', 'First (2)': 'two' }])
})
