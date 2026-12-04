const { spawnSync } = require('node:child_process')
const { loadEnvConfig } = require('@next/env')
const { Client } = require('pg')

const publicationName = 'affmax_backup_publication'
const subscriptionName = 'affmax_backup_subscription'
const prismaCli = require.resolve('prisma/build/index.js')
const schemaSqlFiles = [
  'prisma/migrations/20261123210000_remove_unneeded_postback_fields/migration.sql',
  'prisma/migrations/20261123211000_restore_postback_ip_field/migration.sql',
  'prisma/migrations/20261123211500_allow_multiple_marketplace_postbacks/migration.sql',
  'prisma/migrations/20261123214500_preserve_leads_when_postback_deleted/migration.sql',
  'scripts/ensure-marketplace-offer-mapping.sql',
  'prisma/migrations/20261127010000_add_marketplace_cmpid_token/migration.sql',
  'scripts/drop-unused-tables.sql',
]

function normalizeConnectionUrl(value, name) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${name} must be a valid PostgreSQL connection URL.`)
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error(`${name} must use the PostgreSQL protocol.`)
  }

  if (url.hostname.includes('-pooler.')) {
    url.hostname = url.hostname.replace('-pooler.', '.')
  }

  return url.toString()
}

function getReplicationConnectionUrl(value) {
  const url = new URL(value)
  url.searchParams.delete('schema')
  return url.toString()
}

function getConnectionUrls(env = process.env) {
  const primaryUrl = env.DIRECT_DATABASE_URL || env.DATABASE_URL
  if (!primaryUrl) {
    throw new Error('Set DATABASE_URL or DIRECT_DATABASE_URL to the primary PostgreSQL database.')
  }
  if (!env.BACKUP_DATABASE_URL) {
    throw new Error('Set BACKUP_DATABASE_URL to the separate, empty backup PostgreSQL database.')
  }

  const primary = new URL(normalizeConnectionUrl(primaryUrl, 'Primary database URL'))
  const backup = new URL(normalizeConnectionUrl(env.BACKUP_DATABASE_URL, 'BACKUP_DATABASE_URL'))
  if (primary.hostname === backup.hostname) {
    throw new Error('The backup database must use a separate database host.')
  }

  return {
    primaryUrl: primary.toString(),
    backupUrl: backup.toString(),
  }
}

function runPrisma(args, databaseUrl) {
  const result = spawnSync(process.execPath, [prismaCli, ...args], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
    windowsHide: true,
  })

  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`Prisma command failed (${args.join(' ')}).`)
  }
}

async function hasUserRows(client) {
  const result = await client.query(`
    SELECT schemaname, tablename
    FROM pg_catalog.pg_tables
    WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
  `)

  for (const { schemaname, tablename } of result.rows) {
    const table = `"${schemaname.replace(/"/g, '""')}"."${tablename.replace(/"/g, '""')}"`
    const rows = await client.query(`SELECT EXISTS (SELECT 1 FROM ${table} LIMIT 1) AS has_rows`)
    if (rows.rows[0].has_rows) return true
  }

  return false
}

async function ensureMigrationsTable(primary, backup) {
  const result = await primary.query("SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS table_exists")
  if (!result.rows[0].table_exists) return

  await backup.query(`
    CREATE TABLE IF NOT EXISTS public."_prisma_migrations" (
      "id" VARCHAR(36) NOT NULL,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0,
      CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
    )
  `)
}

async function ensurePublication(client) {
  const existing = await client.query(
    'SELECT puballtables FROM pg_catalog.pg_publication WHERE pubname = $1',
    [publicationName],
  )

  if (existing.rowCount > 0) {
    if (!existing.rows[0].puballtables) {
      throw new Error(`Publication "${publicationName}" already exists but does not publish all tables.`)
    }
    return
  }

  await client.query(`CREATE PUBLICATION ${publicationName} FOR ALL TABLES`)
}

async function createSubscription(client, replicationUrl) {
  return client.query(`
    CREATE SUBSCRIPTION ${subscriptionName}
    CONNECTION '${getReplicationConnectionUrl(replicationUrl).replace(/'/g, "''")}'
    PUBLICATION ${publicationName}
    WITH (copy_data = true, create_slot = true, enabled = true)
  `)
}

async function getSubscription(client) {
  const result = await client.query(
    'SELECT subenabled, subconninfo FROM pg_catalog.pg_subscription WHERE subname = $1',
    [subscriptionName],
  )
  return result.rows[0]
}

async function enableAndRefreshSubscription(client) {
  await client.query(`ALTER SUBSCRIPTION ${subscriptionName} ENABLE`)
  await client.query(`ALTER SUBSCRIPTION ${subscriptionName} REFRESH PUBLICATION WITH (copy_data = true)`)
}

async function pauseReplication() {
  const { backupUrl } = getConnectionUrls()
  const backup = new Client({ connectionString: backupUrl, application_name: 'affmax-replication-setup' })

  try {
    await backup.connect()
    const subscription = await getSubscription(backup)
    if (subscription?.subenabled) {
      await backup.query(`ALTER SUBSCRIPTION ${subscriptionName} DISABLE`)
      console.log('Paused PostgreSQL backup replication for database migrations.')
    }
  } finally {
    await backup.end()
  }
}

async function setupReplication() {
  const { primaryUrl, backupUrl } = getConnectionUrls()
  const primary = new Client({ connectionString: primaryUrl, application_name: 'affmax-replication-setup' })
  const backup = new Client({ connectionString: backupUrl, application_name: 'affmax-replication-setup' })

  try {
    await primary.connect()
    await backup.connect()

    const walLevel = await primary.query('SHOW wal_level')
    if (walLevel.rows[0].wal_level !== 'logical') {
      throw new Error('The primary PostgreSQL server must have wal_level=logical enabled.')
    }

    await ensurePublication(primary)

    const subscription = await getSubscription(backup)
    if (subscription) {
      const currentPrimary = new URL(primaryUrl)
      const subscriptionPrimary = new URL(subscription.subconninfo)
      if (subscriptionPrimary.hostname !== currentPrimary.hostname
        || subscriptionPrimary.pathname !== currentPrimary.pathname) {
        throw new Error(`Subscription "${subscriptionName}" points to a different primary database.`)
      }

      if (subscription.subenabled) {
        await backup.query(`ALTER SUBSCRIPTION ${subscriptionName} DISABLE`)
      }

      console.log('Synchronizing the backup database schema...')
      runPrisma(['db', 'push', '--accept-data-loss', '--skip-generate'], backupUrl)
      await ensureMigrationsTable(primary, backup)
      await enableAndRefreshSubscription(backup)
      console.log('Backup schema is synchronized and logical replication is enabled.')
      return
    }

    if (await hasUserRows(backup)) {
      throw new Error('The backup database contains data but has no replication subscription; refusing to overwrite it.')
    }

    console.log('Preparing the backup database schema...')
    runPrisma(['db', 'push', '--accept-data-loss', '--skip-generate'], backupUrl)
    for (const file of schemaSqlFiles) {
      runPrisma(['db', 'execute', '--file', file, '--schema', 'prisma/schema.prisma'], backupUrl)
    }

    await ensureMigrationsTable(primary, backup)
    await createSubscription(backup, primaryUrl)
    console.log('Replication is configured. Initial data copy and continuous row replication are running.')
  } finally {
    await Promise.allSettled([primary.end(), backup.end()])
  }
}

if (require.main === module) {
  loadEnvConfig(process.cwd())
  const action = process.argv[2] === '--pause' ? pauseReplication : setupReplication
  action().catch((error) => {
    console.error(`Database replication ${action === pauseReplication ? 'pause' : 'setup'} failed: ${error.message}`)
    process.exitCode = 1
  })
}

module.exports = {
  getConnectionUrls,
  enableAndRefreshSubscription,
  getReplicationConnectionUrl,
  normalizeConnectionUrl,
  pauseReplication,
  setupReplication,
}
