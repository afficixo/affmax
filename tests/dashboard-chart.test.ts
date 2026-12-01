import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeHourlySeries } from '../src/lib/dashboard-chart'

test('normalizes each metric to its own peak', () => {
  assert.deepEqual(normalizeHourlySeries([4, 2, 0]), [10, 110, 210])
  assert.deepEqual(normalizeHourlySeries([12, 6, 0]), [10, 110, 210])
})

test('keeps empty or invalid hourly values at the chart baseline', () => {
  assert.deepEqual(normalizeHourlySeries([0, 0, 0]), [210, 210, 210])
  assert.deepEqual(normalizeHourlySeries([Number.NaN, 0]), [210, 210])
})
