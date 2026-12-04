CREATE TABLE IF NOT EXISTS "offer_applications" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "campaignName" TEXT NOT NULL,
  "campaignPayout" DOUBLE PRECISION NOT NULL,
  "campaignCountry" TEXT NOT NULL,
  "campaignCategory" TEXT,
  "campaignImage" TEXT,
  "publisherId" TEXT NOT NULL,
  "publisherUsername" TEXT NOT NULL,
  "publisherEmail" TEXT,
  "status" "OfferApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "reviewNote" TEXT,
  "reviewedById" TEXT,
  "reviewedByUsername" TEXT,
  "noticeDismissed" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "reviewedAt" TIMESTAMP(3),
  CONSTRAINT "offer_applications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "offer_applications_publisherId_campaignId_key"
  ON "offer_applications"("publisherId", "campaignId");
CREATE INDEX IF NOT EXISTS "offer_applications_status_createdAt_idx"
  ON "offer_applications"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "offer_applications_publisherId_status_idx"
  ON "offer_applications"("publisherId", "status");
CREATE INDEX IF NOT EXISTS "offer_applications_publisherId_status_noticeDismissed_idx"
  ON "offer_applications"("publisherId", "status", "noticeDismissed");
