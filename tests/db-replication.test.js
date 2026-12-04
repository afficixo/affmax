const test = require('node:test')
const assert = require('node:assert/strict')
const {
  getConnectionUrls,
  enableAndRefreshSubscription,
  getReplicationConnectionUrl,
  normalizeConnectionUrl,
} = require('../scripts/setup-db-replication')

test('normalizes a Neon pooler URL to its direct endpoint', () => {
  assert.equal(
    normalizeConnectionUrl('postgresql://user:pass@ep-test-pooler.region.aws.neon.tech/app?sslmode=require', 'DATABASE_URL'),
    'postgresql://user:pass@ep-test.region.aws.neon.tech/app?sslmode=require',
  )
})

test('removes the Prisma schema parameter from the replication connection URL', () => {
  const url = new URL(getReplicationConnectionUrl(
    'postgresql://user:pass@db:5432/leadsyner?schema=public&sslmode=require',
  ))

  assert.equal(url.searchParams.has('schema'), false)
  assert.equal(url.searchParams.get('sslmode'), 'require')
})

test('enables a paused subscription before refreshing its publication', async () => {
  const queries = []
  await enableAndRefreshSubscription({
    query: async (sql) => {
      queries.push(sql)
    },
  })

  assert.match(queries[0], /ALTER SUBSCRIPTION .* ENABLE/)
  assert.match(queries[1], /ALTER SUBSCRIPTION .* REFRESH PUBLICATION/)
})

test('requires a separate backup database URL', () => {
  assert.throws(
    () => getConnectionUrls({ DATABASE_URL: 'postgresql://user:pass@primary.example/db' }),
    /Set BACKUP_DATABASE_URL/,
  )
})

test('rejects a backup URL that points to the primary database', () => {
  assert.throws(
    () => getConnectionUrls({
      DATABASE_URL: 'postgresql://user:pass@db.example/app',
      BACKUP_DATABASE_URL: 'postgresql://user:pass@db.example/backup',
    }),
    /separate database host/,
  )
})

test('uses the direct primary URL when provided', () => {
  const urls = getConnectionUrls({
    DATABASE_URL: 'postgresql://user:pass@ep-test-pooler.region.aws.neon.tech/app',
    DIRECT_DATABASE_URL: 'postgresql://user:pass@ep-test.region.aws.neon.tech/app',
    BACKUP_DATABASE_URL: 'postgresql://user:pass@ep-backup.region.aws.neon.tech/app',
  })

  assert.equal(new URL(urls.primaryUrl).hostname, 'ep-test.region.aws.neon.tech')
})

test('supports separate primary and backup services on the same Compose network', () => {
  const urls = getConnectionUrls({
    DATABASE_URL: 'postgresql://primary:secret@db:5432/leadsyner',
    BACKUP_DATABASE_URL: 'postgresql://backup:secret@backup-db:5432/leadsyner_backup',
  })

  assert.equal(new URL(urls.primaryUrl).hostname, 'db')
  assert.equal(new URL(urls.backupUrl).hostname, 'backup-db')
})
