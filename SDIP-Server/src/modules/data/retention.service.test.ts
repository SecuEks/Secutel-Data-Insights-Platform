import assert from 'node:assert/strict'
import test from 'node:test'
import { getRetentionCutoff } from './retention.service.js'

test('retention cutoff is six calendar months before the current date', () => {
  assert.equal(
    getRetentionCutoff(new Date('2026-11-18T10:00:00.000Z')),
    '2026-05-18T10:00:00.000Z',
  )
})

test('retention cutoff clamps dates when the target month is shorter', () => {
  assert.equal(
    getRetentionCutoff(new Date('2026-08-31T10:00:00.000Z')),
    '2026-02-28T10:00:00.000Z',
  )
})
