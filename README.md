<div align="center">
  <img src="./public/logo.png" alt="Crack Bounty" width="220" />

  <h1>Crack Bounty</h1>

  <p><strong>Connecting quality traffic with meaningful opportunity.</strong></p>

  <p>
    A private affiliate network experience for publishers and advertisers,
    built around discovery, clarity, and sustainable partnerships.
  </p>

  <p>
    <a href="https://crackbounty.afficix.com">Website</a>
    &nbsp;·&nbsp;
    <a href="mailto:contact@crackbounty.afficix.com">Contact</a>
  </p>
</div>

---

## A network built around performance

Crack Bounty brings publishers and advertisers together in a focused affiliate-network experience. Its public-facing story centers on campaign discovery, useful performance insight, and the relationships that help high-quality traffic find the right opportunities.

The product is designed to make that experience feel straightforward: a considered brand presence, a clear path to joining, and an account foundation shaped around manager-led oversight.

## Marketplace conversion EPC limit

Managers can enable or disable country-specific marketplace conversion EPC enforcement under Account > Settings; disabling enforcement preserves the saved GEO limits. There is no global fallback: unconfigured and unknown GEOs have no EPC cap. For each incoming conversion, the local offer's target GEO selects the limit. EPC uses current UTC-day non-reversed conversion revenue divided by unique clicks for that GEO, matching the Geo report's attribution. If enforcement is enabled and EPC is above the configured limit, the inbound marketplace callback is acknowledged but no conversion is saved.

## A focused foundation

This repository contains the Crack Bounty homepage and account-entry experience. The signed-in destination is intentionally kept minimal as the product takes shape.

## Deploying on Coolify

The repository includes a Docker Compose deployment for Coolify. It builds the Next.js app and runs PostgreSQL 19 Alpine as a primary database plus a logical-replication backup on the same VPS. Both databases are private to the Compose network and use separate persistent volumes.

1. In Coolify, add this Git repository as a resource and select **Docker Compose** as the build strategy.
2. Set the base directory to the repository root and the Compose file to `docker-compose.yml`.
3. Set `MANAGER_USERNAME` and `MANAGER_PASSWORD` in the resource's environment variables. Leave `POSTGRES_PASSWORD` and `BACKUP_POSTGRES_PASSWORD` blank for Coolify to generate separate database passwords automatically. `JWT_SECRET` is generated automatically too.
4. Add a domain for the `app` service on port `3000`, then set `APP_URL` and `NEXT_PUBLIC_APP_URL` to that public HTTPS URL. If using a separate tracking domain, also set `TRACKING_DOMAIN` and `NEXT_PUBLIC_TRACKING_DOMAIN`.
5. Add any required integration values in Coolify (for example, Google OAuth, Cloudflare Turnstile, Intercom, or Affmine), then deploy.

On startup, the app pauses an existing replica, applies pending Prisma migrations to the primary, synchronizes the replica schema, and enables logical replication before serving requests. Keep both `postgres_data` and `postgres_backup_data` volumes when redeploying; deleting either volume permanently deletes that database.

If an existing deployment is blocked by Prisma error `P3009` for migration `20261111143000_publisher_number_and_approval_notices`, first confirm that migration left no partial changes, then run this once in the app container with its production database environment:

```bash
npx prisma migrate resolve --rolled-back 20261111143000_publisher_number_and_approval_notices
```

Then redeploy so Prisma applies the new offer-application table migrations and retries the failed migration. Do not mark the failed migration as applied.

If Prisma reports `P3009` for `20261120193000_add_country_code_to_offer_clicks`, after deploying the missing-table migration and confirming the stored error is `relation "offer_clicks" does not exist`, run this once in the app container:

```bash
npx prisma migrate resolve --rolled-back 20261120193000_add_country_code_to_offer_clicks
```

Then redeploy. The failed country-code migration contains one atomic `ALTER TABLE` statement; do not use this recovery for other failed migrations without checking their stored database error and partial effects.

If Prisma reports `P3009` for `20261127000000_add_marketplace_offer_mapping` with `relation "campaign_offers" does not exist`, deploy the missing campaign-offers table migration, then run this once in the app container:

```bash
npx prisma migrate resolve --rolled-back 20261127000000_add_marketplace_offer_mapping
```

Then redeploy. The failed migration stopped on its first statement because the table was missing.

PostgreSQL 18 and later use `/var/lib/postgresql` as the persistent data mount. Changing to a different PostgreSQL major version later requires a database upgrade; do not just change the image tag on volumes containing data.

The app uses the primary database for normal requests. The backup receives replicated rows but is not used for reads or automatic failover. Because both databases are on the same VPS, this replica does not protect against VPS loss; configure separate off-site backups as well. PostgreSQL logical replication does not copy DDL or sequence state, so the deployment synchronizes schema changes but does not automatically promote the backup.

The `NEXT_PUBLIC_*` values are included in the client bundle at build time. Update them in Coolify and rebuild the app after changing them.

## PostgreSQL backup replication

The application uses `DATABASE_URL` for normal requests. The Coolify deployment also uses `BACKUP_DATABASE_URL` for its private logical-replication backup. For a separate Neon setup, create an empty PostgreSQL database in a different project and configure `DATABASE_URL`, `BACKUP_DATABASE_URL`, and optionally `DIRECT_DATABASE_URL` in a private local environment. Never commit database URLs or expose them with a `NEXT_PUBLIC_` prefix.

Enable logical replication in the primary Neon project, then run:

```bash
npm run db:replica:setup
```

The setup command prepares the backup schema, creates a publication for all primary tables, and creates a subscription that copies existing rows and streams future inserts, updates, and deletes. It uses the primary `DATABASE_URL` (or `DIRECT_DATABASE_URL`) and `BACKUP_DATABASE_URL`; PostgreSQL stores the primary connection details in the backup subscription.

Logical replication does not copy DDL or keep sequence values synchronized. Apply schema migrations to both databases in a safe order and keep the backup read-only; it is not configured for automatic failover. For Neon, enabling logical replication is permanent, restarts project computes, and can prevent the primary compute from scaling to zero while subscribed.

The Vercel build applies `scripts/drop-unused-tables.sql` to the primary before `prisma db push`; backup schema preparation applies it as well. DDL is not replicated, so existing primary/backup pairs must have this cleanup applied to both databases with the subscription publication refreshed.

<div align="center">
  <sub>Thoughtfully connecting publishers, advertisers, and performance.</sub>
</div>
