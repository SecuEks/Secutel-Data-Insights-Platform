import assert from 'node:assert/strict'
import test from 'node:test'
import { executeReportAnalysis } from './report-analysis.service.js'
import type { ReportAnalysis } from './report-profile.service.js'

test('applies configured report exclusions before aggregation', () => {
  const analysis: ReportAnalysis = {
    id: 'OWNER_TOTALS',
    name: 'Owner totals',
    dimension: 'Owner_Name',
    measure: 'Owner_Name',
    aggregation: 'COUNT',
    excludeIf: [{ field: 'Device_Name', match: /CCTV/i }],
    outputSheet: 'Owners',
    outputFields: ['Owner', 'Count'],
    visualisations: ['TABLE'],
  }

  const result = executeReportAnalysis([
    { Owner_Name: 'Owner A', Device_Name: 'CCTV camera' },
    { Owner_Name: 'Owner B', Device_Name: 'Sensor' },
  ], analysis, null)

  assert.deepEqual(result.rows, [{ dimension: 'Owner B', value: 1 }])
})

test('aggregates a configured numeric measure by the selected dimension', () => {
  const analysis: ReportAnalysis = {
    id: 'SITE_VALUE',
    name: 'Value by site',
    dimension: 'Site',
    measure: 'Amount',
    aggregation: 'SUM',
    outputSheet: 'By site',
    outputFields: ['Site', 'Amount'],
    visualisations: ['TABLE'],
  }

  const result = executeReportAnalysis([
    { Site: 'North', Amount: 12 },
    { Site: 'North', Amount: 8 },
    { Site: 'South', Amount: 5 },
  ], analysis, null)

  assert.deepEqual(result.rows, [
    { dimension: 'North', value: 20 },
    { dimension: 'South', value: 5 },
  ])
})
