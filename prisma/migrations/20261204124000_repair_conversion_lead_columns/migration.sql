ALTER TABLE "conversion_leads"
  ADD COLUMN IF NOT EXISTS "offerId" TEXT,
  ADD COLUMN IF NOT EXISTS "campaignId" TEXT,
  ADD COLUMN IF NOT EXISTS "campaignName" TEXT,
  ADD COLUMN IF NOT EXISTS "country" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT,
  ADD COLUMN IF NOT EXISTS "device" TEXT,
  ADD COLUMN IF NOT EXISTS "os" TEXT,
  ADD COLUMN IF NOT EXISTS "userAgent" TEXT,
  ADD COLUMN IF NOT EXISTS "status" TEXT,
  ADD COLUMN IF NOT EXISTS "externalTxId" TEXT,
  ADD COLUMN IF NOT EXISTS "ipAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "occurredAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "externalKey" TEXT;

CREATE INDEX IF NOT EXISTS "conversion_leads_offerId_createdAt_idx"
  ON "conversion_leads"("offerId", "createdAt");
CREATE INDEX IF NOT EXISTS "conversion_leads_externalTxId_idx"
  ON "conversion_leads"("externalTxId");
CREATE UNIQUE INDEX IF NOT EXISTS "conversion_leads_externalKey_key"
  ON "conversion_leads"("externalKey");
