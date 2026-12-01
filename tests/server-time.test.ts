import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addServerDays,
  getServerDateKey,
  getServerHour,
  serverDateStartFromKey,
  startOfServerDay,
  startOfServerMonth,
} from '../src/lib/server-time'

test('uses New York midnight as the server-day boundary', () => {
  assert.equal(getServerDateKey(new Date('2026-12-01T04:59:59.000Z')), '2026-11-30')
  assert.equal(getServerDateKey(new Date('2026-12-01T05:00:00.000Z')), '2026-12-01')
  assert.equal(
    startOfServerDay(new Date('2026-12-01T06:00:00.000Z')).toISOString(),
    '2026-12-01T05:00:00.000Z',
  )
  assert.equal(
    startOfServerMonth(new Date('2026-12-15T12:00:00.000Z')).toISOString(),
    '2026-12-01T05:00:00.000Z',
  )
})

test('calculates server-day boundaries across daylight-saving changes', () => {
  assert.equal(
    serverDateStartFromKey('2026-03-08').toISOString(),
    '2026-03-08T05:00:00.000Z',
  )
  assert.equal(
    serverDateStartFromKey('2026-03-09').toISOString(),
    '2026-03-09T04:00:00.000Z',
  )
  assert.equal(
    serverDateStartFromKey('2026-11-01').toISOString(),
    '2026-11-01T04:00:00.000Z',
  )
  assert.equal(getServerHour(new Date('2026-03-08T07:30:00.000Z')), 3)
})

test('adds calendar dates without assuming a 24-hour server day', () => {
  assert.equal(addServerDays('2026-03-08', 1), '2026-03-09')
  assert.equal(addServerDays('2026-11-01', -1), '2026-10-31')
})
