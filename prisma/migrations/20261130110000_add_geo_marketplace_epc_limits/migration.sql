ALTER TABLE "users"
ADD COLUMN "marketplaceEpcLimitsByGeo" JSONB NOT NULL DEFAULT '{}'::jsonb;
