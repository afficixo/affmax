CREATE TABLE IF NOT EXISTS "offer_clicks" (
  "id" TEXT NOT NULL,
  "publisherNumber" INTEGER NOT NULL,
  "publisherUserId" TEXT,
  "offerId" TEXT NOT NULL,
  "sub1" TEXT,
  "sub2" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "offer_clicks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "offer_clicks_publisherUserId_createdAt_idx"
  ON "offer_clicks"("publisherUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "offer_clicks_publisherNumber_createdAt_idx"
  ON "offer_clicks"("publisherNumber", "createdAt");
CREATE INDEX IF NOT EXISTS "offer_clicks_offerId_createdAt_idx"
  ON "offer_clicks"("offerId", "createdAt");
CREATE INDEX IF NOT EXISTS "offer_clicks_createdAt_idx"
  ON "offer_clicks"("createdAt");
