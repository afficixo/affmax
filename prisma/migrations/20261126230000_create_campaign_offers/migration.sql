CREATE TABLE IF NOT EXISTS "campaign_offers" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "payout" DOUBLE PRECISION NOT NULL,
  "country" TEXT NOT NULL,
  "countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "action" TEXT NOT NULL DEFAULT 'Apply',
  "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
  "imageSource" TEXT,
  "offerTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "category" TEXT,
  "device" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "description" TEXT,
  "offerLink" TEXT,
  "isHot" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "placement" TEXT NOT NULL DEFAULT 'STANDARD',
  "incentiveActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "campaign_offers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "campaign_offers_placement_status_idx"
  ON "campaign_offers"("placement", "status");
CREATE INDEX IF NOT EXISTS "campaign_offers_status_createdAt_idx"
  ON "campaign_offers"("status", "createdAt");
