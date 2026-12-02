import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBusinessRules, applyReportFamilyRules } from './business-rules.js'
import type { BusinessRule, ReportFamilyRule } from '../settings/settings.service.js'

const rule: BusinessRule = {
  id: 'exclude-closed',
  datasetId: 'dataset-a',
  sheetName: 'Sheet 1',
  field: 'Status',
  operator: 'equals',
  value: 'closed',
  enabled: true,
}

test('dataset rules carry forward to new files and remain worksheet-scoped', () => {
  const rows = [
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Status: 'Closed', sourceSheet: 'Sheet 1' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Status: 'Closed', sourceSheet: 'Sheet 2' } },
    { datasetId: 'dataset-a', fileId: 'future-file', record: { Status: 'Closed', sourceSheet: 'Sheet 1' } },
    { datasetId: 'dataset-b', fileId: 'file-b', record: { Status: 'Closed', sourceSheet: 'Sheet 1' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Status: 'Open', sourceSheet: 'Sheet 1' } },
  ]

  assert.deepEqual(applyBusinessRules(rows, [rule]), [rows[1], rows[3], rows[4]])
})

test('supports empty checks and leaves data unchanged when a rule is disabled', () => {
  const rows = [
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Note: '', sourceSheet: 'Sheet 1' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Note: 'kept', sourceSheet: 'Sheet 1' } },
  ]
  const emptyRule: BusinessRule = {
    ...rule,
    field: 'Note',
    operator: 'is_empty',
    value: '',
  }

  assert.deepEqual(applyBusinessRules(rows, [emptyRule]), [rows[1]])
  assert.deepEqual(applyBusinessRules(rows, [{ ...emptyRule, enabled: false }]), rows)
})

test('rules on all sheets do not treat a missing field as an empty value', () => {
  const rows = [
    { datasetId: 'dataset-a', fileId: 'file-a', record: { sourceSheet: 'Other Sheet' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Status: '', sourceSheet: 'Sheet 1' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Status: 'Open', sourceSheet: 'Sheet 1' } },
  ]
  const emptyRule: BusinessRule = {
    ...rule,
    sheetName: null,
    field: 'Status',
    operator: 'is_empty',
    value: '',
  }

  assert.deepEqual(applyBusinessRules(rows, [emptyRule]), [rows[0], rows[2]])
})

test('numeric rules do not match non-numeric source values', () => {
  const rows = [
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Count: '12' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Count: 'unknown' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Count: '' } },
  ]
  const numericRule: BusinessRule = {
    ...rule,
    sheetName: null,
    field: 'Count',
    operator: 'greater_than',
    value: '10',
  }

  assert.deepEqual(applyBusinessRules(rows, [numericRule]), [rows[1], rows[2]])
})

test('text comparisons are case-insensitive', () => {
  const rows = [
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Device: 'Front Camera' } },
    { datasetId: 'dataset-a', fileId: 'file-a', record: { Device: 'Side Sensor' } },
  ]

  assert.deepEqual(applyBusinessRules(rows, [{
    ...rule,
    sheetName: null,
    field: 'Device',
    operator: 'contains',
    value: 'camera',
  }]), [rows[1]])
})

test('report family include and exclude rules compose across selected columns', () => {
  const rows = [
    { Status: 'Open', Device: 'Camera' },
    { Status: 'Open', Device: 'CCTV camera' },
    { Status: 'Closed', Device: 'Camera' },
    { Status: 'Open' },
  ]
  const rules: ReportFamilyRule[] = [
    { field: 'Status', operator: 'equals', value: 'open', action: 'include' },
    { field: 'Device', operator: 'contains', value: 'CCTV', action: 'exclude' },
  ]

  assert.deepEqual(applyReportFamilyRules(rows, rules), [rows[0], rows[3]])
})

test('report family include rules reject rows missing the selected column', () => {
  const rows = [{ Status: 'Open' }, {}]
  const rule: ReportFamilyRule = {
    field: 'Status',
    operator: 'is_not_empty',
    value: '',
    action: 'include',
  }

  assert.deepEqual(applyReportFamilyRules(rows, [rule]), [rows[0]])
})
