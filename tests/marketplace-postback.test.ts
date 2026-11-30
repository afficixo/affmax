import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildMarketplacePostbackUrl,
  mapPublisherSubIds,
} from '../src/lib/marketplace-postback'
import { Prisma } from '@prisma/client'
import {
  evaluateMarketplaceEpc,
  isMissingMarketplaceEpcLimitColumn,
} from '../src/lib/marketplace-epc'
import { hasRequiredMarketplacePostbackTokens } from '../src/lib/postback-tokens'

test('builds a marketplace URL with its supplied macro tokens', () => {
  const url = buildMarketplacePostbackUrl('https://crackbounty.example', 'app-secret', {
    s1: '#S1#',
    s2: '#S2#',
    s3: '#S3#',
    s4: '#S4#',
    cmpid: '#CMPID#',
    ip: '{IP}',
  })

  assert.equal(
    url,
    'https://crackbounty.example/api/postback/in/app-secret'
      + '?s1=#S1#&cmpid=#CMPID#&s2=#S2#&s3=#S3#'
      + '&s4=#S4#&ip={IP}',
  )
})

test('requires publisher and marketplace offer ID tokens but allows empty publisher subs', () => {
  assert.equal(hasRequiredMarketplacePostbackTokens({
    s1: '#S1#',
    s2: '',
    s3: '',
    s4: '',
    cmpid: '#CMPID#',
    ip: '',
  }), true)
  assert.equal(hasRequiredMarketplacePostbackTokens({
    s1: ' ',
    s2: '#S2#',
    s3: '',
    s4: '',
    cmpid: '#CMPID#',
    ip: '',
  }), false)
  assert.equal(hasRequiredMarketplacePostbackTokens({
    s1: '#S1#',
    s2: '',
    s3: '',
    s4: '',
    cmpid: '',
    ip: '',
  }), false)
})

test('keeps the existing marketplace token defaults for saved configs', () => {
  assert.equal(
    buildMarketplacePostbackUrl('https://crackbounty.example', 'app-secret'),
    'https://crackbounty.example/api/postback/in/app-secret'
      + '?s1=#s1#&cmpid=#cmpid#&s2=#s2#&s3=#s3#'
      + '&s4=#s4#&ip=#ip#',
  )
})

test('maps Smartlink publisher SubID1 from s2 when the offer ID is separate', () => {
  assert.deepEqual(mapPublisherSubIds({
    hasSeparateOfferId: true,
    s2: '5FF8F',
    s3: 'partner-slot',
    s4: 'placement',
  }), {
    sub1: '5FF8F',
    sub2: 'partner-slot',
    sub3: 'placement',
  })
})

test('preserves legacy SubID positions when the offer ID is in s2', () => {
  assert.deepEqual(mapPublisherSubIds({
    hasSeparateOfferId: false,
    s2: 'O8B5D',
    s3: '5FF8F',
    s4: 'partner-slot',
  }), {
    sub1: '5FF8F',
    sub2: 'partner-slot',
    sub3: '',
  })
})

test('calculates current EPC from revenue and unique clicks and applies the limit strictly', () => {
  assert.deepEqual(evaluateMarketplaceEpc(0.16, 1, 0.16), {
    publisherEpc: 0.16,
    suppressed: false,
  })
  assert.deepEqual(evaluateMarketplaceEpc(0.161, 1, 0.16), {
    publisherEpc: 0.161,
    suppressed: true,
  })
  assert.deepEqual(evaluateMarketplaceEpc(0.32, 2, 0.16), {
    publisherEpc: 0.16,
    suppressed: false,
  })
  assert.deepEqual(evaluateMarketplaceEpc(10, 0, 0.16), {
    publisherEpc: 0,
    suppressed: false,
  })
})

test('only treats the missing EPC setting column as a pending schema migration', () => {
  const missingEpcColumn = new Prisma.PrismaClientKnownRequestError('Missing column', {
    code: 'P2022',
    clientVersion: 'test',
    meta: { column: 'users.marketplaceEpcLimit' },
  })
  const missingOtherColumn = new Prisma.PrismaClientKnownRequestError('Missing column', {
    code: 'P2022',
    clientVersion: 'test',
    meta: { column: 'users.email' },
  })

  assert.equal(isMissingMarketplaceEpcLimitColumn(missingEpcColumn), true)
  assert.equal(isMissingMarketplaceEpcLimitColumn(missingOtherColumn), false)
  assert.equal(isMissingMarketplaceEpcLimitColumn(new Error('database unavailable')), false)
})
